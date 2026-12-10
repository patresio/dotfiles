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
const { planOrchestration, partitionScope, describePlan, MAX_WORKERS } = await import("../jev/orchestration.ts");

test("planejador: pequeno vai direto; moderado orquestra; pesquisa e revisão nunca fazem fan-out", () => {
  assert.equal(planOrchestration({ task: "implementation", complexity: "simple", prompt: "ajustar um texto" }).mode, "direct");
  assert.equal(planOrchestration({ task: "mechanical", complexity: "moderate" }).mode, "direct");
  assert.equal(planOrchestration({ task: "research", complexity: "complex" }).mode, "direct");
  const review = planOrchestration({ task: "review", complexity: "complex" });
  assert.equal(review.mode, "direct"); assert.deepEqual(review.skills, ["review-pack"]);
  const p = planOrchestration({ task: "implementation", complexity: "normal", prompt: "refatorar o módulo", scope: ["a/x", "b/y"] });
  assert.equal(p.mode, "orchestrate");
  assert.ok(p.roles.includes("refactorer") && p.roles.includes("judge") && p.roles.includes("reviewer"));
  assert.ok(!p.roles.includes("architect"), "sem área sensível nem complexidade alta");
});

test("planejador: área sensível exige revisão independente e arquiteto; workers limitados a 4 em grupos disjuntos", () => {
  const p = planOrchestration({ task: "implementation", complexity: "complex", prompt: "mudar a autorização do tenant", scope: ["a/1", "b/1", "c/1", "d/1", "e/1", "f/1"] });
  assert.equal(p.independentReview, true);
  assert.ok(p.roles.includes("architect"));
  assert.equal(p.maxWorkers, MAX_WORKERS);
  assert.equal(partitionScope(["a/1/x", "a/1/y", "b/2"]).length, 2);
  assert.match(describePlan(p), /revisão independente obrigatória/);
});

test("planejador: sem classificação (JEV desligado) só orquestra com sinais fortes; Herdr muda o modo de delegação", () => {
  assert.equal(planOrchestration({ prompt: "corrigir um typo no README" }).mode, "direct");
  assert.equal(planOrchestration({ prompt: "migrar o schema e documentar a segurança", scope: ["a/1", "b/1", "c/1"] }).mode, "orchestrate");
  assert.match(describePlan(planOrchestration({ task: "architecture", complexity: "complex", herdr: true })), /herdr-delegate/);
  assert.match(describePlan(planOrchestration({ task: "architecture", complexity: "complex", herdr: false })), /subagent/);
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

test("judge-pack: manifesto por área e evidência paginada sem repetir arquivo entre páginas", () => {
  const { dir, base } = repo();
  const m = run("completion-judge/scripts/judge-pack.mjs", "--repo", dir, "--base", base, "--manifest");
  assert.equal(m.groups["src/auth.mjs"].files, 1);
  const p1 = run("completion-judge/scripts/judge-pack.mjs", "--repo", dir, "--base", base, "--criterion", "auth signIn", "--size", "1");
  assert.equal(p1.files.length, 1); assert.equal(p1.files[0].file, "src/auth.mjs"); assert.equal(p1.next, "--page 2");
  const p2 = run("completion-judge/scripts/judge-pack.mjs", "--repo", dir, "--base", base, "--criterion", "auth signIn", "--size", "1", "--page", "2");
  assert.equal(p2.files.length, 1); assert.notEqual(p2.files[0].file, p1.files[0].file);
});

test("review-pack, api-surface, stale-docs e pr-body funcionam sobre o diff", () => {
  const { dir, base, g } = repo();
  const rp = run("review-pack/scripts/review-pack.mjs", "--repo", dir, "--base", base);
  assert.equal(rp.independentReviewRequired, true, "auth.mjs é área sensível");
  assert.equal(rp.sourceWithoutTests, true);
  const api = run("refactor-safe/scripts/api-surface.mjs", "--repo", dir, "--base", base);
  assert.equal(api.removedAny, true);
  assert.deepEqual(api.changed.find((c) => c.file === "src/auth.mjs").removed.sort(), ["OLD_LIMIT", "login"]);
  const docs = run("doc-sync/scripts/stale-docs.mjs", "--repo", dir, "--base", base);
  assert.ok(docs.staleCandidates.some((d) => d.doc === "docs/guide.md"), "o guia cita símbolos removidos e não foi atualizado");
  g("add", "."); g("commit", "-qm", "feat: rename login");
  const body = spawnSync("node", ["--no-warnings", join(skills, "pr-flow/scripts/pr-body.mjs"), "--repo", dir, "--base", base, "--verified", "node --test: ok"], { encoding: "utf8" });
  assert.match(body.stdout, /feat: rename login/); assert.match(body.stdout, /node --test: ok/);
});

test("preflight acusa árvore suja e segredo no diff sem imprimir o valor", () => {
  const { dir } = repo();
  const token = "ghp_" + "a".repeat(36);
  writeFileSync(join(dir, "src/extra.mjs"), `export const t = "${token}";\n`);
  execFileSync("git", ["-C", dir, "add", "-N", "src/extra.mjs"]);
  const r = spawnSync("node", ["--no-warnings", join(skills, "devops-preflight/scripts/preflight.mjs"), "--repo", dir], { encoding: "utf8" });
  assert.doesNotMatch(r.stdout, new RegExp(token));
  const out = JSON.parse(r.stdout);
  assert.equal(out.ok, false);
  assert.equal(out.checks.find((c) => c.name === "tree-clean").ok, false);
  assert.equal(out.checks.find((c) => c.name === "secrets-in-diff").ok, false);
});

test("plan.mjs gera comandos herdr-delegate por grupo quando há Herdr", () => {
  const r = spawnSync("node", ["--no-warnings", join(skills, "orchestrate/scripts/plan.mjs"), "--prompt", "migrar schema", "--task", "implementation", "--complexity", "complex", "--scope", "a/1,b/2", "--repo", "/r"], { encoding: "utf8", env: { ...process.env, HERDR_ENV: "1" } });
  const out = JSON.parse(r.stdout);
  assert.equal(out.mode, "orchestrate"); assert.equal(out.delegations.length, 2);
  assert.match(out.delegations[0].command, /herdr-delegate --repo \/r --branch feat\/a-1/);
});

test("skills novas passam na validação da especificação Agent Skills", () => {
  const r = spawnSync("node", ["--no-warnings", join(root, "agents/workspace/bin/skills-check"), "--source-only", "--json"], { encoding: "utf8" });
  const text = r.stdout + r.stderr;
  for (const n of ["completion-judge", "orchestrate", "review-pack", "doc-sync", "refactor-safe", "pr-flow", "devops-preflight"]) {
    assert.doesNotMatch(text, new RegExp(`${n}:`), `${n} com problema: ${text.slice(0, 400)}`);
  }
});

test("preflight acusa agente Herdr apontando para worktree removida", () => {
  const dir = mkdtempSync(join(tmpdir(), "pf-herdr-"));
  spawnSync("git", ["init", "-q", dir]);
  const fixture = JSON.stringify({ result: { agents: [{ pane_id: "w1:p1", cwd: join(dir, "removida") }, { pane_id: "w1:p2", cwd: dir }] } });
  const r = spawnSync("node", ["--no-warnings", join(skills, "devops-preflight/scripts/preflight.mjs"), "--repo", dir], { encoding: "utf8", env: { ...process.env, JEV_PREFLIGHT_HERDR_AGENTS: fixture } });
  assert.match(r.stdout, /herdr-agentes/);
  assert.match(r.stdout, /w1:p1/);
  assert.doesNotMatch(r.stdout, /w1:p2/);
});

test("preflight acusa dois agentes Herdr na mesma worktree", () => {
  const dir = mkdtempSync(join(tmpdir(), "pf-herdr2-"));
  spawnSync("git", ["init", "-q", dir]);
  const fixture = JSON.stringify({ result: { agents: [{ pane_id: "w1:p1", cwd: dir }, { pane_id: "w1:p3", cwd: dir }] } });
  const r = spawnSync("node", ["--no-warnings", join(skills, "devops-preflight/scripts/preflight.mjs"), "--repo", dir], { encoding: "utf8", env: { ...process.env, JEV_PREFLIGHT_HERDR_AGENTS: fixture } });
  assert.match(r.stdout, /herdr-worktree-exclusiva/);
  assert.match(r.stdout, /w1:p1\+w1:p3/);
});
