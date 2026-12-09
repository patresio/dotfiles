import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, symlinkSync, realpathSync, unlinkSync } from "node:fs";
import { spawnSync, execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const helper = join(root, "agents/lean/activation.py");
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "ws002-activate-")), repo = join(dir, "source"), home = join(dir, "home"), backup = join(dir, "backup");
  mkdirSync(repo); mkdirSync(home);
  const initial = JSON.parse(execFileSync("python3", [helper, "--repo", root, "--plan"], { env: { ...process.env, HOME: home }, encoding: "utf8" }));
  for (const e of initial.entries.filter((e) => ["link", "source-copy", "source-file-copy"].includes(e.mode))) {
    const p = join(repo, e.source.slice(root.replace(/\/$/, "").length + 1));
    if (e.source.includes("/skills/")) { mkdirSync(p, { recursive: true }); writeFileSync(join(p, "SKILL.md"), "source\n"); }
    else if (e.mode === "source-copy") { mkdirSync(p, { recursive: true }); writeFileSync(join(p, "fixture.txt"), "source\n"); }
    else { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, "source\n"); }
  }
  execFileSync("git", ["init", "-q", "-b", "main", repo]);
  execFileSync("git", ["-C", repo, "add", "."]);
  execFileSync("git", ["-C", repo, "-c", "core.hooksPath=/dev/null", "-c", "user.name=test", "-c", "user.email=test@example.invalid", "commit", "-qm", "fixture"]);
  const run = (...args) => spawnSync("python3", [helper, "--repo", repo, ...args], { env: { ...process.env, HOME: home }, encoding: "utf8" });
  return { dir, repo, home, backup, run };
}

test("plano não troca links nem cria configuração e ativação exige sessões encerradas", () => {
  const f = fixture();
  assert.equal(f.run("--plan").status, 0);
  assert.equal(existsSync(join(f.home, ".codex")), false);
  const blocked = f.run("--activate", "--backup-dir", f.backup);
  assert.notEqual(blocked.status, 0);
  assert.match(blocked.stderr, /sessions-closed/);
  assert.equal(existsSync(f.backup), false);
});

test("origem com WIP não vira origem ativa", () => {
  const f = fixture(); writeFileSync(join(f.repo, "new.txt"), "WIP");
  assert.notEqual(f.run("--activate", "--sessions-closed", "--backup-dir", f.backup).status, 0);
  assert.equal(existsSync(join(f.home, ".codex")), false);
});

test("ativação consolida diretórios reais com backup e preserva config/auth/sessões", () => {
  const f = fixture(); const skill = join(f.home, ".agents/skills/impeccable");
  mkdirSync(skill, { recursive: true }); writeFileSync(join(skill, "local.txt"), "preserve");
  mkdirSync(join(f.home, ".codex"), { recursive: true }); writeFileSync(join(f.home, ".codex/config.toml"), "model = 'existing'\n");
  mkdirSync(join(f.home, ".pi/agent"), { recursive: true }); writeFileSync(join(f.home, ".pi/agent/auth.json"), "{}\n");
  const active = f.run("--activate", "--sessions-closed", "--backup-dir", f.backup);
  assert.equal(active.status, 0, active.stderr);
  assert.equal(realpathSync(skill), join(f.repo, "agents/skills/impeccable"));
  assert.equal(readFileSync(join(f.home, ".codex/config.toml"), "utf8"), "model = 'existing'\n");
  assert.equal(readFileSync(join(f.home, ".pi/agent/auth.json"), "utf8"), "{}\n");
  const restored = f.run("--rollback", f.backup, "--sessions-closed");
  assert.equal(restored.status, 0, restored.stderr);
  assert.equal(readFileSync(join(skill, "local.txt"), "utf8"), "preserve");
  assert.equal(existsSync(join(f.home, ".codex/AGENTS.md")), false);
});

test("settings.json do Pi é cópia mutável e não permite que a inicialização escreva no checkout", () => {
  const f = fixture();
  const plan = JSON.parse(execFileSync("python3", [helper, "--repo", f.repo, "--plan"], { env: { ...process.env, HOME: f.home }, encoding: "utf8" }));
  const entry = plan.entries.find((e) => e.target.endsWith("/.pi/agent/settings.json"));
  assert.equal(entry.mode, "source-file-copy");
  const source = join(f.repo, entry.source.slice(f.repo.length + 1));
  const original = readFileSync(source, "utf8");
  assert.equal(f.run("--activate", "--sessions-closed", "--backup-dir", f.backup).status, 0);
  const installed = join(f.home, ".pi/agent/settings.json");
  writeFileSync(installed, '{"lastChangelogVersion":"1.8.0"}\n');
  assert.equal(readFileSync(source, "utf8"), original);
});

test("falha no meio da ativação restaura os destinos já alterados", () => {
  const f = fixture(); mkdirSync(join(f.home, ".pi"), { recursive: true });
  writeFileSync(join(f.home, ".pi/agent"), "não é diretório\n");
  assert.notEqual(f.run("--activate", "--sessions-closed", "--backup-dir", f.backup).status, 0);
  assert.equal(existsSync(join(f.home, ".codex/AGENTS.md")), false);
  assert.equal(readFileSync(join(f.home, ".pi/agent"), "utf8"), "não é diretório\n");
});

test("rollback recusa sobrescrever edição posterior", () => {
  const f = fixture(); assert.equal(f.run("--activate", "--sessions-closed", "--backup-dir", f.backup).status, 0);
  const path = join(f.home, ".codex/AGENTS.md"); unlinkSync(path); writeFileSync(path, "edição posterior\n");
  assert.notEqual(f.run("--rollback", f.backup, "--sessions-closed").status, 0);
  assert.equal(readFileSync(path, "utf8"), "edição posterior\n");
});

test("configuração privada RTK sai da worktree antiga sem ser versionada", () => {
  const f = fixture(), old = join(f.dir, "private"), source = join(f.home, ".pi/agent-lean/extensions/pi-rtk-optimizer"), dest = join(f.home, ".pi/agent/extensions/pi-rtk-optimizer");
  mkdirSync(old); writeFileSync(join(old, "config.json"), "{\"enabled\":true}\n");
  mkdirSync(dirname(source), { recursive: true }); symlinkSync(old, source);
  assert.equal(f.run("--activate", "--sessions-closed", "--backup-dir", f.backup).status, 0);
  assert.equal(realpathSync(dest), dest);
  assert.equal(readFileSync(join(dest, "config.json"), "utf8"), "{\"enabled\":true}\n");
});

test("todas as fontes gerenciadas do plano real existem no checkout", () => {
  const home = mkdtempSync(join(tmpdir(), "ws002-real-plan-"));
  const privateRtk = join(home, ".pi/agent-lean/extensions/pi-rtk-optimizer");
  mkdirSync(privateRtk, { recursive: true });
  writeFileSync(join(privateRtk, "config.json"), "fixture\n");
  const result = JSON.parse(execFileSync("python3", [helper, "--repo", root, "--plan"], { env: { ...process.env, HOME: home }, encoding: "utf8" }));
  for (const entry of result.entries.filter((e) => ["link", "source-copy"].includes(e.mode))) assert.ok(existsSync(entry.source), entry.source);
  assert.ok(result.entries.every((entry) => !entry.target.includes("agent-lean")));
  assert.ok(result.entries.every((entry) => !entry.target.includes("/.pi/agent/prompts/")), "preserva prompts que já vêm do diretório canônico compartilhado");
  const extensionCopy = result.entries.find((entry) => entry.target.endsWith("/.pi/agent/extensions") && entry.mode === "source-copy");
  assert.ok(extensionCopy);
  assert.ok(extensionCopy.exclude.includes("pi-rtk-optimizer"), "o overlay privado RTK não colide com a cópia compartilhada");
  assert.ok(result.entries.some((entry) => entry.target.endsWith("/.pi/agent/extensions/pi-rtk-optimizer") && entry.mode === "private-copy"));
});


test("rollback recupera destino movido se o processo cair antes de instalar o link", () => {
  const f = fixture();
  const target = join(f.home, ".codex/AGENTS.md"), prior = join(f.backup, "before/0");
  mkdirSync(dirname(target), { recursive: true }); mkdirSync(dirname(prior), { recursive: true });
  writeFileSync(prior, "configuração anterior\n");
  const manifest = { snapshot: { home: f.home }, applied: [{ target, slot: 0, before: "absent", after: "link:/missing/replacement", phase: "prepared" }] };
  mkdirSync(f.backup, { recursive: true }); writeFileSync(join(f.backup, "manifest.json"), JSON.stringify(manifest));
  const restored = f.run("--rollback", f.backup, "--sessions-closed");
  assert.equal(restored.status, 0, restored.stderr);
  assert.equal(readFileSync(target, "utf8"), "configuração anterior\n");
});
