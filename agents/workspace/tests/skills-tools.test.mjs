// Planejador de orquestração e scripts das skills (somente leitura) em um repositório git temporário.
// Run: node --test agents/workspace/tests/skills-tools.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const skills = join(root, "agents/skills");
const { planOrchestration, partitionScope, describePlan, delegationsFor, MAX_WORKERS } = await import("../jev/orchestration.ts");

test("planejador: pedido simples não gera aviso; nenhum veredito de complexidade existe", () => {
  for (const prompt of ["Crie um script Python para organizar arquivos.", "Crie uma calculadora desktop.", "Corrija o texto deste botão.", "corrigir um typo no README"]) {
    const p = planOrchestration({ prompt });
    assert.equal(p.advice, false, prompt);
    assert.equal(p.mode, undefined, "o planejador não decide direto/orquestrar");
    assert.match(describePlan(p), /faça direto/);
  }
});

test("planejador: pedidos curtos que escondem trabalho grande são reconhecidos pelo conteúdo, não pelo tamanho", () => {
  const adr = planOrchestration({ prompt: "Execute a ADR-001." });
  assert.equal(adr.documentRef, true); assert.equal(adr.advice, true);
  assert.match(describePlan(adr), /docs-plan/);
  const m01 = planOrchestration({ prompt: "Vamos terminar o M01." });
  assert.equal(m01.documentRef, true);
  const sec = planOrchestration({ prompt: "Corrija toda a segurança do backend." });
  assert.equal(sec.sensitive, true); assert.equal(sec.independentReview, true);
  const names = sec.competencies.map((c) => `${c.agent}:${c.skills.join("+")}`);
  assert.ok(names.some((n) => n.startsWith("worker:") && n.includes("security-engineering")));
  assert.ok(names.some((n) => n.includes("backend-engineering")));
  assert.match(describePlan(sec), /recibo de revisão independente/);
});

test("planejador: competências por conteúdo e por caminho; áreas disjuntas viram delegações com skills especialistas", () => {
  const p = planOrchestration({ prompt: "adicionar torneios com tela pública e área administrativa protegida", scope: ["web/app/torneios", "api/torneios", "db/migrations", "tests/e2e"] });
  const agents = new Set(p.competencies.map((c) => c.agent));
  for (const a of ["frontend", "worker", "qa"]) assert.ok(agents.has(a), `faltou ${a}`);
  assert.equal(partitionScope(["a/1/x", "a/1/y", "b/2"]).length, 2);
  assert.ok(p.maxWorkers <= MAX_WORKERS);
  const d = delegationsFor(p);
  assert.equal(d.length, p.groups.length);
  const byOwner = Object.fromEntries(d.map((x) => [x.owner[0].split("/")[0], x]));
  assert.equal(byOwner.web.agent, "frontend");
  assert.ok(byOwner.db.skills.includes("database-engineering"));
  assert.equal(byOwner.tests.agent, "qa");
});

test("planejador: delegação útil sem Herdr (subagent) e com Herdr (worktrees paralelas)", () => {
  const scope = ["web/x", "api/y"];
  assert.ok(delegationsFor(planOrchestration({ prompt: "implementar tela e api", scope, herdr: false })).every((d) => d.via === "subagent"));
  assert.ok(delegationsFor(planOrchestration({ prompt: "implementar tela e api", scope, herdr: true })).every((d) => d.via === "herdr"));
  assert.equal(planOrchestration({ prompt: "[TAREFA DELEGADA] migrar o schema" }).delegated, true);
});

function repo() {
  const dir = mkdtempSync(join(tmpdir(), "skills-tools-"));
  const g = (...a) => execFileSync("git", ["-C", dir, ...a], { encoding: "utf8" });
  g("init", "-q", "-b", "work"); g("config", "user.email", "t@t"); g("config", "user.name", "t");
  mkdirSync(join(dir, "src")); mkdirSync(join(dir, "docs"));
  writeFileSync(join(dir, "src/auth.mjs"), "export function login() {}\nexport const OLD_LIMIT = 1;\n");
  writeFileSync(join(dir, "docs/guide.md"), "Use `login` and OLD_LIMIT from src/auth.mjs.\n");
  g("add", "."); g("commit", "-qm", "base");
  const base = g("rev-parse", "HEAD").trim();
  writeFileSync(join(dir, "src/auth.mjs"), "export function signIn() {}\nexport const NEW_LIMIT = 2;\n");
  writeFileSync(join(dir, "src/extra.mjs"), "export const extra = 1;\n");
  return { dir, base, g };
}
const run = (script, ...args) => {
  const r = spawnSync("node", ["--no-warnings", join(skills, script), ...args], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};

test("review-pack, api-surface, stale-docs e pr-body funcionam sobre o diff", () => {
  const { dir, base, g } = repo();
  const rp = run("review/scripts/review-pack.mjs", "--repo", dir, "--base", base);
  assert.equal(rp.independentReviewRequired, true, "auth.mjs é área sensível");
  assert.equal(rp.sourceWithoutTests, true);
  const api = run("refactor-safe/scripts/api-surface.mjs", "--repo", dir, "--base", base);
  assert.equal(api.removedAny, true);
  assert.deepEqual(api.changed.find((c) => c.file === "src/auth.mjs").removed.sort(), ["OLD_LIMIT", "login"]);
  const docs = run("docs/scripts/stale-docs.mjs", "--repo", dir, "--base", base);
  assert.ok(docs.staleCandidates.some((d) => d.doc === "docs/guide.md"), "o guia cita símbolos removidos e não foi atualizado");
  g("add", "."); g("commit", "-qm", "feat: rename login");
  const body = spawnSync("node", ["--no-warnings", join(skills, "delivery/scripts/pr-body.mjs"), "--repo", dir, "--base", base, "--verified", "node --test: ok"], { encoding: "utf8" });
  assert.match(body.stdout, /feat: rename login/); assert.match(body.stdout, /node --test: ok/);
});

test("preflight acusa árvore suja e segredo no diff sem imprimir o valor", () => {
  const { dir } = repo();
  const token = "ghp_" + "a".repeat(36);
  writeFileSync(join(dir, "src/extra.mjs"), `export const t = "${token}";\n`);
  execFileSync("git", ["-C", dir, "add", "-N", "src/extra.mjs"]);
  const r = spawnSync("node", ["--no-warnings", join(skills, "delivery/scripts/preflight.mjs"), "--repo", dir], { encoding: "utf8" });
  assert.doesNotMatch(r.stdout, new RegExp(token));
  const out = JSON.parse(r.stdout);
  assert.equal(out.ok, false);
  assert.equal(out.checks.find((c) => c.name === "tree-clean").ok, false);
  assert.equal(out.checks.find((c) => c.name === "secrets-in-diff").ok, false);
});

test("plan.mjs: com Herdr gera herdr-delegate por grupo; sem Herdr gera delegação nativa", () => {
  const run = (env) => JSON.parse(spawnSync("node", ["--no-warnings", join(skills, "orchestrate/scripts/plan.mjs"), "--prompt", "migrar schema e ajustar a tela", "--scope", "web/a,db/b", "--repo", "/r"], { encoding: "utf8", env: { ...process.env, HERDR_ENV: "", ...env } }).stdout);
  const h = run({ HERDR_ENV: "1" });
  assert.equal(h.delegations.length, 2);
  assert.match(h.delegations[0].command, /herdr-delegate --repo \/r --branch feat\/web-a/);
  assert.match(h.delegations[0].task, /^\[TAREFA DELEGADA\] agente=frontend/);
  const n = run({});
  assert.equal(n.delegations.length, 2);
  assert.match(n.delegations[1].command, /subagent \{agent: "worker"/);
});

test("skills novas passam na validação da especificação Agent Skills", () => {
  const r = spawnSync("node", ["--no-warnings", join(root, "agents/workspace/bin/skills-check"), "--source-only", "--json"], { encoding: "utf8" });
  const text = r.stdout + r.stderr;
  for (const n of ["orchestrate", "review", "docs", "delivery", "delegate", "refactor-safe", "requirements-engineering", "software-architecture", "backend-engineering", "database-engineering", "security-engineering", "frontend-engineering", "qa-engineering", "unslop", "break-ui", "fix-layout-shift", "review-animations", "animation-performance", "prototype", "learn-taste", "improve-animations"]) {
    assert.doesNotMatch(text, new RegExp(`${n}:`), `${n} com problema: ${text.slice(0, 400)}`);
  }
});

test("preflight acusa agente Herdr apontando para worktree removida", () => {
  const dir = mkdtempSync(join(tmpdir(), "pf-herdr-"));
  spawnSync("git", ["init", "-q", dir]);
  const fixture = JSON.stringify({ result: { agents: [{ pane_id: "w1:p1", cwd: join(dir, "removida") }, { pane_id: "w1:p2", cwd: dir }] } });
  const r = spawnSync("node", ["--no-warnings", join(skills, "delivery/scripts/preflight.mjs"), "--repo", dir], { encoding: "utf8", env: { ...process.env, JEV_PREFLIGHT_HERDR_AGENTS: fixture } });
  assert.match(r.stdout, /herdr-agentes/);
  assert.match(r.stdout, /w1:p1/);
  assert.doesNotMatch(r.stdout, /w1:p2/);
});

test("preflight acusa dois agentes Herdr na mesma worktree", () => {
  const dir = mkdtempSync(join(tmpdir(), "pf-herdr2-"));
  spawnSync("git", ["init", "-q", dir]);
  const fixture = JSON.stringify({ result: { agents: [{ pane_id: "w1:p1", cwd: dir }, { pane_id: "w1:p3", cwd: dir }] } });
  const r = spawnSync("node", ["--no-warnings", join(skills, "delivery/scripts/preflight.mjs"), "--repo", dir], { encoding: "utf8", env: { ...process.env, JEV_PREFLIGHT_HERDR_AGENTS: fixture } });
  assert.match(r.stdout, /herdr-worktree-exclusiva/);
  assert.match(r.stdout, /w1:p1\+w1:p3/);
});
