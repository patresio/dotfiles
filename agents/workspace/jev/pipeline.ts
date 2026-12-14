// Fluxo automático no Pi, sem comandos: pedido -> (falta detalhe? pergunta) -> o agente faz -> review -> segurança -> QA -> Jev.
// Reprovação volta ao agente que implementou e o ciclo recomeça na review, até MAX_FIXES. Só dispara quando arquivos mudam.
// Não publica, não bloqueia ferramentas e não guarda estado em disco. JEV_PIPELINE=0 desliga.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { spawnGroup, WORKSPACE_ROOT } from "../orchestrator/src/executor.ts";
import { API_URL, cacheDir, evaluate, MODEL, redact, type Decision, type Input } from "./judge.ts";
import { DELEGATED_MARKER } from "./orchestration.ts";

export const MAX_FIXES = 3;
export const STAGES = [
  { id: "review", label: "Review", agent: "reviewer", tools: "read,bash,grep,find,ls",
    task: "Revise a mudança: corretude, regressões, requisitos não atendidos e testes ausentes." },
  { id: "sec", label: "Segurança", agent: "reviewer", tools: "read,bash,grep,find,ls",
    task: "Revise só segurança, com a skill security-engineering: entrada não validada, autenticação e autorização, isolamento, segredos e exposição de dados, injeção e operações destrutivas." },
  { id: "qa", label: "QA", agent: "qa", tools: "read,write,edit,bash,grep,find,ls",
    task: "Verifique na prática que o pedido funciona: rode os testes, escreva os que faltarem (sem alterar código de produto) e tente quebrar." },
] as const;
type Stage = (typeof STAGES)[number];

export type Deps = {
  triage(request: string, signal?: AbortSignal): Promise<"seguir" | "detalhar">;
  runStage(stage: Stage, prompt: string, cwd: string, signal: AbortSignal): Promise<string>;
  judge(input: Input): Promise<Decision>;
};

/** Pergunta só quando o pedido é de execução e falta decisão de produto. Na dúvida, ou sem modelo, segue. */
export async function triage(request: string, signal?: AbortSignal, o: { apiKey?: string; fetch?: typeof fetch } = {}): Promise<"seguir" | "detalhar"> {
  const apiKey = o.apiKey ?? process.env.TYPESAFE_API_KEY;
  if (!apiKey) return "seguir";
  try {
    const res = await (o.fetch ?? fetch)(API_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ model: MODEL, state: { request: redact(request).slice(0, 8_000) }, questions: { next: {
        type: "choice",
        instructions: "What should a coding agent do with `request`?",
        criteria: {
          proceed: "A question, discussion or investigation, or a change whose expected result is clear enough to implement. Ordinary technical choices are the agent's.",
          clarify: "A request to build or change something where what the result should do is missing, so a product decision from the person is needed first.",
        },
      } } }),
      signal: AbortSignal.any([AbortSignal.timeout(8_000), ...(signal ? [signal] : [])]),
    });
    const answer: any = res.ok ? (await res.json() as any).answers?.next : null;
    return answer?.choice === "clarify" && answer.confidence >= 0.6 ? "detalhar" : "seguir";
  } catch { return "seguir"; }
}

async function runStage(stage: Stage, prompt: string, cwd: string, signal: AbortSignal): Promise<string> {
  const definition = readFileSync(join(WORKSPACE_ROOT, "..", "pi", "agents", `${stage.agent}.md`), "utf8");
  const [, front = "", body = ""] = definition.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/) ?? [];
  const model = front.match(/^model:\s*(\S+)/m)?.[1];
  const p = await spawnGroup(process.env.JEV_PIPELINE_PI_BIN ?? "pi",
    ["--print", "--no-session", ...(model ? ["--model", model] : []), "--thinking", "low", "--tools", stage.tools, "--append-system-prompt", body, prompt],
    { cwd, env: { ...process.env, JEV_PIPELINE: "0" }, timeoutMs: 600_000, signal });
  return p.code === 0 ? p.stdout.slice(-8_000) : "";
}

export const realDeps: Deps = { triage, runStage, judge: (input) => evaluate(input, { cache: cacheDir() }) };

// Estado material da árvore; fora de um repositório Git, só os arquivos editados contam.
export function snapshot(cwd: string): { hash: string; head: string } {
  const git = (...args: string[]) => execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", maxBuffer: 16_000_000, stdio: ["ignore", "pipe", "ignore"] });
  try {
    const head = git("rev-parse", "HEAD").trim();
    const hash = createHash("sha256").update(head).update(git("diff", "HEAD"));
    for (const file of git("ls-files", "--others", "--exclude-standard", "-z").split("\0").filter(Boolean)) {
      hash.update(file); try { hash.update(readFileSync(join(cwd, file))); } catch { /* link quebrado */ }
    }
    return { hash: hash.digest("hex"), head };
  } catch { return { hash: "", head: "" }; }
}

// O diff vai no próprio pedido: o revisor não depende de o modelo resolver chamar ferramentas.
function diffText(cwd: string, head: string): string {
  const git = (...args: string[]) => execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", maxBuffer: 16_000_000, stdio: ["ignore", "pipe", "ignore"] });
  try {
    const fresh = git("ls-files", "--others", "--exclude-standard");
    return `${git("diff", head).slice(0, 30_000)}${fresh ? `\nArquivos novos (leia-os):\n${fresh}` : ""}`;
  } catch { return ""; }
}

const lastText = (messages: any[]) => {
  const m = [...messages].reverse().find((x) => x?.role === "assistant");
  const text = Array.isArray(m?.content) ? m.content.filter((c: any) => c.type === "text").map((c: any) => c.text).join("\n") : String(m?.content ?? "");
  return { text, aborted: m?.stopReason === "aborted" || m?.stopReason === "error" };
};
// Aceita o formato pedido aqui e o das definições dos agentes (VERDICT: APPROVED | CHANGES_REQUIRED).
export const verdictLine = (output: string) => {
  const word = [...output.matchAll(/^\W*(?:REVIEW_RESULT|VERDICT):\s*(PASS|FAIL|APPROVED|CHANGES_REQUIRED)\W*$/gm)].at(-1)?.[1];
  return word && (word === "PASS" || word === "APPROVED" ? "PASS" : "FAIL");
};

export default function pipeline(pi: any, deps: Deps = realDeps) {
  if (process.env.JEV_PIPELINE === "0") return;
  let request = "", head = "", base = "", seen = "", report = "", aborted = false, clarify = false, fixes = 0;
  const edited = new Set<string>();
  let running: AbortController | null = null;
  const stop = () => { running?.abort(); running = null; };
  const say = (content: string) => pi.sendMessage({ customType: "pipeline", content, display: true }, { triggerTurn: false });

  pi.on("input", async (event: any, ctx: any) => {
    if (!ctx.hasUI || event.source === "extension") return;
    const text = String(event.text ?? "").trim();
    if (!text || /^[/!]/.test(text) || text.includes(DELEGATED_MARKER)) return;
    stop(); // mensagem nova cancela a verificação em andamento
    // Resposta a uma pergunta de detalhamento completa o mesmo pedido.
    request = clarify && request ? `${request}\n\n${text}` : text;
    const now = snapshot(ctx.cwd);
    base = seen = now.hash; head = now.head; fixes = 0; report = ""; aborted = false; edited.clear();
    clarify = (await deps.triage(request)) === "detalhar";
  });

  pi.on("before_agent_start", (event: any) => {
    if (event.messageType !== "user" || !clarify) return;
    return { message: { customType: "pipeline", display: false, content: "Falta decisão de produto neste pedido. Antes de implementar, leia o que precisar, faça as perguntas essenciais (no máximo 3, com sua recomendação) e encerre o turno. Não altere arquivos agora." } };
  });

  pi.on("tool_result", (event: any) => {
    if ((event.toolName === "edit" || event.toolName === "write") && !event.isError && event.input?.path) edited.add(String(event.input.path));
  });

  pi.on("agent_end", (event: any) => { const last = lastText(event.messages ?? []); report = last.text; aborted = last.aborted; });

  pi.on("agent_settled", (_event: any, ctx: any) => {
    if (!ctx.hasUI || !request || aborted || running) return;
    const now = snapshot(ctx.cwd);
    const changed = now.hash ? now.hash !== base : edited.size > 0;
    if (!changed) { if (fixes) say("Correção não alterou nada; parei para você ver."); return; }
    if (fixes && now.hash && now.hash === seen) { say("Correção não alterou nada; parei para você ver."); return; }
    seen = now.hash;
    clarify = false;
    const run = (running = new AbortController());
    void verify(ctx, run.signal).catch((e) => { if (!run.signal.aborted) say(`Verificação falhou: ${e instanceof Error ? e.message : e}`); })
      .finally(() => { ctx.ui.setStatus("pipeline", undefined); if (running === run) running = null; });
  });

  pi.on("session_shutdown", stop);

  function sendBack(from: string, findings: string) {
    if (fixes >= MAX_FIXES) { say(`${from} ainda aponta problemas após ${MAX_FIXES} correções. Parei; achados:\n${findings}`); return; }
    fixes++;
    say(`${from} reprovou. Voltando para correção (${fixes}/${MAX_FIXES}).`);
    pi.sendUserMessage(`${from} reprovou a entrega. Corrija os achados abaixo, sem sair do pedido original.\n\n${findings}`, { deliverAs: "followUp" });
  }

  async function verify(ctx: any, signal: AbortSignal) {
    const cwd = resolve(ctx.cwd);
    const change = head ? `Mudança (\`git diff ${head}\`):\n${diffText(cwd, head)}` : `Arquivos alterados: ${[...edited].join(", ")}`;
    const outputs: string[] = [];
    for (const stage of STAGES) {
      ctx.ui.setStatus("pipeline", `${stage.label}…`);
      const prompt = [stage.task, `Pedido original:\n${request}`, `Relato de quem implementou:\n${report.slice(0, 4_000)}`, change,
        "Não faça commit nem push. Reprove só por problema que bloqueia; sugestões não reprovam. A última linha deve ser exatamente REVIEW_RESULT: PASS ou REVIEW_RESULT: FAIL."].join("\n\n");
      let output = await deps.runStage(stage, prompt, cwd, signal);
      // Resposta sem veredito é falha do modelo, não do código: uma segunda tentativa.
      if (!signal.aborted && !verdictLine(output)) output = await deps.runStage(stage, prompt, cwd, signal);
      if (signal.aborted) return;
      const verdict = verdictLine(output);
      if (!verdict) { say(`${stage.label} não concluiu (sem veredito). Parei sem aprovar.`); return; }
      if (verdict === "FAIL") return sendBack(stage.label, output);
      say(`✔ ${stage.label} aprovou.`);
      outputs.push(`## ${stage.label}\n${output}`);
    }
    ctx.ui.setStatus("pipeline", "Jev…");
    // As saídas dos três estágios são a evidência: review e segurança como revisão, QA como resultado de testes.
    const decision = await deps.judge({ request, report: `${report}\n\nReview, segurança e QA independentes verificaram a mudança e aprovaram.`,
      testOutput: outputs.at(-1)!.slice(-6_000), review: `${outputs.slice(0, -1).join("\n\n").slice(-6_000)}\n\nREVIEW_RESULT: PASS` });
    if (signal.aborted) return;
    if (decision.verdict === "ACCEPT") return say("✔ Concluído: review, segurança, QA e Jev aprovaram.");
    if (decision.verdict === "CONTINUE") return sendBack("Jev", decision.findings.join("\n") || decision.reason);
    const doubt = decision.confidence === undefined ? "não avaliou" : `ficou em dúvida (confiança ${decision.confidence.toFixed(2)})`;
    say(`✔ Concluído: review, segurança e QA aprovaram. O Jev ${doubt}, então não bloqueei.`);
  }
}
