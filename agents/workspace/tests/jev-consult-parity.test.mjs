// Paridade entre a extensão JEV do Pi e o jev-consult do claude-lean.
// Run: node --test agents/workspace/tests/jev-consult-parity.test.mjs
// HOME temporário: nada de Laya, Mongo ou chamadas reais ao classificador.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const consult = join(here, "..", "jev", "jev-consult.ts");
const skillsDir = join(here, "..", "claude", "skills");

const home = mkdtempSync(join(tmpdir(), "jev-parity-"));
process.env.HOME = home;
mkdirSync(join(home, ".pi", "agent", "extensions"), { recursive: true });
writeFileSync(
  join(home, ".pi", "agent", "extensions", "jev-skill-router.config.json"),
  JSON.stringify({ enabled: false, jevTimeoutMs: 800 }),
);
// Especialistas "instalados" no HOME de teste (só a existência conta).
mkdirSync(join(home, ".local", "bin"), { recursive: true });
writeFileSync(join(home, ".local", "bin", "codex"), "");
writeFileSync(join(home, ".local", "bin", "grok"), "");

const { default: jevSkillRouter } = await import(
  "../../pi/extensions/jev-skill-router.shadow.ts"
);

// Catálogo que o jev-consult descobre: o mesmo é dado à extensão do Pi.
function catalog() {
  const out = execFileSync(
    process.execPath,
    ["--no-warnings", "--input-type=module", "-e", `
      import { readdirSync, readFileSync, existsSync } from "node:fs";
      const dir = ${JSON.stringify(skillsDir)};
      const skills = [];
      for (const e of readdirSync(dir).sort()) {
        const f = dir + "/" + e + "/SKILL.md";
        if (!existsSync(f)) continue;
        const m = /^---\\r?\\n([\\s\\S]*?)\\r?\\n---/.exec(readFileSync(f, "utf8"));
        if (!m) continue;
        const kv = Object.fromEntries(m[1].split(/\\r?\\n/).map(l => /^([A-Za-z][\\w-]*):\\s*(.*)$/.exec(l)).filter(Boolean).map(x => [x[1], x[2].trim().replace(/^(["'])(.*)\\1$/, "$2")]));
        if (kv.name && kv.description && kv["disable-model-invocation"] !== "true" && kv.name !== "jev") skills.push({ name: kv.name, description: kv.description });
      }
      console.log(JSON.stringify(skills));
    `],
    { encoding: "utf8" },
  );
  return JSON.parse(out);
}
const SKILLS = catalog();

async function piRoute(prompt, result) {
  const handlers = {};
  const captured = {};
  const pi = {
    on: (name, fn) => { handlers[name] = fn; },
    events: { emit() {} },
    registerVirtualModel() {},
    registerCommand() {},
  };
  jevSkillRouter(pi);
  const ctx = {
    cwd: home,
    modelRegistry: {
      findOfType: () => ({ id: "jev-latest", provider: "typesafe" }),
      classify: async (model, context) => { captured.context = context; return { ...result, model: model.id }; },
    },
    sessionManager: { getSessionId: () => "parity" },
    ui: { notify() {} },
  };
  const out = await handlers.before_agent_start(
    { messageType: "user", prompt, systemPromptOptions: { skills: SKILLS } },
    ctx,
  );
  return { route: out?.message?.details ?? null, context: captured.context };
}

function consultRoute(prompt, result) {
  const fixture = join(home, `fixture-${Math.random().toString(36).slice(2)}.json`);
  const capture = `${fixture}.ctx`;
  writeFileSync(fixture, JSON.stringify(result));
  const stdout = execFileSync(process.execPath, ["--no-warnings", consult, "--cwd", home], {
    input: prompt,
    encoding: "utf8",
    env: {
      ...process.env,
      HOME: home,
      JEV_CONSULT_MOCK_RESULT: fixture,
      JEV_CONSULT_MOCK_CAPTURE: capture,
      JEV_CONSULT_SKILL_DIRS: skillsDir,
    },
  });
  return { out: JSON.parse(stdout), context: JSON.parse(readFileSync(capture, "utf8")) };
}

const answer = (task, pTask, tier, pTier, complexity, review, skill) => ({
  stopReason: "stop",
  answers: {
    task: { choice: task, confidence: pTask - 0.05, probabilities: { [task]: pTask } },
    complexity: { score: complexity, confidence: 0.8 },
    tier: { choice: tier, confidence: pTier - 0.05, probabilities: { [tier]: pTier } },
    needs_review: { value: review > 0.5, probability: review },
    ...(skill ? { primary_skill: { choice: skill[0], confidence: skill[1] - 0.05, probabilities: { [skill[0]]: skill[1] } } } : {}),
  },
});

// Pedidos representativos. As respostas do classificador são simuladas (sem cota);
// o que se testa é que Pi e Claude aplicam a MESMA política sobre a mesma resposta
// e que o mapeamento para o Claude não delega trabalho simples.
const CASES = [
  { name: "ajuste visual simples", prompt: "aumente o padding do botão de salvar no formulário de cadastro",
    result: answer("mechanical", 0.93, "fast", 0.8, 0.6, 0.1, ["impeccable", 0.7]),
    expect: { mode: "Direto", delegate: false } },
  { name: "redesign de dashboard", prompt: "refaça o visual do dashboard financeiro, está poluído e sem hierarquia",
    result: answer("implementation", 0.88, "main", 0.7, 2.4, 0.6, ["impeccable", 0.82]),
    expect: { mode: "Construir", skill: "impeccable" } },
  { name: "investigação de bug", prompt: "o checkout às vezes cobra duas vezes; descubra a causa",
    result: answer("debugging", 0.94, "deep", 0.9, 3.1, 0.85),
    expect: { mode: "Investigar", skill: "diagnosing-bugs", review: true } },
  { name: "implementação de backend", prompt: "crie o endpoint de reembolso com idempotência e testes",
    result: answer("implementation", 0.92, "deep", 0.88, 2.9, 0.9),
    expect: { mode: "Construir", skill: "tdd", review: true, specialist: "codex" } },
  { name: "full-stack", prompt: "adicione exportação CSV: botão na tela de relatórios e rota no backend",
    result: answer("implementation", 0.85, "main", 0.75, 2.5, 0.7),
    expect: { mode: "Construir" } },
  { name: "revisão de segurança", prompt: "revise a autenticação desta branch procurando falhas de segurança",
    result: answer("review", 0.95, "deep", 0.9, 3.0, 0.4),
    expect: { mode: "Revisar", specialist: "codex" } },
  { name: "discussão de produto", prompt: "vale a pena ter plano anual? quero discutir antes de implementar qualquer coisa",
    result: answer("research", 0.8, "fast", 0.78, 1.0, 0.05),
    expect: { mode: "Direto", delegate: false } },
];

for (const c of CASES) {
  test(`paridade e mapeamento: ${c.name}`, async () => {
    const pi = await piRoute(c.prompt, c.result);
    const cl = consultRoute(c.prompt, c.result);
    assert.ok(pi.route, "Pi produziu rota");
    assert.equal(cl.out.ok, true);

    // Mesma entrada ao classificador: perguntas, critérios e catálogo.
    assert.deepEqual(cl.context.questions, pi.context.questions);
    assert.equal(cl.context.state.request, pi.context.state.request);

    // Mesma política aplicada.
    for (const k of ["task", "complexity", "tier", "review", "skill"]) {
      assert.deepEqual(cl.out[k], pi.route[k], `campo ${k}`);
    }
    assert.equal(cl.out.model, pi.route.model);

    const m = cl.out.claude;
    if (c.expect.mode) assert.equal(m.mode, c.expect.mode);
    if (c.expect.delegate === false) assert.deepEqual(m.specialists, ["nenhum — Claude resolve"]);
    if (c.expect.skill) assert.equal(m.skill, c.expect.skill);
    if (c.expect.review !== undefined) assert.equal(cl.out.review.recommended, c.expect.review);
    if (c.expect.specialist) assert.ok(m.specialists.some((s) => s.startsWith(c.expect.specialist)), m.specialists.join(";"));
    assert.match(m.note, /Consultivo/);
  });
}

test("configuração lida é a mesma do Pi (jevModel fixado e timeout)", () => {
  writeFileSync(
    join(home, ".pi", "agent", "extensions", "jev-skill-router.config.json"),
    JSON.stringify({ enabled: false, jevTimeoutMs: 800, jevModel: "jev-teste-9.9" }),
  );
  const cl = consultRoute("implemente o cache de sessão com expiração", CASES[3].result);
  assert.equal(cl.out.model, "jev-teste-9.9");
});

test("pedido curto não é classificado (mesmo corte do Pi)", () => {
  const out = execFileSync(process.execPath, ["--no-warnings", consult], {
    input: "pode fazer", encoding: "utf8", env: { ...process.env, HOME: home, JEV_CONSULT_MOCK_RESULT: "/dev/null" },
  });
  assert.equal(JSON.parse(out).reason, "prompt-curto");
});
