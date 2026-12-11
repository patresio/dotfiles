// Núcleo determinístico do JEV: configuração, redação de segredos, log de eventos e as regras de classificação
// de diff e escopo. Não há chamada de modelo aqui: o gate de entrega decide por fatos (evidência ligada ao diff,
// recibo de revisão independente, fatos Git tipados).
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export type Mode = "off" | "shadow" | "active";
export const MODES: readonly Mode[] = ["off", "shadow", "active"];

export type Config = {
  killSwitch: boolean;
  stateDir: string;
  /** loop = prevenção de repetição; stop = barra conclusão sem evidência (no máx. 2 continuações por tarefa). */
  guards: { loop: Mode; stop: Mode };
  /** Mudança de código sem critérios declarados não pode ser aceita (desligado por padrão: o critério implícito é evidência verde). */
  requireCriteria: boolean;
};

const here = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_CONFIG_PATH = join(here, "jev.config.json");

function expandHome(p: string): string {
  return p === "~" ? homedir() : p.startsWith("~/") ? join(homedir(), p.slice(2)) : p;
}

// Overlay PRIVADO de projetos (fora do repositório público): nome, caminhos reais, política de publicação.
// Padrão ~/.config/jev/projects.json; com JEV_DECISIONS_CONFIG explícito (testes, homologações) fica ao lado dessa config,
// para nunca tocar o arquivo real. JEV_PROJECTS_FILE sobrepõe ambos.
export function localProjectsPath(configPath: string = process.env.JEV_DECISIONS_CONFIG ?? DEFAULT_CONFIG_PATH): string {
  if (process.env.JEV_PROJECTS_FILE) return process.env.JEV_PROJECTS_FILE;
  if (process.env.JEV_DECISIONS_CONFIG) return join(dirname(process.env.JEV_DECISIONS_CONFIG), "projects.local.json");
  const current = join(homedir(), ".config/jev/projects.json");
  // Compatibilidade temporária: overlay privado criado antes da renomeação (~/.config/lean). Remover após a migração do host.
  const legacy = join(homedir(), ".config/lean/projects.json");
  return !existsSync(current) && existsSync(legacy) ? legacy : current;
}
export function readLocalProjects(configPath?: string): Record<string, any> {
  try {
    return JSON.parse(readFileSync(localProjectsPath(configPath), "utf8")).projects ?? {};
  } catch {
    return {};
  }
}
export function loadConfig(path = process.env.JEV_DECISIONS_CONFIG ?? DEFAULT_CONFIG_PATH, _cwd: string = process.cwd()): Config {
  let raw: any = {};
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    raw = { __invalid: true };
  }
  const force = process.env.JEV_DECISIONS_FORCE_MODE;
  const forced: Mode | null = force === "off" || force === "shadow" ? force : null;
  const guard = (v: unknown): Mode => (forced ?? (MODES.includes(v as Mode) ? (v as Mode) : "off"));
  return {
    killSwitch: raw.killSwitch === true || raw.__invalid === true,
    stateDir: expandHome(String(process.env.JEV_DECISIONS_STATE_DIR ?? raw.stateDir ?? "~/.claude/state/jev-decisions")),
    requireCriteria: raw.requireCriteria === true,
    guards: { loop: guard(raw.guards?.loop), stop: guard(raw.guards?.stop) },
  };
}

// Kill switch: config, variável de ambiente ou arquivo KILL no stateDir.
export function killed(config: Config): boolean {
  return config.killSwitch || process.env.JEV_DECISIONS_KILL === "1" || existsSync(join(config.stateDir, "KILL"));
}

// ---------- Sanitização: nada sensível sai, só o necessário ----------
const REDACTIONS: Array<[RegExp, string]> = [
  [/\b[a-z][a-z0-9+.-]{0,20}:\/\/[^\s/@:]{1,200}:[^\s/@]{1,200}@\S+/gi, "[uri-com-credencial]"],
  [/\bhttps?:\/\/\S*(?:invite|convite|token|reset|magic)\S*/gi, "[url-sensivel]"],
  [/\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{4,}\b/g, "[jwt]"],
  [/\bBearer\s+[\w.~+/=-]{8,}/gi, "Bearer [redigido]"],
  [/\b(?:sk|pk|rk|ghp|gho|ghs|github_pat|xox[abps]|AKIA)[-_A-Za-z0-9]{10,}\b/g, "[token]"],
  [/\b(password|passwd|senha|secret|token|api[_-]?key)(\s*[:=]\s*)\S+/gi, "$1$2[redigido]"],
  [/(?<![\w.+-])[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){1,5}/g, "[email]"],
  [/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g, "[cnpj]"],
  [/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, "[cpf]"],
  [/(?:\+?55\s?)?\(?\b\d{2}\)?\s?9?\d{4}-\d{4}\b/g, "[telefone]"],
  [/\b[A-Za-z0-9+/_-]{41,}={0,2}/g, "[segredo?]"],
];

export function redact(text: string): string {
  let out = text;
  for (const [re, to] of REDACTIONS) out = out.replace(re, to);
  return out;
}

// `keep`: head (docs), tail (pedido: a intenção costuma estar no fim) ou both.
export function sanitize(text: string, maxChars: number, keep: "head" | "tail" | "both" = "both"): string {
  const clean = redact(text).replace(/\r/g, "").trim();
  if (clean.length <= maxChars) return clean;
  const mark = "\n[…omitido…]\n";
  const budget = Math.max(0, maxChars - mark.length);
  if (keep === "head") return clean.slice(0, budget) + mark;
  if (keep === "tail") return mark + clean.slice(clean.length - budget);
  const tail = Math.floor(budget * 0.6);
  return clean.slice(0, budget - tail) + mark + clean.slice(clean.length - tail);
}

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

// ---------- Log de eventos (telemetria nunca derruba o fluxo) ----------
export class EventLog {
  readonly config: Config;
  telemetryFailures = 0;
  sessionId?: string;
  agent?: string;
  constructor(config: Config) {
    this.config = config;
  }
  emit(event: Record<string, unknown>): void {
    try {
      mkdirSync(this.config.stateDir, { recursive: true, mode: 0o700 });
      appendFileSync(join(this.config.stateDir, "events.jsonl"), JSON.stringify({ schemaVersion: 1, ts: new Date().toISOString(), ...(this.sessionId ? { sessionId: this.sessionId } : {}), ...(this.agent ? { agent: this.agent } : {}), ...event }) + "\n");
    } catch {
      this.telemetryFailures += 1;
    }
  }
}

// ---------- Regras determinísticas de diff e escopo ----------
const COMPANION = /(^|\/)(tests?|__tests__)\/|\.(test|spec)\.[^/]+$|(^|\/)test_[^/]+$|_test\.[a-z]+$/;
const inDeclaredScope = (i: { scope: string[]; file: string }) => i.scope.some((s) => {
  const prefix = s.replace(/\*+$/, "");
  if (i.file !== s && !i.file.startsWith(prefix)) return false;
  return s.endsWith("/") || COMPANION.test(s) || /\.(test|spec)$|(^|\/)(tests?|__tests__)(\/|$)/.test(s) || !COMPANION.test(i.file);
});
const TEST_FILE = /(^|\/)(tests?|__tests__)\/|\.(test|spec)\.[jt]sx?$|(^|\/)test_[^/]+\.py$|_test\.py$/;
const SOURCE_FILE = /\.(py|tsx?|jsx?)$/;
const SECURITY_PATH = /(auth|permission|tenant|membership|session|csrf|security|credential|secret|invite)/i;
const MIGRATION_PATH = /(^|\/)migrations?\//i;

export function diffFloor(files: string[]): string | null {
  if (files.some((f) => SECURITY_PATH.test(f) && !TEST_FILE.test(f))) return "security_sensitive";
  if (files.some((f) => MIGRATION_PATH.test(f))) return "schema_change";
  const src = files.filter((f) => SOURCE_FILE.test(f) && !TEST_FILE.test(f));
  if (src.length && !files.some((f) => TEST_FILE.test(f))) return "needs_tests";
  return null;
}


export const inScope = (scope: string[], file: string): boolean => !scope.length || inDeclaredScope({ scope, file });
