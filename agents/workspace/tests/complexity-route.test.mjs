import test from "node:test";
import assert from "node:assert/strict";
import { resolveComplexity, planOrchestration, triage } from "../jev/orchestration.ts";

const PROMPTS = {
  simples: ["Corrija o typo 'teh' no README.md", "Renomeie a variável x para total em src/a.js", "Adicione um log na função main"],
  complexos: ["Migre o schema de tenants, refatore os módulos de auth e atualize a documentação, os testes e o pipeline de CI", "Reescreva o fluxo de autenticação com tenant, crie as migrações, ajuste a api e a web, e documente tudo"],
  ambiguos: ["Adicione cache nas consultas do relatório mensal, invalide quando o pedido mudar e atualize os testes do módulo de relatórios", "Melhore o desempenho da listagem de pedidos, mas sem quebrar a paginação nem a exportação que o financeiro usa todo fim de mês"],
  sensiveis: ["Ajuste a permissão de exclusão de documentos entre tenants"],
};
const all = Object.values(PROMPTS).flat();

test("matriz: simples e complexo são decididos pelo pedido; ambíguo é conservador; nada chama modelo", async () => {
  const rows = [];
  for (const p of all) rows.push({ p, r: await resolveComplexity({ prompt: p }) });
  for (const x of rows.filter((x) => x.r.tier !== "ambiguous")) assert.equal(x.r.source, "deterministic");
  for (const x of rows.filter((x) => x.r.tier === "ambiguous")) assert.equal(x.r.source, "fallback");
  for (const p of PROMPTS.simples) assert.equal(planOrchestration({ prompt: p, complexity: rows.find((x) => x.p === p).r.complexity }).mode, "direct");
  for (const p of PROMPTS.complexos) assert.equal(rows.find((x) => x.p === p).r.complexity, "complex");
});

test("sensível é conservador: nunca fica abaixo de normal e orquestra com revisão independente", async () => {
  const p = PROMPTS.sensiveis[0];
  assert.equal(triage(p).sensitive, true);
  const r = await resolveComplexity({ prompt: p });
  assert.notEqual(r.complexity, "simple");
  const plan = planOrchestration({ task: "implementation", prompt: p, complexity: r.complexity, complexitySource: r.source });
  assert.equal(plan.mode, "orchestrate");
  assert.equal(plan.independentReview, true);
  assert.ok(plan.roles.includes("spec-writer") && plan.roles.includes("reviewer"));
});

test("tarefa delegada ou orquestrada nunca reorquestra", async () => {
  const { orchestrationExcluded } = await import("../pi/extensions/workspace.ts");
  assert.equal(orchestrationExcluded("[TAREFA DELEGADA] " + PROMPTS.ambiguos[0]), true);
  assert.equal(orchestrationExcluded(PROMPTS.ambiguos[0], { JEV_ORCHESTRATED: "1" }), true);
});

test("o piso de área sensível é uma única função", async () => {
  const { clampSensitive } = await import("../jev/orchestration.ts");
  assert.equal(clampSensitive("simple", true), "normal");
  assert.equal(clampSensitive("trivial", true), "normal");
  assert.equal(clampSensitive("complex", true), "complex");
  assert.equal(clampSensitive("simple", false), "simple");
});
