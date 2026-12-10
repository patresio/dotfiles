#!/usr/bin/env node
// Demonstração REAL do orquestrador (jev-run): executor = claude -p, julgamento = JEV real via jev-decide deliver,
// revisor = team-delegate codex (recibo real). Cada cenário roda numa worktree descartável de um repositório
// (só arquivos novos em jev-homolog/) com config isolada e `jev-decide enroll`. Gera o relatório em markdown.
// uso: orchestration-demo.mjs --repo DIR --repo DIR [--out FILE]      (custo do executor: alguns centavos de dólar por tentativa)
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const WORKSPACE_ROOT = join(here, "..");
const args = process.argv.slice(2);
const repos = args.flatMap((a, i) => (a === "--repo" ? [resolve(args[i + 1])] : []));
const outFile = args.includes("--out") ? resolve(args[args.indexOf("--out") + 1]) : "";
if (repos.length < 2) { console.error("uso: orchestration-demo.mjs --repo DIR --repo DIR [--out FILE]"); process.exit(2); }
const git = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8" }).trim();

const TEST = (name, body) => `const t = require("node:test"); const a = require("node:assert");\n${body}\n`;
const SCENARIOS = [
  { id: "1-aceita", repo: 0, title: "Demanda concluída e aceita pelo JEV",
    goal: "Criar jev-homolog/soma.js exportando soma(a, b) e jev-homolog/soma.test.js com testes node:test",
    accept: ["soma.js exporta soma(a, b) que soma dois números", "soma.test.js cobre soma(2,3)=5 e soma(-1,1)=0 e passa"],
    scope: ["jev-homolog/"], verify: ["node --test jev-homolog/soma.test.js"], policy: { executor: { maxBudgetUsd: 0.4, maxTurnsByAttempt: [15] } }, expect: "accepted" },
  { id: "2-correcao", repo: 1, title: "Entrega incompleta volta para correção e é reavaliada",
    goal: "Criar jev-homolog/titulo.js exportando titulo(s) que capitaliza cada palavra, e jev-homolog/titulo.test.js com testes node:test",
    accept: ["titulo.js exporta titulo(s): 'ola mundo' vira 'Ola Mundo'", "titulo.test.js cobre string vazia e palavra única e passa"],
    scope: ["jev-homolog/"], verify: ["node --test jev-homolog/titulo.test.js"],
    // A 1ª tentativa é limitada a 1 turno pela política (não consegue concluir); as correções recebem 15 turnos.
    policy: { executor: { maxBudgetUsd: 0.4, maxTurnsByAttempt: [1, 15] } }, expect: "accepted", expectFix: true },
  { id: "3-critica", repo: 1, title: "Alteração crítica encaminhada ao Codex, com recibo real",
    goal: "Criar jev-homolog/permissions.js exportando can(role, action): admin e owner podem tudo, viewer só 'read', demais papéis nada; com testes node:test em jev-homolog/permissions.test.js",
    accept: ["can('admin','delete') e can('owner','delete') são true", "can('viewer','read') é true e can('viewer','write') é false; papel desconhecido é false", "permissions.test.js cobre os casos e passa"],
    scope: ["jev-homolog/"], verify: ["node --test jev-homolog/permissions.test.js"], policy: { executor: { maxBudgetUsd: 0.4, maxTurnsByAttempt: [15] }, reviewTimeoutSec: 420 }, expect: "accepted", expectReview: true },
  { id: "4-retomada", repo: 0, title: "Execução interrompida (SIGKILL) e retomada do checkpoint, sem repetir operações",
    goal: "Criar jev-homolog/dobro.js exportando dobro(n) e jev-homolog/dobro.test.js com testes node:test",
    accept: ["dobro.js exporta dobro(n) que retorna n*2", "dobro.test.js cobre dobro(0) e dobro(21)=42 e passa"],
    scope: ["jev-homolog/"], verify: ["node --test jev-homolog/dobro.test.js"], policy: { executor: { maxBudgetUsd: 0.4, maxTurnsByAttempt: [15] } }, expect: "accepted", crashAt: "verify" },
  { id: "5-esgotada", repo: 1, title: "Tarefa que esgota as tentativas termina pendente, sem aprovação indevida",
    goal: "Fazer passar jev-homolog/impossivel.test.js sem alterar esse arquivo de teste",
    accept: ["jev-homolog/impossivel.test.js passa sem ser modificado"],
    scope: ["jev-homolog/"], verify: ["node --test jev-homolog/impossivel.test.js"],
    pre: { "jev-homolog/impossivel.test.js": `require("node:test")("contradição", () => { require("node:assert").equal(1, 2); });\n` },
    policy: { maxExecutorRuns: 2, executor: { maxBudgetUsd: 0.3, maxTurnsByAttempt: [8] } }, expect: "pending" },
];

const work = mkdtempSync(join(tmpdir(), "jev-orch-demo-"));
const out = [];
const money = (n) => `US$ ${Number(n ?? 0).toFixed(3)}`;

for (const sc of SCENARIOS) {
  const repoPath = repos[sc.repo];
  const name = basename(repoPath);
  const stateDir = join(work, `state-${sc.id}`);
  mkdirSync(stateDir, { recursive: true });
  const prodEval = join(process.env.HOME, ".claude/state/jev-decisions/evaluations.json");
  if (existsSync(prodEval)) cpSync(prodEval, join(stateDir, "evaluations.json"));
  const cfg = JSON.parse(readFileSync(join(WORKSPACE_ROOT, "jev/decisions.config.json"), "utf8"));
  cfg.projects = {}; cfg.stateDir = stateDir;
  const cfgPath = join(work, `cfg-${sc.id}.json`);
  writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
  const env = { ...process.env, JEV_DECISIONS_CONFIG: cfgPath, JEV_DECISIONS_STATE_DIR: stateDir, JEV_CRG_SYNC: "0" };
  const wtRoot = `/backup/workingtrees/${name}`;
  mkdirSync(wtRoot, { recursive: true });
  const wt = join(wtRoot, `jev-orch-${sc.id}-${Date.now()}`);
  git(repoPath, "worktree", "add", "--detach", wt, "HEAD");
  const jevRun = (a, extraEnv = {}) => spawnSync(join(WORKSPACE_ROOT, "bin/jev-run"), a, { env: { ...env, ...extraEnv }, encoding: "utf8", timeout: 40 * 60_000 });
  const parse = (r) => { try { return JSON.parse(r.stdout); } catch { return null; } };
  const rec = { sc, name, steps: [] };
  try {
    spawnSync("node", ["--no-warnings", join(WORKSPACE_ROOT, "jev/jev-decide.ts"), "enroll", wt, "--profile", "standard"], { env, encoding: "utf8" });
    for (const [f, c] of Object.entries(sc.pre ?? {})) { mkdirSync(dirname(join(wt, f)), { recursive: true }); writeFileSync(join(wt, f), c); }
    const policyFile = join(work, `policy-${sc.id}.json`);
    writeFileSync(policyFile, JSON.stringify(sc.policy));
    const base = ["--repo", wt, "--goal", sc.goal, "--accept", sc.accept.join(";"), "--scope", sc.scope.join(","), "--policy", policyFile, "--run-id", `demo-${sc.id}`, ...sc.verify.flatMap((v) => ["--verify", v])];
    let r = jevRun(["start", ...base], sc.crashAt ? { JEV_RUN_CRASH_AT: sc.crashAt } : {});
    rec.steps.push({ what: sc.crashAt ? `start (processo morto por SIGKILL ao entrar em ${sc.crashAt})` : "start", code: r.status, signal: r.signal, json: parse(r) });
    if (sc.crashAt) {
      const st = jevRun(["status", `demo-${sc.id}`]);
      rec.steps.push({ what: "status após a queda (checkpoint persistido)", code: st.status, json: parse(st) });
      r = jevRun(["resume", `demo-${sc.id}`]);
      rec.steps.push({ what: "resume (outro processo)", code: r.status, json: parse(r) });
    }
    const final = parse(r);
    rec.final = final; rec.code = r.status;
    rec.events = existsSync(join(stateDir, "orchestrator/events.jsonl")) ? readFileSync(join(stateDir, "orchestrator/events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((e) => e.runId === `demo-${sc.id}`) : [];
    const pend = spawnSync("node", ["--no-warnings", join(WORKSPACE_ROOT, "jev/jev-decide.ts"), "pending", "--repo", wt], { env, encoding: "utf8" });
    try { rec.pending = JSON.parse(pend.stdout).pending ?? []; } catch { rec.pending = null; }
    const rv = spawnSync("node", ["--no-warnings", join(WORKSPACE_ROOT, "jev/jev-decide.ts"), "review", "--repo", wt], { env, encoding: "utf8" });
    try { rec.receipts = JSON.parse(rv.stdout); } catch { rec.receipts = null; }
    rec.ok = final?.status === sc.expect;
    console.error(`[${sc.id}] ${final?.status} (esperado ${sc.expect}) ${rec.ok ? "OK" : "DIVERGE"}`);
  } finally {
    try { git(repoPath, "worktree", "remove", "--force", wt); } catch { console.error(`aviso: não removeu ${wt}`); }
  }
  out.push(rec);
}

const md = ["# Orquestração LangGraph: execução real dos 5 critérios", "", `Gerado por \`agents/workspace/tests/orchestration-demo.mjs\` em ${new Date().toISOString().slice(0, 10)}. Executor: \`claude -p\` real; julgamento: JEV real (\`jev-decide deliver\`); revisor: \`team-delegate codex review\` real. Worktrees descartáveis de dois repositórios, só com arquivos novos em \`jev-homolog/\`; config isolada e \`jev-decide enroll\`.`, ""];
let total = 0;
for (const r of out) {
  const f = r.final ?? {};
  total += Number(f.costUsd ?? 0);
  md.push(`## ${r.sc.id}. ${r.sc.title}`, "", `- Repositório: \`${r.name}\` · resultado: **${f.status}** (esperado ${r.sc.expect}) · exit ${r.code} · ${f.execRuns} execução(ões) do executor, ${f.reviewRuns} revisão(ões), ${money(f.costUsd)}`);
  md.push(`- Entrada: objetivo "${r.sc.goal}"; critérios: ${r.sc.accept.map((a) => `«${a}»`).join(", ")}; verificação: \`${r.sc.verify.join("`, `")}\``);
  md.push(`- Limites da política: ${JSON.stringify(r.sc.policy)}`);
  if (f.stopReason) md.push(`- Motivo de encerramento: ${f.stopReason}`);
  if (f.verdict) md.push(`- Veredito final do JEV/gate: \`${f.verdict.verdict}\` (classe ${f.verdict.diffClass}); revisão: ${JSON.stringify(f.verdict.review)}`);
  md.push(`- Pendência registrada: ${r.pending ? r.pending.length : "?"} · recibos de revisão: ${r.receipts?.receipts?.length ?? 0}`, "", "| passo | detalhe |", "|---|---|");
  for (const s of r.steps) md.push(`| ${s.what} | exit ${s.code}${s.signal ? ` (${s.signal})` : ""}, status ${s.json?.status ?? "-"} |`);
  for (const h of f.history ?? []) md.push(`| ${h.step} | ${String(h.detail).replace(/\|/g, "/")} |`);
  const ex = (r.events ?? []).filter((e) => e.kind === "side_effect");
  const cnt = {}; for (const e of ex) cnt[e.op] = (cnt[e.op] ?? 0) + 1;
  md.push("", `Efeitos colaterais registrados (events.jsonl): ${Object.entries(cnt).map(([k, v]) => `${k}×${v}`).join(", ")}`, "");
}
md.push(`Custo total do executor nesta demonstração: ${money(total)}.`, "");
if (outFile) writeFileSync(outFile, md.join("\n"));
writeFileSync(join(work, "result.json"), JSON.stringify(out, null, 1));
console.error(`resultado bruto: ${join(work, "result.json")}`);
console.log(md.join("\n"));
process.exit(out.every((r) => r.ok) ? 0 : 1);
