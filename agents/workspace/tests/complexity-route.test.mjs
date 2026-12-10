import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveComplexity, planOrchestration, triage } from "../jev/orchestration.ts";

const config = JSON.parse(readFileSync(new URL("../jev/decisions.config.json", import.meta.url), "utf8"));
const PROMPTS = {
  simples: ["Corrija o typo 'teh' no README.md", "Renomeie a variável x para total em src/a.js", "Adicione um log na função main"],
  complexos: ["Migre o schema de tenants, refatore os módulos de auth e atualize a documentação, os testes e o pipeline de CI", "Reescreva o fluxo de autenticação com tenant, crie as migrações, ajuste a api e a web, e documente tudo"],
  ambiguos: ["Adicione cache nas consultas do relatório mensal, invalide quando o pedido mudar e atualize os testes do módulo de relatórios", "Melhore o desempenho da listagem de pedidos, mas sem quebrar a paginação nem a exportação que o financeiro usa todo fim de mês"],
  sensiveis: ["Ajuste a permissão de exclusão de documentos entre tenants"],
};
const all = Object.values(PROMPTS).flat();

test("perfil standard liga o complexity_judge em active", () => {
  assert.equal(config.profiles.standard.points.complexity_judge.mode, "active");
  assert.equal(config.profiles.standard.allowActive, true);
  assert.ok(config.points.complexity_judge.timeoutMs <= 3000 && config.points.complexity_judge.maxInputChars <= 1500, "limites de latência e de entrada");
});

test("matriz antes/depois: o juiz só é chamado no ambíguo; simples e complexo não gastam modelo", async () => {
  const calls = [];
  const judge = async (req) => { calls.push(req); return { label: /desempenho|cache/i.test(req) ? "normal" : "simple", applied: true, status: "applied", latencyMs: 7 }; };
  const rows = [];
  for (const p of all) rows.push({ p, r: await resolveComplexity({ prompt: p }, judge) });
  const antes = all.length; // antes: o hook consultava o juiz em todo prompt (em shadow, sem aplicar)
  const depois = calls.length;
  assert.ok(depois < antes, `chamadas ${antes} → ${depois}`);
  assert.equal(depois, rows.filter((x) => x.r.tier === "ambiguous").length);
  for (const x of rows.filter((x) => x.r.tier !== "ambiguous")) assert.equal(x.r.source, "deterministic");
  for (const p of PROMPTS.simples) assert.equal(planOrchestration({ prompt: p, complexity: (rows.find((x) => x.p === p)).r.complexity }).mode, "direct");
  for (const p of PROMPTS.complexos) assert.equal(rows.find((x) => x.p === p).r.complexity, "complex");
  for (const x of rows.filter((x) => x.r.source === "judge")) assert.ok(x.r.latencyMs >= 0 && x.r.judgeStatus === "applied");
  console.log(`matriz: ${all.length} prompts; chamadas ao juiz antes=${antes} depois=${depois}; ` + rows.map((x) => `${x.r.tier}/${x.r.source}/${x.r.complexity}`).join(" | "));
});

test("fallback rastreável: juiz ausente, em timeout, com erro, em shadow ou com baixa confiança", async () => {
  const amb = PROMPTS.ambiguos[0];
  assert.equal(triage(amb).tier, "ambiguous");
  const cases = {
    ausente: undefined,
    timeout: () => new Promise(() => {}),
    erro: async () => { throw new Error("fora do ar"); },
    shadow: async () => ({ label: "complex", applied: false, status: "shadow", latencyMs: 4 }),
    baixaConfianca: async () => ({ label: "complex", applied: false, status: "low_confidence", latencyMs: 4 }),
  };
  for (const [nome, judge] of Object.entries(cases)) {
    const r = await resolveComplexity({ prompt: amb }, judge, 50);
    assert.equal(r.source, "fallback", nome);
    assert.ok(r.judgeStatus, `${nome}: status registrado`);
    assert.ok(["simple", "normal"].includes(r.complexity));
  }
});

test("sensível é conservador: o juiz nunca rebaixa abaixo de normal e o fallback orquestra", async () => {
  const p = PROMPTS.sensiveis[0];
  const t = triage(p);
  assert.equal(t.sensitive, true);
  const low = await resolveComplexity({ prompt: p }, async () => ({ label: "trivial", applied: true, status: "applied", latencyMs: 3 }));
  assert.equal(low.complexity, "normal");
  const down = await resolveComplexity({ prompt: p }, async () => { throw new Error("x"); });
  assert.equal(down.complexity, "normal");
  const plan = planOrchestration({ task: "implementation", prompt: p, complexity: down.complexity, complexitySource: down.source });
  assert.equal(plan.mode, "orchestrate");
  assert.equal(plan.independentReview, true);
  assert.match(plan.reason, /\[fallback\]/);
});

test("sem recursão nem julgamento duplicado: uma consulta por prompt e nenhuma em tarefa delegada", async () => {
  let n = 0;
  const judge = async () => { n++; return { label: "normal", applied: true, status: "applied", latencyMs: 1 }; };
  await resolveComplexity({ prompt: PROMPTS.ambiguos[0] }, judge);
  assert.equal(n, 1);
  const { orchestrationExcluded } = await import("../pi/extensions/workspace.ts");
  assert.equal(orchestrationExcluded("[TAREFA DELEGADA] " + PROMPTS.ambiguos[0]), true);
  assert.equal(orchestrationExcluded(PROMPTS.ambiguos[0], { JEV_ORCHESTRATED: "1" }), true);
});

test("paridade Pi/hook: o piso de área sensível é a mesma função nos dois adaptadores", async () => {
  const { clampSensitive } = await import("../jev/orchestration.ts");
  assert.equal(clampSensitive("simple", true), "normal");
  assert.equal(clampSensitive("trivial", true), "normal");
  assert.equal(clampSensitive("complex", true), "complex");
  assert.equal(clampSensitive("simple", false), "simple");
  const hook = readFileSync(new URL("../jev/hook.ts", import.meta.url), "utf8");
  assert.match(hook, /clampSensitive\(String\(cx\.effective\), cxTier\.sensitive\)/, "o hook aplica o piso ao resultado do juiz");
});
