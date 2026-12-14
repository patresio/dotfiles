// Consistência do time de agentes Pi: modelos do perfil enxuto, extensão do 9router, ferramentas por papel e instalação.
// Run: node --test agents/workspace/tests/pi-agents.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const dir = join(root, "agents/pi/agents");
const settings = JSON.parse(readFileSync(join(root, "agents/workspace/pi/settings.json"), "utf8"));
const allowedModels = new Set(settings.enabledModels);

function parse(file) {
  const text = readFileSync(join(dir, file), "utf8");
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
  assert.ok(m, `${file}: frontmatter ausente`);
  const meta = {};
  let list = null;
  for (const line of m[1].split("\n")) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const item = /^\s+-\s+(.*)$/.exec(line);
    if (item && list) { meta[list].push(item[1].trim()); continue; }
    const kv = /^([A-Za-z_-]+):\s*(.*)$/.exec(line);
    if (!kv) continue;
    list = kv[2] === "" ? kv[1] : null;
    meta[kv[1]] = kv[2] === "" ? [] : kv[2];
  }
  return { meta, body: m[2] };
}

const files = readdirSync(dir).filter((f) => f.endsWith(".md")).sort();

test("todo agente usa um modelo habilitado; o filho assíncrono herda as extensões ambientes (inclui o 9router) ou lista a extensão por caminho", () => {
  assert.ok(allowedModels.size >= 4);
  for (const f of files) {
    const { meta } = parse(f);
    assert.equal(meta.name, f.replace(/\.md$/, ""), `${f}: name deve casar com o arquivo`);
    assert.ok(allowedModels.has(meta.model), `${f}: modelo ${meta.model} fora de enabledModels (${[...allowedModels].join(", ")})`);
    // Sem `extensions` o filho assíncrono carrega as extensões ambientes e resolve 9router/*; com a linha, ela precisa nomear a extensão.
    if (meta.extensions !== undefined) assert.match(String(meta.extensions), /pi-9router-ext/, `${f}: extensions explícito precisa incluir o 9router`);
  }
});

test("papéis somente leitura (orquestrador e revisor) não recebem ferramentas de escrita", () => {
  for (const f of ["orchestrator.md", "reviewer.md"]) {
    const { meta } = parse(f);
    assert.ok(Array.isArray(meta.tools) && meta.tools.length, `${f}: tools explícitas`);
    for (const forbidden of ["write", "edit"]) assert.ok(!meta.tools.includes(forbidden), `${f}: não pode ter ${forbidden}`);
  }
  assert.ok(parse("orchestrator.md").meta.tools.includes("subagent"), "o orquestrador delega por subagent");
  assert.ok(parse("worker.md").meta.tools.includes("contact_supervisor"), "worker sem UI precisa pedir decisão ao supervisor");
});

test("papéis com description têm contrato de saída e o orquestrador respeita os gates do JEV", () => {
  for (const f of ["orchestrator.md", "spec-writer.md", "architect.md", "worker.md", "frontend.md", "qa.md", "reviewer.md", "devops.md"]) {
    const { meta, body } = parse(f);
    assert.ok(meta.description, `${f}: description é o que torna o agente descobrível`);
    if (f !== "orchestrator.md" && f !== "reviewer.md") assert.match(body, /DONE|FAILED|BLOCKED/, `${f}: status de conclusão`);
  }
  const orchestrator = parse("orchestrator.md").body;
  for (const needle of ["team-delegate", "/backup/workingtrees", "review", "Second Brain"]) {
    assert.ok(orchestrator.includes(needle), `orquestrador deve citar ${needle}`);
  }
});

test("todo agente versionado é instalado pelo manifesto de links", () => {
  const links = readFileSync(join(root, "manifests/links.conf"), "utf8");
  for (const f of files) assert.ok(links.includes(`agents/pi/agents/${f}:$HOME/.pi/agent/agents/${f}`), `${f}: ausente em manifests/links.conf`);
});

test("frontmatter dos agentes: extensions nunca usa sintaxe de lista YAML (o pi-subagents lê como texto e o filho assíncrono perde o provider 9router)", () => {
  const dir = new URL("../../pi/agents/", import.meta.url).pathname;
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".md"))) {
    const text = readFileSync(join(dir, file), "utf8");
    const line = text.match(/^extensions:\s*(.*)$/m)?.[1];
    if (line !== undefined) assert.doesNotMatch(line, /^\[/, `${file}: extensions com colchetes vira o caminho literal "${line}"`);
  }
});

test("o time tem exatamente oito agentes e cada skill declarada existe no catálogo canônico", () => {
  assert.deepEqual(files, ["architect.md", "devops.md", "frontend.md", "orchestrator.md", "qa.md", "reviewer.md", "spec-writer.md", "worker.md"]);
  const skillsDir = join(root, "agents/skills");
  const catalog = new Set(readdirSync(skillsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name));
  for (const f of files) {
    const { meta } = parse(f);
    assert.ok(meta.skills, `${f}: declara skills principais`);
    for (const name of String(meta.skills).split(",").map((x) => x.trim()).filter(Boolean)) assert.ok(catalog.has(name), `${f}: skill ${name} inexistente`);
  }
  for (const f of files) assert.doesNotMatch(readFileSync(join(dir, f), "utf8"), /\bvalidator\b|neon-|\bjudge\b/, `${f}: referência a agente ou skill removido`);
});

test("o time tem os oito papéis; toda skill declarada existe na fonte canônica e cada agente carrega suas competências centrais", () => {
  const names = files.map((f) => f.replace(/\.md$/, ""));
  for (const n of ["orchestrator", "spec-writer", "architect", "worker", "frontend", "qa", "reviewer", "devops"]) assert.ok(names.includes(n), `papel ausente: ${n}`);
  const skillDirs = new Set(readdirSync(join(root, "agents/skills"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name));
  const core = { "spec-writer": ["requirements-engineering", "docs"], architect: ["software-architecture"], worker: ["backend-engineering", "database-engineering", "security-engineering", "tdd"], frontend: ["frontend-engineering", "unslop", "impeccable", "playwright-cli"], qa: ["qa-engineering", "playwright-cli"], reviewer: ["review", "delegate"], devops: ["delivery"], orchestrator: ["orchestrate", "docs"] };
  for (const f of files) {
    const { meta } = parse(f);
    const declared = String(meta.skills ?? "").split(",").map((x) => x.trim()).filter(Boolean);
    for (const s of declared) assert.ok(skillDirs.has(s), `${f}: skill ${s} não existe em agents/skills`);
    for (const s of core[meta.name] ?? []) assert.ok(declared.includes(s), `${meta.name}: skill central ${s} ausente do frontmatter`);
  }
  assert.ok(!parse("qa.md").meta.tools.includes("subagent") && !parse("frontend.md").meta.tools.includes("subagent"), "só o orquestrador delega");
});

test("adaptadores de Claude Code e Codex estão em dia com a definição canônica e usam o formato nativo", async () => {
  const r = (await import("node:child_process")).spawnSync("node", [join(root, "agents/workspace/bin/agents-sync"), "--check"], { encoding: "utf8" });
  assert.equal(r.status, 0, `adaptadores desatualizados (rode agents-sync): ${r.stderr}`);
  const claude = readFileSync(join(root, "agents/workspace/claude/agents/frontend.md"), "utf8");
  assert.match(claude, /^---\nname: frontend\ndescription: ".+"\ntools: .*Skill\nskills:\n  - frontend-engineering\n/);
  assert.ok(!/^model:/m.test(claude), "o adaptador não fixa modelo: preserva a configuração pessoal");
  const codex = readFileSync(join(root, "agents/workspace/codex/agents/worker.toml"), "utf8");
  assert.match(codex, /^name = "worker"\ndescription = ".+"\ndeveloper_instructions = ".*backend-engineering/m);
  assert.ok(!/^model\s*=/m.test(codex));
  assert.ok(!existsSync(join(root, "agents/workspace/claude/agents/orchestrator.md")), "o próprio cliente orquestra");
});

test("MCPs globais: manifesto com versões fixas, sem credenciais; mcp-sync instalado pela ativação; sem .mcp.json duplicado", async () => {
  const m = JSON.parse(readFileSync(join(root, "agents/workspace/mcp/servers.json"), "utf8"));
  assert.deepEqual(Object.keys(m.servers).sort(), ["context7", "shadcn"]);
  for (const [n, s] of Object.entries(m.servers)) {
    assert.ok(s.args.some((a) => /@\d+\.\d+\.\d+$/.test(a)), `${n}: versão fixa`);
    assert.ok(!("env" in s) && !("headers" in s), `${n}: sem credenciais no manifesto`);
  }
  assert.match(readFileSync(join(root, "agents/workspace/activation.py"), "utf8"), /"mcp-sync"/);
  assert.ok(!existsSync(join(root, ".mcp.json")), "context7 é global; sem registro duplicado no repositório");
  const help = (await import("node:child_process")).spawnSync("node", ["--check", join(root, "agents/workspace/bin/mcp-sync")]);
  assert.equal(help.status, 0);
});

test("frontend e revisor: impeccable/unslop/playwright associados, proporção explícita, identidade do projeto preservada", () => {
  const fe = readFileSync(join(root, "agents/pi/agents/frontend.md"), "utf8");
  const rv = readFileSync(join(root, "agents/pi/agents/reviewer.md"), "utf8");
  for (const k of ["impeccable", "unslop", "playwright-cli", "frontend-engineering"]) assert.match(fe.match(/^skills:.*$/m)[0], new RegExp(k));
  assert.match(fe, /Proportion/); assert.match(fe, /DESIGN\.md/); assert.match(fe, /emil-design-eng/);
  assert.match(rv, /UI diffs/); assert.match(rv, /`unslop`/); assert.match(rv, /project's own `DESIGN\.md`/);
  for (const sk of ["impeccable", "unslop", "emil-design-eng", "animate", "playwright-cli", "review-animations", "break-ui"]) assert.ok(existsSync(join(root, "agents/skills", sk, "SKILL.md")), sk);
});

test("mcp-sync --apply: falha do cliente aparece como 'falhou' e sai com erro", async () => {
  const { mkdtempSync, writeFileSync, chmodSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const d = mkdtempSync(join(tmpdir(), "mcpsync-"));
  for (const c of ["claude", "codex"]) { writeFileSync(join(d, c), '#!/bin/sh\n[ "$1" = --version ] && exit 0\nexit 1\n'); chmodSync(join(d, c), 0o755); }
  const r = (await import("node:child_process")).spawnSync(process.execPath, [join(root, "agents/workspace/bin/mcp-sync"), "--apply"], { encoding: "utf8", env: { HOME: d, PATH: `${d}:/usr/bin:/bin` } });
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout, /claude\s+context7\s+falhou/); assert.match(r.stdout, /codex\s+shadcn\s+falhou/);
});

test("mcp-sync: cliente ausente é informado e ignorado; cliente instalado que não responde falha", async () => {
  const { mkdtempSync, writeFileSync, chmodSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { spawnSync } = await import("node:child_process");
  const d = mkdtempSync(join(tmpdir(), "mcpsync-"));
  const run = () => spawnSync(process.execPath, [join(root, "agents/workspace/bin/mcp-sync"), "--apply"], { encoding: "utf8", env: { HOME: d, PATH: d } });
  let r = run();
  assert.equal(r.status, 0, r.stdout); assert.match(r.stdout, /claude.*ausente/); assert.match(r.stdout, /codex.*ausente/); assert.match(r.stdout, /pi.*ausente/);
  assert.ok(!existsSync(join(d, ".pi", "agent", "mcp.json")), "sem Pi, nada é gravado");
  writeFileSync(join(d, "codex"), "#!/bin/sh\nexit 1\n"); chmodSync(join(d, "codex"), 0o755);
  r = run();
  assert.equal(r.status, 1, r.stdout); assert.match(r.stdout, /codex.*falhou/);
});

test("mcp-sync --apply: entrada HTTP antiga no Pi vira stdio sem campos de transporte remoto", async () => {
  const { mkdtempSync, writeFileSync, chmodSync, mkdirSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const d = mkdtempSync(join(tmpdir(), "mcpsync-"));
  writeFileSync(join(d, "pi"), "#!/bin/sh\nexit 0\n"); chmodSync(join(d, "pi"), 0o755);
  mkdirSync(join(d, ".pi", "agent"), { recursive: true });
  const f = join(d, ".pi", "agent", "mcp.json");
  writeFileSync(f, JSON.stringify({ mcpServers: { context7: { type: "http", url: "https://x", headers: { a: "b" }, lifecycle: "lazy" } } }));
  (await import("node:child_process")).spawnSync(process.execPath, [join(root, "agents/workspace/bin/mcp-sync"), "--apply"], { env: { HOME: d, PATH: d } });
  const e = JSON.parse(readFileSync(f, "utf8")).mcpServers.context7;
  assert.deepEqual(Object.keys(e).sort(), ["args", "command", "lifecycle"]);
});
