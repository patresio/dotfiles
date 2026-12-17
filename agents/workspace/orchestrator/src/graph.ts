// Ciclo de execução e correção: implement -> verify -> evaluate -> (implement | fim). Só coordena: os agentes implementam,
// testam e revisam, o Jev decide. Sem publicação (é do GitHub) e sem estado de demanda. Só roda quando alguém pede.
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { between, tree } from "../../jev/changes.ts";
import { planOrchestration } from "../../jev/orchestration.ts";
import { cacheDir, evaluate, type Check, type Decision, type Input } from "../../jev/judge.ts";
import { implement, review, spawnGroup, type Work } from "./executor.ts";

export type Agents = {
  implement(repo: string, prompt: string, signal?: AbortSignal): Promise<Work>;
  review(repo: string, agent: "codex" | "grok" | "claude", signal?: AbortSignal): Promise<string>;
  evaluate(input: Input): Promise<Decision>;
};
export const realAgents: Agents = { implement, review, evaluate: (input) => evaluate(input, { cache: cacheDir() }) };

export type Task = { repo: string; request: string; accept: string[]; verify: string[]; docs: Array<{ name: string; text: string }>; reviewer: "codex" | "grok" | "claude"; maxAttempts: number };

const git = (repo: string, ...args: string[]) => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8", maxBuffer: 16_000_000, stdio: ["ignore", "pipe", "ignore"] });

// Estado material da árvore (rastreados e novos). Igual = nada mudou.
export function snapshot(repo: string): { hash: string; files: string[] } {
  const untracked = git(repo, "ls-files", "--others", "--exclude-standard", "-z").split("\0").filter(Boolean);
  const hash = createHash("sha256").update(git(repo, "diff", "HEAD"));
  for (const file of untracked) { hash.update(file); try { hash.update(readFileSync(join(repo, file))); } catch { /* link quebrado */ } }
  return { hash: hash.digest("hex"), files: [...git(repo, "diff", "HEAD", "--name-only", "-z").split("\0").filter(Boolean), ...untracked] };
}

const channel = <T>(initial: () => T) => Annotation<T>({ reducer: (_, b) => b, default: initial });
const State = Annotation.Root({
  attempt: channel(() => 0), hash: channel(() => ""), files: channel<string[]>(() => []), report: channel(() => ""),
  checks: channel<Check[]>(() => []), testOutput: channel(() => ""), reviewText: channel(() => ""),
  decision: channel<Decision | null>(() => null),
});
type S = typeof State.State;

const escalate = (reason: string, findings: string[] = []): Decision =>
  ({ verdict: "ESCALATE", reason, findings, nextAction: "o modelo principal assume com as evidências desta execução", evaluated: false });

export function buildGraph(task: Task, agents: Agents, signal?: AbortSignal) {
  const base = tree(task.repo);
  const work = async (s: S) => {
    const prompt = [
      "Você implementa uma tarefa no diretório atual; siga o AGENTS.md/CLAUDE.md do projeto.",
      "Decida você as questões técnicas comuns: use a solução segura mais simples e siga. Não faça commit, push, reset nem checkout.",
      `Pedido:\n${task.request}`,
      task.accept.length ? `Critérios de aceite:\n${task.accept.map((a) => `- ${a}`).join("\n")}` : "",
      task.verify.length ? `Verificações que serão executadas depois: ${task.verify.join(" ; ")}` : "",
      s.decision ? `A tentativa anterior precisa de correção. Corrija só isto:\n${s.decision.findings.join("\n")}` : "",
      "Termine com um resumo curto do que fez e do que ficou de fora.",
    ].filter(Boolean).join("\n\n");
    const before = s.hash || snapshot(task.repo).hash;
    const done = await agents.implement(task.repo, prompt, signal);
    const after = snapshot(task.repo);
    const next = { attempt: s.attempt + 1, hash: after.hash, files: after.files, report: done.report };
    // Sem mudança material não há o que verificar nem reavaliar: repetir não produz fato novo.
    if (after.hash === before) return { ...next, decision: escalate(done.ok ? "a tentativa não alterou nada" : "o executor falhou sem alterar nada", [done.report.slice(0, 500), ...(s.decision?.findings ?? [])]) };
    return { ...next, decision: null };
  };

  const verify = async () => {
    const checks: Check[] = [];
    let testOutput = "";
    for (const command of task.verify) {
      const p = await spawnGroup("bash", ["-c", command], { cwd: task.repo, timeoutMs: 300_000, signal });
      checks.push({ command, exit: p.timedOut ? 124 : (p.code ?? 1) });
      if (p.code !== 0) testOutput += `$ ${command}\n${p.stdout}${p.stderr}`.slice(-4_000);
    }
    return { checks, testOutput };
  };

  const judge = async (s: S) => {
    let reviewText = "";
    // Revisão independente só em área sensível e só quando as verificações passam.
    if (s.checks.every((c) => c.exit === 0) && planOrchestration({ prompt: task.request, scope: s.files }).independentReview) {
      reviewText = await agents.review(task.repo, task.reviewer, signal);
      if (!/^REVIEW_RESULT:\s*(PASS|FAIL)\s*$/m.test(reviewText)) return { decision: escalate("a revisão independente exigida não foi concluída") };
    }
    const decision = await agents.evaluate({ diff: between(task.repo, base, tree(task.repo)).diff, request: task.request, criteria: task.accept, docs: task.docs, checks: s.checks, testOutput: s.testOutput, review: reviewText,
      report: `${s.report}\n\nArquivos alterados: ${s.files.join(", ")}` });
    return { reviewText, decision };
  };

  const again = (s: S) => !signal?.aborted && s.decision?.verdict === "CONTINUE" && s.attempt < task.maxAttempts;

  return new StateGraph(State)
    .addNode("implement", work)
    .addNode("verify", verify)
    .addNode("evaluate", judge)
    .addEdge(START, "implement")
    .addConditionalEdges("implement", (s: S) => (s.decision || signal?.aborted ? END : "verify"), ["verify", END])
    .addEdge("verify", "evaluate")
    .addConditionalEdges("evaluate", (s: S) => (again(s) ? "implement" : END), ["implement", END])
    .compile();
}

export type Result = { status: "done" | "escalated" | "cancelled"; attempts: number; files: string[]; checks: Check[]; decision: Decision; report: string };

export async function execute(task: Task, agents: Agents = realAgents, signal?: AbortSignal): Promise<Result> {
  const s = await buildGraph(task, agents, signal).invoke({}, { recursionLimit: task.maxAttempts * 3 + 3 });
  let decision = s.decision ?? escalate("execução interrompida antes da avaliação");
  // Tentativas esgotadas: o que ainda falta vai para o modelo principal.
  if (decision.verdict === "CONTINUE") decision = { ...decision, verdict: "ESCALATE", nextAction: `tentativas esgotadas (${s.attempt}); o modelo principal assume os achados` };
  const status = signal?.aborted ? "cancelled" : decision.verdict === "ACCEPT" ? "done" : "escalated";
  return { status, attempts: s.attempt, files: s.files, checks: s.checks, decision, report: s.report.slice(0, 2_000) };
}
