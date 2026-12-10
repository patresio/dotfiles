// Consistência do time de agentes Pi: modelos do perfil enxuto, extensão do 9router, ferramentas por papel e instalação.
// Run: node --test agents/workspace/tests/pi-agents.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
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

test("todo agente usa um modelo habilitado no perfil enxuto e a extensão do 9router", () => {
  assert.ok(allowedModels.size >= 4);
  for (const f of files) {
    const { meta } = parse(f);
    assert.equal(meta.name, f.replace(/\.md$/, ""), `${f}: name deve casar com o arquivo`);
    assert.ok(allowedModels.has(meta.model), `${f}: modelo ${meta.model} fora de enabledModels (${[...allowedModels].join(", ")})`);
    assert.match(String(meta.extensions), /pi-9router-ext/, `${f}: sem pi-9router-ext o filho não acha o modelo`);
  }
});

test("papéis somente leitura não recebem ferramentas de escrita; o orquestrador não implementa", () => {
  for (const f of ["orchestrator.md", "architect.md", "reviewer.md", "analyst.md", "judge.md"]) {
    const { meta } = parse(f);
    assert.ok(Array.isArray(meta.tools) && meta.tools.length, `${f}: tools explícitas`);
    for (const forbidden of ["write", "edit"]) assert.ok(!meta.tools.includes(forbidden), `${f}: não pode ter ${forbidden}`);
  }
  assert.ok(parse("orchestrator.md").meta.tools.includes("subagent"), "o orquestrador delega por subagent");
  assert.ok(parse("worker.md").meta.tools.includes("contact_supervisor"), "worker sem UI precisa pedir decisão ao supervisor");
});

test("papéis com description têm contrato de saída e o orquestrador respeita os gates do JEV", () => {
  for (const f of ["orchestrator.md", "architect.md", "worker.md", "reviewer.md", "analyst.md", "judge.md", "doc-writer.md", "refactorer.md", "devops.md", "pr-manager.md"]) {
    const { meta, body } = parse(f);
    assert.ok(meta.description, `${f}: description é o que torna o agente descobrível`);
    if (f !== "orchestrator.md" && f !== "reviewer.md") assert.match(body, /DONE|FAILED|BLOCKED/, `${f}: status de conclusão`);
  }
  const orchestrator = parse("orchestrator.md").body;
  for (const needle of ["jev-decide task", "jev-decide evidence", "jev-decide deliver", "team-delegate", "/backup/workingtrees", "pending"]) {
    assert.ok(orchestrator.includes(needle), `orquestrador deve citar ${needle}`);
  }
});

test("todo agente versionado é instalado pelo manifesto de links", () => {
  const links = readFileSync(join(root, "manifests/links.conf"), "utf8");
  for (const f of files) assert.ok(links.includes(`agents/pi/agents/${f}:$HOME/.pi/agent/agents/${f}`), `${f}: ausente em manifests/links.conf`);
});
