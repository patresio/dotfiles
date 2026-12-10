// Adaptadores: o grafo só chama estas interfaces. As implementações reais invocam os componentes EXISTENTES
// (jev-decide, team-delegate, Pi headless) como processos, com timeout rígido (kill do grupo de processos).
// Nada de julgamento ou regra de entrega vive aqui: ela continua em agents/workspace/jev.
import { spawn } from "node:child_process";
import { AsyncLocalStorage } from "node:async_hooks";
import { chmodSync, closeSync, cpSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { discoverSkills } from "../../jev/shared.ts";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { Policy } from "./policy.ts";
import { turnsFor } from "./policy.ts";

const here = dirname(fileURLToPath(import.meta.url));
export const WORKSPACE_ROOT = join(here, "..", "..");
export const JEV_DECIDE = process.env.JEV_RUN_JEV_DECIDE ?? join(WORKSPACE_ROOT, "bin", "jev-decide");
export const TEAM_DELEGATE = process.env.JEV_RUN_TEAM_DELEGATE ?? join(WORKSPACE_ROOT, "bin", "team-delegate");
const PI_BIN = process.env.JEV_RUN_PI_BIN ?? "pi";

export type Proc = { code: number | null; signal: string | null; stdout: string; stderr: string; timedOut: boolean; ms: number };

// Each invocation keeps its own open file description; workers inherit the lock across parent death.
export const repositoryLock = new AsyncLocalStorage<{ fd?: number }>();

export function run(cmd: string, args: string[], o: { cwd?: string; env?: Record<string, string | undefined>; inheritEnv?: boolean; passFds?: number[]; timeoutMs: number; input?: string; onStdout?: (chunk: string) => boolean }): Promise<Proc> {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const lockFd = repositoryLock.getStore()?.fd;
    const env: Record<string, string | undefined> = { ...(o.inheritEnv === false ? {} : process.env), ...o.env };
    for (const key of ["JEV_TASK_ID", "PI_WORKSPACE_TASK_ID", "CODEX_THREAD_ID", "CLAUDE_SESSION_ID"]) {
      if (!o.env || !Object.hasOwn(o.env, key)) delete env[key];
    }
    const stdio: Array<"pipe" | "ignore" | number> = [o.input !== undefined ? "pipe" : "ignore", "pipe", "pipe"];
    if (lockFd !== undefined) stdio.push(lockFd);
    for (const fd of o.passFds ?? []) stdio.push(fd);
    const child = spawn(cmd, args, { cwd: o.cwd, env: env as NodeJS.ProcessEnv, detached: true, stdio });
    let out = "";
    let err = "";
    let timedOut = false;
    const cap = (s: string, d: Buffer) => (s.length < 4_000_000 ? s + d.toString("utf8") : s);
    child.stdout!.on("data", (d) => { const chunk = d.toString("utf8"); out = cap(out, d); if (o.onStdout?.(chunk)) { try { process.kill(-child.pid!, "SIGTERM"); } catch { /* já encerrou */ } } });
    child.stderr!.on("data", (d) => (err = cap(err, d)));
    if (o.input !== undefined) child.stdin!.end(o.input);
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        process.kill(-child.pid!, "SIGKILL"); // mata o grupo inteiro (o executor lança subprocessos)
      } catch {
        // já terminou
      }
    }, o.timeoutMs);
    child.on("error", (e) => {
      clearTimeout(timer);
      resolve({ code: 127, signal: null, stdout: out, stderr: `${err}${e.message}`, timedOut, ms: Date.now() - t0 });
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal, stdout: out, stderr: err, timedOut, ms: Date.now() - t0 });
    });
  });
}

function addDestinationDirs(args: string[], path: string, created: Set<string>) {
  const absolute = resolve(path);
  const parents: string[] = [absolute];
  let current = dirname(absolute);
  while (current !== "/") { parents.push(current); current = dirname(current); }
  for (const dir of parents.reverse()) if (!created.has(dir)) { args.push("--dir", dir); created.add(dir); }
}

function executablePath(command: string): string {
  if (command.includes(sep)) return realpathSync(command);
  for (const dir of (process.env.PATH ?? "").split(":")) {
    const candidate = join(dir, command);
    if (existsSync(candidate)) return realpathSync(candidate);
  }
  throw new Error(`Executável não encontrado para o sandbox Pi: ${command}`);
}

function packageRoot(file: string): string {
  let current = dirname(file);
  while (current !== "/") {
    const manifest = join(current, "package.json");
    if (existsSync(manifest) && JSON.parse(readFileSync(manifest, "utf8")).name === "@earendil-works/pi-coding-agent") return current;
    current = dirname(current);
  }
  throw new Error("Não foi possível localizar o pacote Pi para o sandbox.");
}

function confinedPiCommand(repoPath: string, sourceAgentDir: string, argsForPi: string[]) {
  if (process.platform !== "linux") throw new Error("Executor Pi headless requer bubblewrap em Linux; execução recusada sem isolamento.");
  const bwrap = process.env.JEV_RUN_BWRAP_BIN ?? "bwrap";
  const repo = realpathSync(repoPath);
  const node = realpathSync(process.execPath);
  const piCli = executablePath(PI_BIN);
  const piPackage = packageRoot(piCli);
  const nodeInstall = dirname(dirname(node));
  const sandboxHome = resolve(homedir());
  const sandboxAgent = join(sandboxHome, ".pi", "agent");
  const tmpAgent = mkdtempSync(join("/dev/shm", "jev-pi-agent-"));
  let configFd: number | undefined;
  try {
    const routerSource = join(sourceAgentDir, "npm", "node_modules", "pi-9router-ext");
    const routerConfig = join(sourceAgentDir, "9router-config.json");
    if (!existsSync(routerSource) || !existsSync(routerConfig)) throw new Error("Configuração do 9Router indisponível para o executor isolado.");
    const privateConfig = JSON.parse(readFileSync(routerConfig, "utf8"));
    if (typeof privateConfig.baseUrl !== "string") throw new Error("Configuração do 9Router inválida para o executor isolado.");
    mkdirSync(join(tmpAgent, "npm", "node_modules"), { recursive: true });
    cpSync(routerSource, join(tmpAgent, "npm", "node_modules", "pi-9router-ext"), { recursive: true, dereference: true });
    const privateConfigPath = join(tmpAgent, ".9router-config.json");
    writeFileSync(privateConfigPath, JSON.stringify({
      baseUrl: privateConfig.baseUrl,
      ...(typeof privateConfig.apiKey === "string" ? { apiKey: privateConfig.apiKey } : {}),
      enableReasoning: privateConfig.enableReasoning === true,
    }), { mode: 0o600 });
    chmodSync(privateConfigPath, 0o600);
    configFd = openSync(privateConfigPath, "r");
    unlinkSync(privateConfigPath);
    const modelsStore = join(sourceAgentDir, "models-store.json");
    if (existsSync(modelsStore)) cpSync(modelsStore, join(tmpAgent, "models-store.json"));
    writeFileSync(join(tmpAgent, "settings.json"), JSON.stringify({
      defaultProvider: "9router", defaultModel: "DEV", defaultThinkingLevel: "low",
      enabledModels: ["9router/FAST", "9router/DEV", "9router/REASON", "9router/REVIEW", "9router/pi-memory"],
      packages: [join(sandboxAgent, "npm", "node_modules", "pi-9router-ext")], extensions: [], defaultTools: [],
    }));

    const args = ["--die-with-parent", "--new-session", "--unshare-pid", "--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc"];
    const hidden = ["/tmp", "/var", "/home", "/data", "/backup", "/mnt", "/media", "/opt", "/srv", "/run"].filter(existsSync);
    for (const path of hidden) args.push("--tmpfs", path);
    const created = new Set(hidden);
    for (const path of [sandboxHome, nodeInstall, piPackage, WORKSPACE_ROOT, repo, sandboxAgent]) addDestinationDirs(args, path, created);
    // Seal hidden roots before adding the two explicit writable mounts (repo and private agent state).
    // Remounting /home or /tmp afterward would also make those nested mounts read-only.
    for (const path of hidden) args.push("--remount-ro", path);
    // This is a task-scoped private copy: Pi needs it writable for its session/trust locks.
    // The 9Router credential itself is installed read-only below; the sourceAgentDir stays untouched.
    args.push("--ro-bind", nodeInstall, nodeInstall, "--ro-bind", piPackage, piPackage, "--bind", tmpAgent, sandboxAgent);
    if (resolve(WORKSPACE_ROOT) !== repo) args.push("--ro-bind", WORKSPACE_ROOT, WORKSPACE_ROOT);
    const configChildFd = 3 + (repositoryLock.getStore()?.fd === undefined ? 0 : 1);
    args.push("--perms", "0400", "--file", String(configChildFd), join(sandboxAgent, "9router-config.json"), "--bind", repo, repo);
    args.push("--chdir", repo, "--", node, piCli, ...argsForPi);
    const env = { PATH: `${dirname(node)}:/usr/bin:/bin`, HOME: sandboxHome, TMPDIR: "/tmp", LANG: process.env.LANG ?? "C.UTF-8", LC_ALL: process.env.LC_ALL, PI_CODING_AGENT_DIR: sandboxAgent, JEV_ORCHESTRATED: "1" };
    return { bwrap, args, env, configFd, cleanup: () => { if (configFd !== undefined) closeSync(configFd); rmSync(tmpAgent, { recursive: true, force: true }); }, agentDir: sandboxAgent };
  } catch (error) {
    if (configFd !== undefined) closeSync(configFd);
    rmSync(tmpAgent, { recursive: true, force: true });
    throw error;
  }
}

export type RunInfo = { runId: string; sessionId: string; repo: string; goal: string; accept: string[]; scope: string[]; verify: string[]; baseSha?: string; selectedSkill?: string };
export type Verdict = { verdict: "accept" | "incomplete" | "review_required"; exitCode: number; reasons: string[]; advisories: string[]; diffClass: string; review: { required: boolean; satisfied: boolean; by?: string; receipt?: string }; changes: { files: number; added: number; removed: number; diffHash: string; base: string } };
export type ExecResult = { ok: boolean; costUsd: number | null; turns: number; subtype: string; summary: string; timedOut: boolean; ms: number; tokenUsage?: { input?: number; output?: number; cacheRead?: number; cacheWrite?: number; totalTokens?: number }; /** pergunta que só o proprietário pode responder (linha DECISAO_PENDENTE: ...) */ ownerQuestion?: string; skillVisibilityApplied?: boolean };
export type ReviewResult = { ok: boolean; receipt: string | null; exit: number | null; timedOut: boolean; head: string; findings?: string; skipped?: boolean };
export type Evidence = { command: string; ok: boolean; exit: number | string | null; summary: string };

export type Adapters = {
  jev: {
    /** o repositório está habilitado (overlay/perfil) e quais políticas valem */
    status(repo: string): Promise<{ projectMatched: boolean; requireCriteria: boolean }>;
    /** jev-decide task: objetivo, critérios e escopo da demanda (sessão = a da execução orquestrada) */
    register(r: RunInfo): Promise<{ baseSha?: string }>;
    /** classificação do JEV (advisória) */
    route(goal: string, repo: string): Promise<{ task: string | null; ok: boolean; skill?: string | null; skillApplied?: boolean; skillDecisionId?: string }>;
    /** jev-decide evidence: executa a verificação e registra amarrada ao diff */
    evidence(r: RunInfo, command: string, timeoutSec: number): Promise<Evidence>;
    /** jev-decide deliver: o veredito do gate existente (também grava/limpa a pendência) */
    deliver(r: RunInfo, timeoutSec: number): Promise<Verdict | null>;
    /** o recibo de revisão já cobre o diff atual? */
    reviewCovers(r: RunInfo): Promise<boolean>;
  };
  executor: { run(a: { run: RunInfo; prompt: string; attempt: number; policy: Policy }): Promise<ExecResult> };
  reviewer: { review(a: { run: RunInfo; headChanged: boolean; timeoutSec: number }): Promise<ReviewResult> };
  /** publicação/integração (git + GitHub); opcional: sem ele, `--publish` é recusado */
  forge?: import("./forge.ts").Forge;
  /** espera do acompanhamento de CI (injetável nos testes) */
  sleep?: (ms: number) => Promise<void>;
};

const json = (s: string) => {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
};

// Native metadata visibility only: preserve explicit restrictions and leave full skill bodies to Skill.
export function claudeSkillVisibility(selected: string | undefined, repo: string, catalog?: Array<{name: string}>, home = homedir()): {skillOverrides: Record<string, string>} | null {
  const skills = catalog ?? discoverSkills((process.env.JEV_CONSULT_SKILL_DIRS ?? join(home, ".claude/skills")).split(":"), 48);
  if (!selected || !skills.some(s => s.name === selected)) return null;
  const current: Record<string, string> = {};
  for (const path of [join(home, ".claude/settings.json"), join(repo, ".claude/settings.json"), join(repo, ".claude/settings.local.json")]) {
    if (!existsSync(path)) continue;
    try { Object.assign(current, JSON.parse(readFileSync(path, "utf8")).skillOverrides ?? {}); }
    catch { return null; } // Do not override a policy we could not interpret.
  }
  if (["off", "user-invocable-only"].includes(current[selected])) return null;
  const overrides = { ...current };
  for (const name of new Set(["jev", ...skills.map(s => s.name)])) {
    const value = current[name] ?? "on";
    if (!["off", "user-invocable-only"].includes(value)) overrides[name] = name === selected ? value : "name-only";
  }
  return {skillOverrides: overrides};
}

export function realAdapters(opts: { reviewer: "codex" | "grok" }, forge?: import("./forge.ts").Forge): Adapters {
  const jev = (args: string[], cwd: string, timeoutSec: number) => run(JEV_DECIDE, args, { cwd, env: { PATH: `${join(WORKSPACE_ROOT, "bin")}:${process.env.PATH ?? ""}` }, timeoutMs: timeoutSec * 1000 });
  return {
    ...(forge ? { forge } : {}),
    jev: {
      async status(repo) {
        const p = await jev(["status"], repo, 30);
        const j = json(p.stdout);
        return { projectMatched: j?.projectMatched === true, requireCriteria: j?.requireCriteria === true };
      },
      async register(r) {
        const p = await jev(["task", "--session", r.sessionId, "--repo", r.repo, "--goal", r.goal, "--accept", r.accept.join(";"), "--scope", r.scope.join(",")], r.repo, 30);
        if (p.code !== 0) throw new Error(`jev-decide task falhou: ${p.stderr.trim().slice(0, 200)}`);
        const h = await run("git", ["-C", r.repo, "rev-parse", "HEAD"], { timeoutMs: 10_000 });
        return { baseSha: h.code === 0 ? h.stdout.trim() : undefined };
      },
      async route(goal, repo) {
        const p = await run(JEV_DECIDE, ["route"], { cwd: repo, timeoutMs: 60_000, input: goal });
        const j = json(p.stdout);
        const t = j?.task;
        const selected = j?.skill;
        const skillApplied = p.code === 0 && selected?.appliedFromJev === true && selected?.mode === "active" && selected?.status === "ok" && typeof selected?.effective?.skill === "string";
        return { ok: p.code === 0, task: t?.effective?.task ?? null, skill: skillApplied ? selected.effective.skill : null, skillApplied, ...(skillApplied ? {skillDecisionId: selected.decisionId} : {}) };
      },
      async evidence(r, command, timeoutSec) {
        const p = await jev(["evidence", "--session", r.sessionId, "--repo", r.repo, "--cmd", command, "--timeout", String(timeoutSec)], r.repo, timeoutSec + 30);
        const j = json(p.stdout);
        return { command, ok: p.code === 0 && j?.ok === true, exit: j?.exit ?? p.code, summary: String(j?.summary ?? p.stderr.trim().slice(0, 120)) };
      },
      async deliver(r, timeoutSec) {
        const p = await jev(["deliver", "--session", r.sessionId, "--repo", r.repo], r.repo, timeoutSec);
        const j = json(p.stdout);
        return j?.verdict ? ({ ...j, exitCode: p.code ?? j.exitCode } as Verdict) : null;
      },
      async reviewCovers(r) {
        const p = await jev(["review", "--repo", r.repo], r.repo, 60);
        const j = json(p.stdout);
        return Array.isArray(j?.receipts) && j.receipts.some((x: any) => x.coversCurrentDiff);
      },
    },
    executor: {
      // Pi headless reutiliza a configuração nativa consolidada (DEV/9Router), sem escolher fallback.
      async run({ run: r, prompt, attempt, policy }) {
        const agentDir = process.env.JEV_RUN_PI_AGENT_DIR ?? join(homedir(), ".pi", "agent");
        const input = prompt;
        let eventBuffer = "", observedTurns = 0, turnLimitHit = false;
        const sandbox = confinedPiCommand(r.repo, agentDir, ["--print", "--mode", "json", "--no-session", "--agent-dir", join(homedir(), ".pi", "agent"), "--thinking", "low", "--tools", "read,write,edit,grep,find,ls", "--no-mcp", "--extension", join(WORKSPACE_ROOT, "pi", "extensions", "orchestrator-guard.ts")]);
        let p: Proc;
        try {
          p = await run(sandbox.bwrap, sandbox.args, {
            cwd: r.repo, env: { ...sandbox.env, PI_WORKSPACE_TASK_ID: r.sessionId }, inheritEnv: false, passFds: [sandbox.configFd!],
            timeoutMs: policy.executor.timeoutSec * 1000, input,
            onStdout(chunk) {
              eventBuffer += chunk;
              const lines = eventBuffer.split("\n"); eventBuffer = lines.pop() ?? "";
              for (const line of lines) {
                const event = json(line);
                if (event?.type === "turn_end") observedTurns++;
                if (event?.type === "turn_start" && observedTurns >= turnsFor(policy, attempt)) { turnLimitHit = true; return true; }
              }
              return false;
            },
          });
        } finally { sandbox.cleanup(); }
        const events = p.stdout.split("\n").filter(Boolean).flatMap((line) => { const e = json(line); return e ? [e] : []; });
        const ended = events.filter((e) => e.type === "message_end" && e.message?.role === "assistant").map((e) => e.message);
        const last = ended.at(-1);
        const full = Array.isArray(last?.content) ? last.content.filter((c: any) => c.type === "text").map((c: any) => c.text).join("\n") : String(last?.content ?? p.stderr);
        const usage = ended.reduce((a: any, m: any) => {
          for (const k of ["input", "output", "cacheRead", "cacheWrite", "totalTokens"]) if (typeof m.usage?.[k] === "number") a[k] = (a[k] ?? 0) + m.usage[k];
          if (typeof m.usage?.cost?.total === "number") a.cost = (a.cost ?? 0) + m.usage.cost.total;
          return a;
        }, {});
        const oq = /^DECISAO_PENDENTE:\s*(.+)$/m.exec(full)?.[1]?.trim();
        const settled = events.findLast((e) => e.type === "agent_settled");
        return { ok: !turnLimitHit && !p.timedOut && p.code === 0 && !!last && last.stopReason !== "error" && settled?.aborted !== true, skillVisibilityApplied: false, costUsd: typeof usage.cost === "number" ? usage.cost : null, tokenUsage: usage, turns: events.filter((e) => e.type === "turn_end").length, subtype: turnLimitHit ? "turn-limit" : p.timedOut ? "timeout" : String(last?.stopReason ?? `exit-${p.code}`), summary: full.slice(0, 300), timedOut: p.timedOut, ms: p.ms, ...(oq ? { ownerQuestion: oq } : {}) };
      },
    },
    reviewer: {
      // Revisão independente = team-delegate (sandbox read-only, recibo emitido por ele). Aqui só se lê o recibo do stderr.
      async review({ run: r, headChanged, timeoutSec }) {
        const scope = headChanged && r.baseSha ? ["--base", r.baseSha] : ["--uncommitted"];
        const task = "Revise o diff por bugs reais, regressões e riscos de segurança/autorização. Responda em no máximo 10 linhas. Termine com uma linha exata REVIEW_RESULT: PASS se não houver achados bloqueantes, ou REVIEW_RESULT: FAIL se houver bugs a corrigir.";
        const p = await run(TEAM_DELEGATE, [opts.reviewer, "review", ...scope, "--cwd", r.repo, "--task", task], { cwd: r.repo, env: { TEAM_DELEGATE_TIMEOUT: String(timeoutSec) }, timeoutMs: (timeoutSec + 60) * 1000 });
        const m = /recibo de revisão: (\{.*\})/.exec(p.stderr);
        const outcome = /^REVIEW_RESULT:\s*(PASS|FAIL)\s*$/m.exec(p.stdout)?.[1];
        return { ok: p.code === 0 && outcome === "PASS", receipt: outcome === "PASS" && m ? (json(m[1])?.receipt ?? null) : null, exit: p.code, timedOut: p.timedOut, head: p.stdout.split("\n").slice(0, 3).join(" ").slice(0, 200), ...(outcome === "FAIL" ? { findings: p.stdout.slice(-6000) } : {}) };
      },
    },
  };
}
