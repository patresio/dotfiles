// Conselho de revisão: o mesmo pedido, ao mesmo tempo, para especialistas de fornecedores diferentes (Claude, Codex, Grok)
// pelo team-delegate, sempre em modo de consulta (review | investigate). Quem não responde (sem login, cota, CLI ausente,
// tempo esgotado) fica registrado como indisponível; abaixo do quórum o resultado é SEM_QUORUM e nunca aprova.
// O gatilho é fixo (quem chama decide quando: você, o coordenador ou uma regra), não palpite do modelo.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { append, exclude, location, type Member } from "./registro.ts";

export const MEMBERS = ["claude", "codex", "grok"];
export const VENDOR: Record<string, string> = { claude: "Anthropic", codex: "OpenAI", grok: "xAI" };
const DELEGATE = process.env.TEAM_DELEGATE_BIN ?? join(dirname(fileURLToPath(import.meta.url)), "..", "bin", "team-delegate");

export type Options = { mode: "review" | "investigate"; cwd: string; task?: string; scope: string[]; members: string[]; quorum: number; timeout: number };
export type Result = Member & { code: number | null; output: string };

/** Classifica a saída do team-delegate: respondeu ou o motivo de não contar. */
export function classify(code: number | null, output: string): string {
  if (code === 0) return "ok";
  if (/rate.?limit|quota|usage limit|limit reached|\b429\b|cota/i.test(output)) return "indisponível: cota";
  switch (code) {
    case 3: return "recusado: delegação recursiva";
    case 4: return "indisponível: sem login";
    case 5: return "indisponível: CLI ausente";
    case 6: return "descartado: violou o modo somente leitura";
    case 124: case 137: return "indisponível: tempo esgotado";
    default: return `indisponível: falha (saída ${code})`;
  }
}

/** Corpo da resposta (depois do cabeçalho do team-delegate), veredito e uma linha de resumo. */
export function digest(output: string): { body: string; verdict?: "PASS" | "FAIL"; summary: string } {
  const body = output.split(/\n\s*\n/).slice(1).join("\n\n").split("\n--- stderr")[0].trim();
  const verdict = [...body.matchAll(/^\W*(?:REVIEW_RESULT|VERDICT):\s*(PASS|FAIL|APPROVED|CHANGES_REQUIRED)\W*$/gm)].at(-1)?.[1];
  // RESUMO pedido no contrato; sem ele, a linha "Resultado" ou a última linha com conteúdo: a resposta costuma
  // vir no fim, e a primeira linha muitas vezes é só o anúncio do que o modelo vai fazer.
  const lines = body.split("\n").map((l) => l.replace(/\*\*/g, "").trim()).filter((l) => l && !/^\W*(REVIEW_RESULT|VERDICT):/.test(l));
  const line = body.match(/^\W*RESUMO:\s*(.+)$/m)?.[1]?.replace(/\*\*/g, "").trim()
    ?? lines.find((l) => /^\W*Resultado\W/i.test(l))?.replace(/^\W*Resultado\W*\s*/i, "")
    ?? lines.at(-1) ?? "";
  return { body, verdict: verdict ? (verdict === "PASS" || verdict === "APPROVED" ? "PASS" : "FAIL") : undefined, summary: line.slice(0, 200) };
}

function run(agent: string, o: Options): Promise<Result> {
  const args = [agent, o.mode, "--cwd", o.cwd, "--timeout", String(o.timeout), ...o.scope, ...(o.task ? ["--task", o.task] : [])];
  return new Promise((done) => {
    const child = spawn(DELEGATE, args, { cwd: o.cwd, env: process.env, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { out += d; });
    child.on("error", () => done({ agent, code: 5, output: out, status: "indisponível: team-delegate não executou", summary: "" }));
    child.on("close", (code) => {
      const status = classify(code, out), d = digest(out);
      done({ agent, code, output: out, status, summary: status === "ok" ? d.summary : status, ...(status === "ok" && d.verdict ? { verdict: d.verdict } : {}) });
    });
  });
}

export type Outcome = { verdict: "PASS" | "FAIL" | "OK" | "SEM_QUORUM"; answered: number; diverge: boolean; results: Result[]; dir: string | null; text: string };

/** Agrega: review precisa de quórum de vereditos (fornecedores distintos); um FAIL reprova; investigate precisa de quórum de respostas. */
export function decide(mode: Options["mode"], results: Result[], quorum: number): Pick<Outcome, "verdict" | "answered" | "diverge"> {
  const counted = results.filter((r) => r.status === "ok" && (mode === "investigate" || r.verdict));
  const vendors = new Set(counted.map((r) => VENDOR[r.agent] ?? r.agent));
  const verdicts = new Set(counted.map((r) => r.verdict).filter(Boolean));
  if (vendors.size < quorum) return { verdict: "SEM_QUORUM", answered: vendors.size, diverge: false };
  if (mode === "investigate") return { verdict: "OK", answered: vendors.size, diverge: false };
  return { verdict: verdicts.has("FAIL") ? "FAIL" : "PASS", answered: vendors.size, diverge: verdicts.size > 1 };
}

export async function council(o: Options): Promise<Outcome> {
  const results = await Promise.all(o.members.map((m) => run(m, o)));
  const d = decide(o.mode, results, o.quorum);
  const where = location(o.cwd);
  let dir: string | null = null;
  const head = `Conselho (${o.mode}): ${d.verdict} — ${d.answered} de ${o.members.length} contaram (quórum ${o.quorum})${d.diverge ? "; divergem" : ""}`;
  const lines = [head, ...results.map((r) => `- ${r.agent}: ${r.status === "ok" ? `${r.verdict ?? "respondeu"} — ${r.summary}` : r.status}`)];
  if (where) {
    exclude(where.root);
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    dir = join(where.root, ".jev", "council", `${stamp}-${o.mode}`);
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    for (const r of results) writeFileSync(join(dir, `${r.agent}.md`), r.output, { mode: 0o600 });
    lines.push(`Respostas completas: ${relative(o.cwd, dir) || dir}/`);
    writeFileSync(join(dir, "resumo.md"), lines.join("\n") + "\n", { mode: 0o600 });
    append(o.cwd, { kind: "council", mode: o.mode, verdict: d.verdict, dir: relative(where.root, dir),
      members: results.map(({ agent, status, verdict, summary }) => ({ agent, status, ...(verdict ? { verdict } : {}), summary })) });
  }
  return { ...d, results, dir, text: lines.join("\n") };
}
