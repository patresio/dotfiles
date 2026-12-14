import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, symlinkSync, realpathSync, unlinkSync, lstatSync, readlinkSync } from "node:fs";
import { spawnSync, execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const helper = join(root, "agents/workspace/activation.py");
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "ws002-activate-")), repo = join(dir, "source"), home = join(dir, "home"), backup = join(dir, "backup");
  mkdirSync(repo); mkdirSync(home);
  const initial = JSON.parse(execFileSync("python3", [helper, "--repo", root, "--plan"], { env: { ...process.env, HOME: home }, encoding: "utf8" }));
  for (const e of initial.entries.filter((e) => ["link", "source-copy", "source-file-copy"].includes(e.mode))) {
    const p = join(repo, e.source.slice(root.replace(/\/$/, "").length + 1));
    if (e.source.includes("/skills/")) { mkdirSync(p, { recursive: true }); writeFileSync(join(p, "SKILL.md"), "source\n"); }
    else if (e.mode === "source-copy") {
      mkdirSync(p, { recursive: true }); writeFileSync(join(p, "fixture.txt"), "source\n");
      for (const source of Object.values(e.links ?? {})) {
        const linked = join(repo, source.slice(root.replace(/\/$/, "").length + 1));
        mkdirSync(dirname(linked), { recursive: true }); writeFileSync(linked, "source\n");
      }
    }
    else { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, "source\n"); }
  }
  const piNpm = join(repo, "agents/workspace/pi/npm"), packageName = "pi-fixture-package";
  const lock = { name: "pi-extensions", lockfileVersion: 3, packages: {
    "": { dependencies: { [packageName]: "1.0.0" } },
    [`node_modules/${packageName}`]: { version: "1.0.0" }
  } };
  writeFileSync(join(piNpm, "package.json"), JSON.stringify({ name: "pi-extensions", dependencies: { [packageName]: "1.0.0" } }));
  writeFileSync(join(piNpm, "package-lock.json"), JSON.stringify(lock));
  mkdirSync(join(piNpm, "node_modules", packageName), { recursive: true });
  writeFileSync(join(piNpm, "node_modules", packageName, "package.json"), JSON.stringify({ name: packageName, version: "1.0.0" }));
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

test("diagnóstico é somente leitura e não aciona comandos de gate", () => {
  const f = fixture();
  const before = execFileSync("find", [f.home, "-mindepth", "1", "-printf", "%P\\n"], { encoding: "utf8" });
  const result = f.run("--doctor");
  assert.ok([0, 1].includes(result.status));
  const report = JSON.parse(result.stdout);
  assert.equal(report.readOnly, true);
  assert.equal(report.home, f.home);
  assert.ok(report.checks.some((check) => check.check === "pi:config"));
  assert.ok(report.checks.some((check) => check.check === "symlinks"));
  const after = execFileSync("find", [f.home, "-mindepth", "1", "-printf", "%P\\n"], { encoding: "utf8" });
  assert.equal(after, before);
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
  assert.equal(realpathSync(join(f.home, ".pi/agent/packages/nolo-default-yolo.ts")), join(f.repo, "agents/pi/packages/nolo-default-yolo.ts"));
  assert.equal(readFileSync(join(f.home, ".pi/agent/npm/node_modules/pi-fixture-package/package.json"), "utf8"), JSON.stringify({ name: "pi-fixture-package", version: "1.0.0" }));
  const restored = f.run("--rollback", f.backup, "--sessions-closed");
  assert.equal(restored.status, 0, restored.stderr);
  assert.equal(readFileSync(join(skill, "local.txt"), "utf8"), "preserve");
  assert.equal(existsSync(join(f.home, ".codex/AGENTS.md")), false);
});

test("diretório packages simbólico para a origem é reconhecido como destino equivalente e nunca sobrescrito", () => {
  const f = fixture();
  const sourceDir = join(f.repo, "agents/pi/packages");
  const sourceFile = join(sourceDir, "nolo-default-yolo.ts");
  const targetDir = join(f.home, ".pi/agent/packages");
  mkdirSync(dirname(targetDir), { recursive: true });
  symlinkSync(sourceDir, targetDir, "dir");
  const original = readFileSync(sourceFile, "utf8");
  const active = f.run("--activate", "--sessions-closed", "--backup-dir", f.backup);
  assert.equal(active.status, 0, active.stderr);
  assert.equal(lstatSync(sourceFile).isFile(), true);
  assert.equal(readFileSync(sourceFile, "utf8"), original);
  assert.equal(readlinkSync(targetDir), sourceDir);
  assert.equal(readFileSync(join(targetDir, "nolo-default-yolo.ts"), "utf8"), original);
  assert.equal(execFileSync("git", ["-C", f.repo, "status", "--porcelain"], { encoding: "utf8" }), "");
  assert.equal(f.run("--rollback", f.backup, "--sessions-closed").status, 0);
  assert.equal(readFileSync(sourceFile, "utf8"), original);
});

test("packages simbólico para OUTRA worktree do mesmo repositório é recusado e a fonte alheia fica intacta", () => {
  const f = fixture();
  const other = join(dirname(f.repo), "other-worktree");
  execFileSync("git", ["-C", f.repo, "worktree", "add", "-q", other, "-b", "other-wt"]);
  const otherFile = join(other, "agents/pi/packages/nolo-default-yolo.ts");
  const original = readFileSync(otherFile, "utf8");
  const targetDir = join(f.home, ".pi/agent/packages");
  mkdirSync(dirname(targetDir), { recursive: true });
  symlinkSync(join(other, "agents/pi/packages"), targetDir, "dir");
  const active = f.run("--activate", "--sessions-closed", "--backup-dir", f.backup);
  assert.notEqual(active.status, 0);
  assert.match(active.stderr, /outra worktree do mesmo repositório/);
  assert.equal(lstatSync(otherFile).isFile(), true, "o arquivo versionado da outra worktree continua regular");
  assert.equal(readFileSync(otherFile, "utf8"), original);
  assert.equal(execFileSync("git", ["-C", other, "status", "--porcelain"], { encoding: "utf8" }), "");
});

test("link de destino já equivalente à fonte é preservado como no-op", () => {
  const f = fixture();
  const source = join(f.repo, "agents/skills/impeccable");
  const target = join(f.home, ".agents/skills/impeccable");
  mkdirSync(source, { recursive: true }); writeFileSync(join(source, "SKILL.md"), "source\n");
  mkdirSync(dirname(target), { recursive: true }); symlinkSync(source, target, "dir");
  const active = f.run("--activate", "--sessions-closed", "--backup-dir", f.backup);
  assert.equal(active.status, 0, active.stderr);
  assert.equal(readlinkSync(target), source);
  assert.equal(readFileSync(join(source, "SKILL.md"), "utf8"), "source\n");
  assert.equal(execFileSync("git", ["-C", f.repo, "status", "--porcelain"], { encoding: "utf8" }), "");
});

test("caminho de destino que atravessa o checkout é recusado antes de qualquer alteração", () => {
  const f = fixture();
  const source = join(f.repo, "agents");
  mkdirSync(dirname(join(f.home, ".codex")), { recursive: true });
  symlinkSync(source, join(f.home, ".codex"), "dir");
  const before = readFileSync(join(source, "workspace/AGENTS.md"), "utf8");
  const active = f.run("--activate", "--sessions-closed", "--backup-dir", f.backup);
  assert.notEqual(active.status, 0);
  assert.match(active.stderr, /checkout de origem|sobreposição/);
  assert.equal(existsSync(join(f.home, ".agents/skills/impeccable")), false);
  assert.equal(readFileSync(join(source, "workspace/AGENTS.md"), "utf8"), before);
  assert.equal(existsSync(f.backup), false);
  assert.equal(execFileSync("git", ["-C", f.repo, "status", "--porcelain"], { encoding: "utf8" }), "");
});

test("ativação repetida preserva os links instalados e a árvore fonte", () => {
  const f = fixture(), source = join(f.repo, "agents/workspace/AGENTS.md"), target = join(f.home, ".pi/agent/AGENTS.md");
  const first = f.run("--activate", "--sessions-closed", "--backup-dir", f.backup);
  assert.equal(first.status, 0, first.stderr);
  const originalLink = readlinkSync(target);
  const second = f.run("--activate", "--sessions-closed", "--backup-dir", join(f.dir, "backup-second"));
  assert.equal(second.status, 0, second.stderr);
  assert.equal(readlinkSync(target), originalLink);
  assert.equal(readFileSync(source, "utf8"), "source\n");
  assert.equal(execFileSync("git", ["-C", f.repo, "status", "--porcelain"], { encoding: "utf8" }), "");
  assert.equal(f.run("--rollback", join(f.dir, "backup-second"), "--sessions-closed").status, 0);
  assert.equal(f.run("--rollback", f.backup, "--sessions-closed").status, 0);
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

test("overlay interno de workspace.ts é instalado atomicamente sobre diretório preexistente", () => {
  const f = fixture();
  const extensions = join(f.home, ".pi/agent/extensions");
  const privateRtk = join(f.home, ".pi/agent/extensions/pi-rtk-optimizer");
  const rtkSource = join(f.dir, "rtk-source");
  mkdirSync(extensions, { recursive: true });
  mkdirSync(rtkSource); writeFileSync(join(rtkSource, "config.json"), "private overlay\n");
  mkdirSync(dirname(privateRtk), { recursive: true }); symlinkSync(rtkSource, privateRtk);
  writeFileSync(join(extensions, "workspace.ts"), "old runtime\n");
  writeFileSync(join(extensions, "old-plugin.ts"), "preserve in rollback\n");
  assert.equal(f.run("--activate", "--sessions-closed", "--backup-dir", f.backup).status, 0);
  const installed = join(extensions, "workspace.ts");
  assert.equal(realpathSync(installed), join(f.repo, "agents/workspace/pi/extensions/workspace.ts"));
  assert.equal(existsSync(join(extensions, "continuity.ts")), false, "helper stays resolvable from workspace source without being discovered as an extension");
  assert.equal(readFileSync(join(extensions, "fixture.txt"), "utf8"), "source\n");
  assert.equal(readFileSync(join(extensions, "pi-rtk-optimizer/config.json"), "utf8"), "private overlay\n");
});

test("falha no meio da ativação restaura os destinos já alterados", () => {
  const f = fixture(); mkdirSync(join(f.home, ".pi"), { recursive: true });
  writeFileSync(join(f.home, ".pi/agent"), "não é diretório\n");
  assert.notEqual(f.run("--activate", "--sessions-closed", "--backup-dir", f.backup).status, 0);
  assert.equal(existsSync(join(f.home, ".codex/AGENTS.md")), false);
  assert.equal(readFileSync(join(f.home, ".pi/agent"), "utf8"), "não é diretório\n");
});

test("falha parcial real restaura destinos já substituídos pelo manifesto", () => {
  const f = fixture();
  const script = join(f.dir, "fail-after-first-replacement.py");
  writeFileSync(script, `import importlib.util, pathlib, sys
helper, repo, home, backup = sys.argv[1:]
spec = importlib.util.spec_from_file_location("activation", helper)
module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
snapshot = module.plan(pathlib.Path(repo), pathlib.Path(home))
replace = module.os.replace; replacements = 0
def fail_second_activation(source, target):
    global replacements
    if ".activate-" in str(source):
        replacements += 1
        if replacements == 2: raise OSError("fixture interrupted second replacement")
    return replace(source, target)
module.os.replace = fail_second_activation
try:
    module.activate(snapshot, pathlib.Path(backup))
except OSError as error:
    if "fixture interrupted" not in str(error): raise
    print("partial-rollback-complete")
else:
    raise SystemExit("expected injected partial failure")
`);
  const result = spawnSync("python3", [script, helper, f.repo, f.home, f.backup], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /partial-rollback-complete/);
  assert.equal(existsSync(join(f.home, ".agents/skills/impeccable")), false);
  assert.equal(existsSync(join(f.home, ".codex/AGENTS.md")), false);
  assert.equal(execFileSync("git", ["-C", f.repo, "status", "--porcelain"], { encoding: "utf8" }), "");
  assert.ok(existsSync(join(f.backup, "manifest.json")));
});

test("rollback recusa sobrescrever edição posterior", () => {
  const f = fixture(); assert.equal(f.run("--activate", "--sessions-closed", "--backup-dir", f.backup).status, 0);
  const path = join(f.home, ".codex/AGENTS.md"); unlinkSync(path); writeFileSync(path, "edição posterior\n");
  assert.notEqual(f.run("--rollback", f.backup, "--sessions-closed").status, 0);
  assert.equal(readFileSync(path, "utf8"), "edição posterior\n");
});

test("configuração privada RTK sai da worktree antiga sem ser versionada", () => {
  const f = fixture(), old = join(f.dir, "private"), dest = join(f.home, ".pi/agent/extensions/pi-rtk-optimizer");
  mkdirSync(old); writeFileSync(join(old, "config.json"), "{\"enabled\":true}\n");
  mkdirSync(dirname(dest), { recursive: true }); symlinkSync(old, dest);
  assert.equal(f.run("--activate", "--sessions-closed", "--backup-dir", f.backup).status, 0);
  assert.equal(realpathSync(dest), dest);
  assert.equal(readFileSync(join(dest, "config.json"), "utf8"), "{\"enabled\":true}\n");
});

test("todas as fontes gerenciadas do plano real existem no checkout", () => {
  const home = mkdtempSync(join(tmpdir(), "ws002-real-plan-"));
  const privateRtk = join(home, ".pi/agent/extensions/pi-rtk-optimizer");
  mkdirSync(privateRtk, { recursive: true });
  writeFileSync(join(privateRtk, "config.json"), "fixture\n");
  const result = JSON.parse(execFileSync("python3", [helper, "--repo", root, "--plan"], { env: { ...process.env, HOME: home }, encoding: "utf8" }));
  for (const entry of result.entries.filter((e) => ["link", "source-copy"].includes(e.mode))) assert.ok(existsSync(entry.source), entry.source);
  for (const entry of result.entries) for (const source of Object.values(entry.links ?? {})) assert.ok(existsSync(source), source);
  for (const entry of result.entries) for (const source of Object.values(entry.copies ?? {})) assert.ok(existsSync(source), source);
  assert.equal(result.entries.some((entry) => entry.target.endsWith("/.pi/agent/extensions/workspace.ts")), false, "overlay atômico não cria destino filho concorrente");
  assert.ok(result.entries.every((entry) => !entry.target.includes("agent-lean")));
  assert.ok(result.entries.every((entry) => !entry.target.includes("/.pi/agent/prompts/")), "preserva prompts que já vêm do diretório canônico compartilhado");
  const extensionCopy = result.entries.find((entry) => entry.target.endsWith("/.pi/agent/extensions") && entry.mode === "source-copy");
  assert.ok(extensionCopy);
  assert.ok(extensionCopy.exclude.includes("pi-rtk-optimizer"), "o overlay privado RTK não colide com a cópia compartilhada");
  assert.ok(extensionCopy.exclude.includes("continuity.ts"), "helper importado não é carregado como extensão independente");
  assert.ok(extensionCopy.copies["pi-rtk-optimizer"], "o overlay RTK é instalado na mesma substituição atômica");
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

test("o plano instala os oito agentes do Pi e os adaptadores nativos do Claude Code e do Codex, sem prompts e sem passo manual", () => {
  const home = mkdtempSync(join(tmpdir(), "ws003-agents-"));
  const plan = JSON.parse(execFileSync("python3", [helper, "--repo", root, "--plan"], { env: { ...process.env, HOME: home }, encoding: "utf8" }));
  const targets = new Set(plan.entries.map((e) => e.target));
  for (const f of readdirSync(join(root, "agents/pi/agents")).filter((n) => n.endsWith(".md"))) assert.ok(targets.has(join(home, ".pi/agent/agents", f)), `agente ${f}`);
  const names = readdirSync(join(root, "agents/pi/agents")).filter((n) => n.endsWith(".md")).map((n) => n.slice(0, -3)).sort();
  assert.deepEqual(names, ["architect", "devops", "frontend", "orchestrator", "qa", "reviewer", "spec-writer", "worker"]);
  for (const n of names) assert.ok(targets.has(join(home, ".agents/agents", `${n}.md`)), `definição canônica compartilhada: ${n}`);
  for (const n of names.filter((x) => x !== "orchestrator")) {
    assert.ok(targets.has(join(home, ".claude/agents", `${n}.md`)), `subagente do Claude Code: ${n}`);
    assert.ok(targets.has(join(home, ".codex/agents", `${n}.toml`)), `papel do Codex: ${n}`);
  }
  assert.ok(!targets.has(join(home, ".claude/agents/orchestrator.md")), "o cliente é o orquestrador");
  assert.ok(![...targets].some((t) => t.includes("/.pi/agent/prompts")), "prompts removidos");
});

test("links lean-* de uma instalação anterior à renomeação são aposentados com backup e restaurados no rollback", () => {
  const f = fixture();
  mkdirSync(join(f.home, ".local/bin"), { recursive: true });
  const legacy = join(f.home, ".local/bin/lean-install"), keep = join(f.home, ".local/bin/lean-backup");
  symlinkSync("/antigo/dotfiles/agents/lean/bin/lean-install", legacy);
  symlinkSync("/outro/lugar/lean-backup", keep); // não aponta para agents/lean/bin: não é nosso, fica
  const done = f.run("--activate", "--sessions-closed", "--backup-dir", f.backup);
  assert.equal(done.status, 0, done.stderr);
  assert.equal(existsSync(legacy) || lstatSync(legacy, { throwIfNoEntry: false }) !== undefined, false, "link legado aposentado");
  assert.equal(readlinkSync(keep), "/outro/lugar/lean-backup", "link que não é nosso permanece");
  const back = f.run("--rollback", f.backup, "--sessions-closed");
  assert.equal(back.status, 0, back.stderr);
  assert.equal(readlinkSync(legacy), "/antigo/dotfiles/agents/lean/bin/lean-install", "rollback restaura o link legado");
});

test("rollback preserva edição posterior que o fingerprint antigo não via (diretório vazio, link quebrado, symlink de diretório)", () => {
  for (const mutate of [
    (dir) => mkdirSync(join(dir, "pasta-vazia")),
    (dir) => symlinkSync("/nao/existe", join(dir, "quebrado")),
    (dir) => symlinkSync(tmpdir(), join(dir, "para-diretorio")),
  ]) {
    const f = fixture();
    assert.equal(f.run("--activate", "--sessions-closed", "--backup-dir", f.backup).status, 0);
    mutate(join(f.home, ".pi/agent/extensions"));
    const back = f.run("--rollback", f.backup, "--sessions-closed");
    assert.notEqual(back.status, 0, "a edição posterior não pode ser descartada em silêncio");
    assert.match(back.stderr, /edição posterior preservada/);
  }
});

test("manifest anterior (sem fingerprintVersion) continua revertendo com o algoritmo legado", () => {
  const f = fixture();
  assert.equal(f.run("--activate", "--sessions-closed", "--backup-dir", f.backup).status, 0);
  const file = join(f.backup, "manifest.json");
  const manifest = JSON.parse(readFileSync(file, "utf8"));
  assert.equal(manifest.fingerprintVersion, 2);
  delete manifest.fingerprintVersion;
  writeFileSync(file, JSON.stringify(manifest));
  // Reescreve os fingerprints como o algoritmo legado (v1) os teria gravado.
  execFileSync("python3", ["-c", `import importlib.util,json,sys;from pathlib import Path
spec=importlib.util.spec_from_file_location('act',sys.argv[1]);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
d=json.load(open(sys.argv[2]))
for e in d['applied']: e['after']=m._fingerprint_v1(Path(e['target']))
json.dump(d,open(sys.argv[2],'w'))`, helper, file]);
  const back = f.run("--rollback", f.backup, "--sessions-closed");
  assert.equal(back.status, 0, back.stderr);
});

test("a cópia de extensões instalada contém o destructive-guard como arquivo real (yolo padrão não o dispensa)", () => {
  const out = execFileSync("python3", ["-c", `import shutil,sys,tempfile,os
src=sys.argv[1];dst=os.path.join(tempfile.mkdtemp(),'extensions')
shutil.copytree(src,dst,symlinks=False,ignore=shutil.ignore_patterns('workspace.ts','continuity.ts','pi-rtk-optimizer','herdr-agent-state.ts'))
p=os.path.join(dst,'destructive-guard.ts');print(os.path.isfile(p) and not os.path.islink(p), os.path.getsize(p)>1000)`, join(root, "agents/workspace/pi/extensions")], { encoding: "utf8" });
  assert.equal(out.trim(), "True True");
});

test("o patch versionado do pi-9router-ext aplica e reverte de forma exata sobre a versão fixada", () => {
  const patch = join(root, "agents/workspace/pi/patches/pi-9router-ext+0.2.4.patch");
  const lock = JSON.parse(readFileSync(join(root, "agents/workspace/pi/npm/package-lock.json"), "utf8"));
  assert.equal(lock.packages["node_modules/pi-9router-ext"].version, "0.2.4", "o patch é da versão fixada no lock");
  const installed = join(root, "agents/workspace/pi/npm/node_modules/pi-9router-ext/src/index.ts");
  if (!existsSync(installed)) return; // sem dependências instaladas neste checkout
  const dir = mkdtempSync(join(tmpdir(), "p9-")); mkdirSync(join(dir, "src"));
  writeFileSync(join(dir, "src/index.ts"), readFileSync(installed));
  const marked = readFileSync(installed, "utf8").includes("WORKSPACE_PATCH");
  const sh = (args) => spawnSync("patch", ["-p1", "-d", dir, "-s", ...args], { input: readFileSync(patch), encoding: "utf8" });
  // Já aplicado: a reversão simulada precisa funcionar, e o instalado precisa trazer a mesma revisão do patch (mesmo número de marcadores).
  if (marked) {
    const markers = (t) => (t.match(/WORKSPACE_PATCH/g) ?? []).length;
    assert.equal(markers(readFileSync(installed, "utf8")), markers(readFileSync(patch, "utf8")), "instalado em revisão diferente do patch: rode workspace-install --deps");
    assert.equal(sh(["-R", "--dry-run"]).status, 0, "já aplicado: a reversão simulada precisa funcionar");
  }
  else { assert.equal(sh(["--forward"]).status, 0); assert.match(readFileSync(join(dir, "src/index.ts"), "utf8"), /PI_9ROUTER_STARTUP_TIMEOUT_MS/); }
});

test("ativação aposenta os links órfãos dos overlays do herdsman e preserva arquivos do usuário", () => {
  const f = fixture();
  const agents = join(f.home, ".pi/agent/agents"); mkdirSync(agents, { recursive: true });
  symlinkSync(join(f.repo, "agents/pi/agents/scout.md"), join(agents, "scout.md")); // link órfão (fonte não existe)
  writeFileSync(join(agents, "ship.md"), "meu agente"); // arquivo do usuário, não é link
  const plan = JSON.parse(f.run("--plan").stdout);
  const retired = plan.entries.filter((e) => e.mode === "retire").map((e) => e.target);
  assert.ok(retired.some((t) => t.endsWith("agents/scout.md")), "link órfão aposentado");
  assert.ok(!retired.some((t) => t.endsWith("agents/ship.md")), "arquivo do usuário preservado");
});

test("doctor distingue pré-requisito externo/opcional ausente (WARN) de defeito de instalação (FAIL)", () => {
  const f = fixture();
  const r = f.run("--doctor");
  const out = JSON.parse(r.stdout);
  const byName = Object.fromEntries(out.checks.map((c) => [c.check, c]));
  assert.equal(byName["herdr:config"].category, "optional");
  assert.equal(byName["9router:profiles"]?.category ?? "external-prereq", "external-prereq");
  for (const c of out.checks) if (c.status === "WARN") assert.notEqual(c.category, "install");
  assert.ok("warnings" in out.summary);
});

test("agentes e skills removidos da fonte são aposentados mesmo com o alvo antigo ainda presente; links do usuário ficam", () => {
  const f = fixture();
  const agents = join(f.home, ".pi/agent/agents"), skills = join(f.home, ".claude/skills");
  mkdirSync(agents, { recursive: true }); mkdirSync(skills, { recursive: true });
  const old = join(f.dir, "old-checkout/agents/pi/agents"); mkdirSync(old, { recursive: true });
  writeFileSync(join(old, "analyst.md"), "agente removido\n");
  symlinkSync(join(old, "analyst.md"), join(agents, "analyst.md"));
  const oldSkills = join(f.dir, "old-checkout/agents/skills/spec-mode"); mkdirSync(oldSkills, { recursive: true });
  symlinkSync(oldSkills, join(skills, "spec-mode"));
  symlinkSync("/outro/lugar/minha-skill", join(skills, "minha-skill"));
  const done = f.run("--activate", "--sessions-closed", "--backup-dir", f.backup);
  assert.equal(done.status, 0, done.stderr);
  assert.equal(lstatSync(join(agents, "analyst.md"), { throwIfNoEntry: false }), undefined, "agente removido da fonte é aposentado");
  assert.equal(lstatSync(join(skills, "spec-mode"), { throwIfNoEntry: false }), undefined, "skill removida da fonte é aposentada");
  assert.equal(readlinkSync(join(skills, "minha-skill")), "/outro/lugar/minha-skill", "link que não é canônico permanece");
  const back = f.run("--rollback", f.backup, "--sessions-closed");
  assert.equal(back.status, 0, back.stderr);
  assert.ok(lstatSync(join(agents, "analyst.md")).isSymbolicLink(), "rollback restaura");
});

test("reativação preserva overlays privados que já são arquivos reais no destino", () => {
  const f = fixture(), ext = join(f.home, ".pi/agent/extensions"), rtk = join(ext, "pi-rtk-optimizer");
  mkdirSync(rtk, { recursive: true });
  writeFileSync(join(rtk, "config.json"), "privado\n"); writeFileSync(join(ext, "herdr-agent-state.ts"), "herdr\n");
  const first = f.run("--activate", "--sessions-closed", "--backup-dir", f.backup);
  assert.equal(first.status, 0, first.stderr);
  writeFileSync(join(ext, "workspace-old.txt"), "força nova substituição\n");
  const again = f.run("--activate", "--sessions-closed", "--backup-dir", `${f.backup}-2`);
  assert.equal(again.status, 0, again.stderr);
  assert.equal(readFileSync(join(rtk, "config.json"), "utf8"), "privado\n");
  assert.equal(readFileSync(join(ext, "herdr-agent-state.ts"), "utf8"), "herdr\n");
  assert.equal(f.run("--rollback", `${f.backup}-2`, "--sessions-closed").status, 0);
  assert.equal(readFileSync(join(rtk, "config.json"), "utf8"), "privado\n");
});
