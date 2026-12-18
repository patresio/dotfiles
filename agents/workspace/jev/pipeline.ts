// Fluxo automático no Pi, sem comandos: pedido -> (falta detalhe? pergunta) -> o agente faz -> o Jev lê o diff ->
// [review | segurança (se houver risco) | tela com unslop (se mudou tela)] em paralelo -> QA (se mudou código).
// Só dano concreto (julgado pelo Jev) volta ao agente, até MAX_FIXES; o resto vira aviso no fim.
// Jev em dúvida ou fora do ar não interrompe e nunca conta como validação. Verificação interrompida continua pendente.
// Não publica, não bloqueia ferramentas e não guarda estado em disco. JEV_PIPELINE=0 desliga.
import { readFileSync } from "node:fs";
import { failureNote, observation, remember, type Evidence, type Observation } from "./evidence.ts";
import { join, resolve } from "node:path";

import { spawnGroup, WORKSPACE_ROOT } from "../orchestrator/src/executor.ts";
import { between, edited as editedFiles, tree, type Changes } from "./changes.ts";
import { API_URL, assess, GAPS, harm, HARM_YES, MET_NO, MET_YES, MODEL, redact, type Assessment } from "./judge.ts";
import { DELEGATED_MARKER, planOrchestration } from "./orchestration.ts";
import { append as registrar, summary as registro } from "./registro.ts";

export const MAX_FIXES = 3;
export const STAGES = {
  review: { id: "review", label: "Review", agent: "reviewer", tools: "read,bash,grep,find,ls",
    task: "Revise a mudança: corretude, regressões, requisitos não atendidos e testes ausentes." },
  sec: { id: "sec", label: "Segurança", agent: "reviewer", tools: "read,bash,grep,find,ls",
    task: "Revise só segurança, com a skill security-engineering: entrada não validada, autenticação e autorização, isolamento, segredos e exposição de dados, injeção e operações destrutivas." },
  ui: { id: "ui", label: "Tela (unslop)", agent: "reviewer", tools: "read,bash,grep,find,ls", skill: "unslop",
    task: "A mudança mexe em tela. Audite o resultado com a skill unslop, que está no seu contexto: cores, espaçamento, ícones, textos, tipografia, layout, detalhes e movimento. Respeite o DESIGN.md e a identidade do projeto. Renderize com playwright-cli quando der. Aqui você só audita: não altere arquivos. Reprove por sinal claro de tela genérica de IA ou quebra visual introduzidos por esta mudança, dizendo como corrigir." },
  qa: { id: "qa", label: "QA", agent: "qa", tools: "read,write,edit,bash,grep,find,ls",
    task: "Verifique na prática que o pedido funciona: rode os testes, escreva os que faltarem (sem alterar código de produto) e tente quebrar." },
} as const;
type Stage = (typeof STAGES)[keyof typeof STAGES];

// Proporção: documento puro não pede QA; área sensível sempre pede segurança, com ou sem Jev.
const DOC = /(\.(md|mdx|txt|rst|adoc)|(^|\/)(LICENSE|CHANGELOG))$/i;
const SENSITIVE_FILE = /(auth|login|session|permission|role|polic|secret|token|passw|crypt|\.env|migration|schema|\.sql|upload|payment|admin|middleware|security|docker|\.github\/workflows|install|hook)/i;
const SENSITIVE_CODE = /(password|secret|token|api[_-]?key|authoriz|permission|tenant|owner_?id|user_?id|req\.(body|query|params|headers)|request\.(args|form|json)|exec(Sync|File|FileSync)?\(|spawn\(|eval\(|innerHTML|dangerouslySet|SELECT .+ FROM|INSERT INTO|DELETE FROM|DROP TABLE|chmod|sudo |rm -rf|cors|cookie|jwt)/i;

// Tela: pelo tipo de arquivo ou, em JS/TS, por marcação e estilo no diff. Testes não contam.
const UI_FILE = /\.(tsx|jsx|vue|svelte|astro|html?|css|scss|sass|less|styl|erb|twig|hbs|ejs|cshtml|blade\.php)$/i;
const UI_CODE = /(className=|class=["']|styled[.(]|css`|innerHTML|createElement\(|<(div|button|form|input|section|main|header|nav|table|img|h[1-6])[\s>/])/;
const TEST = /(\.(test|spec)\.|(^|\/)(__tests__|tests?|e2e)\/)/i;
const readers = (sec: boolean, ui: boolean): Stage[] => [STAGES.review, ...(sec ? [STAGES.sec] : []), ...(ui ? [STAGES.ui] : [])];

export function touchesUi(changes: Changes): boolean {
  const product = changes.files.filter((f) => !DOC.test(f) && !TEST.test(f));
  return product.some((f) => UI_FILE.test(f)) || (product.some((f) => /\.[cm]?[jt]s$/i.test(f)) && UI_CODE.test(changes.diff));
}

export function needs(request: string, changes: Changes, risk: number | null) {
  const code = changes.files.some((f) => !DOC.test(f));
  const sensitive = changes.files.some((f) => !DOC.test(f) && SENSITIVE_FILE.test(f)) || (code && SENSITIVE_CODE.test(changes.diff))
    || planOrchestration({ prompt: request, scope: changes.files }).independentReview
    // Sem resposta do Jev ou com o diff cortado não se sabe o risco: revisa.
    || (code && (risk === null || risk >= 0.2 || changes.truncated));
  return { sec: sensitive, ui: touchesUi(changes), qa: code };
}

// Conselho automático (Claude, Codex e Grok pelo team-council): só em mudança claramente sensível (arquivo de autenticação,
// permissão, tenant, schema, migration ou segredo, ou pedido nesses termos), no lugar do revisor de segurança, e quando o Jev
// fica em dúvida numa mudança de código. Nunca em documento, teste ou tarefa só de leitura. JEV_COUNCIL=0 desliga.
const CLEAR_SENSITIVE_FILE = /(auth|login|session|permission|role|polic|tenant|secret|token|passw|crypt|\.env|migration|schema|\.sql|middleware|security)/i;
export function needsCouncil(request: string, changes: Changes, env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.JEV_COUNCIL === "0" || env.TEAM_DELEGATE_ACTIVE) return false;
  const product = changes.files.filter((f) => !DOC.test(f) && !TEST.test(f));
  return product.length > 0 && (product.some((f) => CLEAR_SENSITIVE_FILE.test(f)) || planOrchestration({ prompt: request, scope: product }).independentReview);
}
export type CouncilResult = { verdict: "PASS" | "FAIL" | "SEM_QUORUM" | "ERRO"; text: string };

async function council(task: string, cwd: string, signal: AbortSignal): Promise<CouncilResult> {
  const p = await spawnGroup(join(WORKSPACE_ROOT, "bin", "team-council"), ["review", "--cwd", cwd, "--task", task], { cwd, timeoutMs: 1_500_000, signal });
  const verdict = p.code === 0 ? "PASS" : p.code === 1 ? "FAIL" : p.code === 7 ? "SEM_QUORUM" : "ERRO";
  return { verdict, text: verdict === "ERRO" ? `team-council saiu ${p.code}${p.timedOut ? " (tempo esgotado)" : ""}: ${(p.stderr || p.stdout).trim().split("\n").at(-1) ?? ""}` : p.stdout.trim() };
}

export type Deps = {
  triage(request: string, signal?: AbortSignal): Promise<"seguir" | "detalhar">;
  assess(request: string, diff: string, signal?: AbortSignal, evidence?: Evidence): Promise<Assessment>;
  harm(findings: string, diff: string, signal?: AbortSignal): Promise<number | null>;
  runStage(stage: Stage, prompt: string, cwd: string, signal: AbortSignal): Promise<string>;
  council(task: string, cwd: string, signal: AbortSignal): Promise<CouncilResult>;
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
    ["--print", "--no-session", ...(model ? ["--model", model] : []), "--thinking", "low", "--tools", stage.tools, "--append-system-prompt", body,
      // A skill entra no contexto: não depende de o modelo decidir carregá-la.
      ...("skill" in stage ? ["--append-system-prompt", join(WORKSPACE_ROOT, "..", "skills", stage.skill, "SKILL.md")] : []), prompt],
    { cwd, env: { ...process.env, JEV_PIPELINE: "0" }, timeoutMs: 600_000, signal });
  return p.code === 0 ? p.stdout.slice(-8_000) : "";
}

export const realDeps: Deps = { triage, runStage, council, harm: (findings, diff, signal) => harm(findings, diff, { signal }), assess: (request, diff, signal, evidence) => assess(request, diff, { signal, evidence }) };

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

// O que fazer quando o Jev aponta cada lacuna; o relatório final diz isso em uma linha.
const NEXT_STEP: Record<string, string> = {
  missing_work: "completar a parte do pedido que falta",
  failing_checks: "corrigir a verificação que falha e rodá-la de novo",
  review_findings: "tratar os achados da revisão",
  unverified: "rodar a verificação que demonstra o resultado",
  external: "resolver o impedimento externo (acesso, serviço, credencial)",
  decision: "você decide o ponto de produto em aberto",
};


export default function pipeline(pi: any, deps: Deps = realDeps) {
  if (process.env.JEV_PIPELINE === "0") return;
  // base = árvore antes da primeira mudança ainda não verificada; só avança quando a verificação termina.
  let request = "", base = "", seen = "", report = "", findings = "", next = "", aborted = false, clarify = false, busy = false, concluded = true, fixes = 0;
  let lastFiles: string[] = [], awaitingFix = false;
  const stageNotes = new Map<string, string>();
  const edited = new Set<string>();
  let observations: Observation[] = [], evaluatedEvidence = "";
  const evidence = (): Evidence => ({ report, observations });
  // Só ferramentas contam como evidência nova: o relato do agente é alegação, e explicar de novo não reabre a verificação.
  const evidenceKey = () => JSON.stringify(observations);
  let running: AbortController | null = null;
  const stop = () => { running?.abort(); running = null; };
  const say = (content: string) => pi.sendMessage({ customType: "pipeline", content, display: true }, { triggerTurn: false });
  const state = (cwd: string) => tree(cwd) || [...edited].sort().join("\n");
  const changed = (cwd: string, now: string) => (tree(cwd) ? now !== base : edited.size > 0);
  const changesIn = (cwd: string): Changes => { const now = tree(cwd); return now && base ? between(cwd, base, now) : editedFiles(cwd, [...edited]); };

  pi.on("input", async (event: any, ctx: any) => {
    if (!ctx.hasUI || event.source === "extension") return;
    const text = String(event.text ?? "").trim();
    if (!text || /^[/!]/.test(text) || text.includes(DELEGATED_MARKER)) return;
    stop(); // a verificação em andamento para, mas continua pendente
    const pending = !concluded && changed(ctx.cwd, state(ctx.cwd));
    const appended = Boolean(request && (busy || clarify || pending));
    if (appended) request = `${request}\n\nMensagem seguinte: ${text}`;
    else { request = text; base = tree(ctx.cwd); edited.clear(); observations = []; evaluatedEvidence = ""; }
    if (pending) say("Verificação anterior pendente: será refeita ao fim desta resposta.");
    // Mensagem que complementa o mesmo pedido não zera as correções já gastas: o limite de 3 vale por pedido.
    if (!appended) { fixes = 0; findings = ""; next = ""; }
    concluded = false; seen = ""; aborted = false;
    clarify = (await deps.triage(request)) === "detalhar";
  });

  pi.on("before_agent_start", (event: any) => {
    if (event.messageType !== "user" || !clarify) return;
    return { message: { customType: "pipeline", display: false, content: "Falta decisão de produto neste pedido. Antes de implementar, leia o que precisar, faça as perguntas essenciais (no máximo 3, com sua recomendação) e encerre o turno. Não altere arquivos agora." } };
  });

  pi.on("agent_start", () => { busy = true; });
  pi.on("tool_result", (event: any) => {
    const item = observation(event);
    if (item) remember(observations, item);
    if ((event.toolName === "edit" || event.toolName === "write") && !event.isError && event.input?.path) edited.add(String(event.input.path));
  });
  pi.on("agent_end", (event: any) => { const last = lastText(event.messages ?? []); report = last.text; aborted = last.aborted; });

  pi.on("agent_settled", (_event: any, ctx: any) => {
    busy = false;
    if (!ctx.hasUI || !request || concluded || aborted || running) return;
    const now = state(ctx.cwd);
    if ((!changed(ctx.cwd, now) || now === seen) && (!observations.length || evidenceKey() === evaluatedEvidence)) {
      if (fixes) { concluded = true; say(stopReport("a correção não trouxe mudança nem evidência nova")); }
      return;
    }
    seen = now; evaluatedEvidence = evidenceKey(); clarify = false;
    const run = (running = new AbortController());
    void verify(ctx, run.signal).catch((e) => {
      if (run.signal.aborted) return;
      // Erro interno (Git, rede, processo) nunca aprova: relatório curto já na primeira vez; a verificação fica pendente.
      const why = (e instanceof Error ? e.message : String(e)).split("\n")[0].slice(0, 200);
      findings = `erro interno da verificação: ${why}`;
      next = "a verificação é refeita na próxima mensagem; se repetir, verificar Git, rede e TYPESAFE_API_KEY (JEV_PIPELINE=0 desliga o fluxo)";
      say(stopReport("verificação interrompida por erro; segue pendente"));
    })
      .finally(() => {
        if (running !== run) return; // cancelado por mensagem nova: quem assumiu cuida do status
        running = null;
        // Sinal explícito de quando escrever: livre (terminou), correção a caminho (o agente responde sozinho) ou pendente.
        ctx.ui.setStatus("pipeline", awaitingFix ? "pipeline: correção a caminho — aguarde" : concluded ? "pipeline: livre — pode escrever" : "pipeline: pendente — refeito na próxima mensagem");
      });
  });

  pi.on("session_shutdown", stop);

  // Relatório curto de parada: o que reprovou, com que evidência, o que rodou e o próximo passo.
  function stopReport(stop: string, waiting = false) {
    const check = failureNote(observations);
    // Uma linha por campo, sempre: quebra de linha vinda de dados (nome de arquivo, saída) vira espaço.
    const line = (text: string) => text.replace(/[\r\n]+/g, " ");
    return [
      waiting ? `⏸ Aguardando você: ${stop}.` : `⚠ Não aprovado: ${stop}.`,
      `Motivo: ${findings || "sem motivo registrado"}`,
      `Evidência: ${lastFiles.length} arquivo(s) alterado(s)${lastFiles.length ? ` (${lastFiles.slice(0, 3).join(", ")}${lastFiles.length > 3 ? ", …" : ""})` : ""}${check ? `; ${check}` : ""}`,
      `Revisões: ${stageNotes.size ? [...stageNotes.values()].join(" · ") : "não rodaram (o Jev reprovou antes)"}`,
      `Correções tentadas: ${fixes}/${MAX_FIXES}`,
      `Próximo passo: ${next || "decidir se corrige ou aceita o risco"}`,
    ].map(line).join("\n");
  }

  // `summary` vai para você em uma linha; `detail`, para o agente corrigir. Para no limite de correções, ou antes, quando
  // uma correção não traz mudança nem evidência nova (agent_settled). Não há comparação de texto: achado novo sempre volta.
  function sendBack(from: string, summary: string, detail: string) {
    findings = `${from}: ${summary}`;
    if (fixes >= MAX_FIXES) { concluded = true; say(stopReport(`limite de ${MAX_FIXES} correções`)); return; }
    fixes++;
    awaitingFix = true;
    say(`${from} reprovou: ${summary.replace(/[\r\n]+/g, " ")}. Voltando para correção (${fixes}/${MAX_FIXES}).`);
    pi.sendUserMessage(`${from} reprovou a entrega. Corrija só o problema grave abaixo, sem mudar comportamento que o pedido não pede. Se a correção exigir isso ou ampliar o escopo, não faça: explique.\n\n${detail}`, { deliverAs: "followUp" });
  }

  // O Jev lê a mudança real: diff que não faz o pedido volta antes de gastar os revisores.
  async function gate(changes: Changes, signal: AbortSignal, cwd: string, ctx: any) {
    lastFiles = changes.files;
    const history = registro(cwd);
    const jev = await deps.assess(request, changes.diff, signal, { ...evidence(), ...(history ? { history } : {}) });
    if (signal.aborted) return null;
    if (jev.met !== null && jev.met < MET_NO) {
      const gap = jev.gap && jev.gap !== "none" ? jev.gap : "unverified";
      const summary = `${GAPS[gap]} · nota ${jev.met.toFixed(2)}`;
      next = NEXT_STEP[gap];
      // Decisão do responsável ou impedimento externo não se corrigem pelo agente: devolver só gasta rodadas.
      if (gap === "decision" || gap === "external") { await handOver(summary, changes, cwd, ctx, signal); return null; }
      const failed = failureNote(observations);
      registrar(cwd, { kind: "jev", source: "pipeline", verdict: "CONTINUE", reason: `Jev: ${summary}`, met: jev.met });
      sendBack("Jev", summary, [`Motivo: ${GAPS[gap]}.`, ...(failed ? [`Ferramentas com falha nesta sessão: ${failed}. Se for verificação, corrija a causa e rode de novo sem pipe (\`| tail\`), para o código de saída valer.`] : []),
        `Compare o pedido com as mudanças e resultados observados, sem criar alterações artificiais.`, `Pedido:\n${request}`].join("\n\n"));
      return null;
    }
    return jev;
  }

  async function ask(stage: Stage, changes: Changes, cwd: string, signal: AbortSignal) {
    const prompt = [stage.task, `Pedido original:\n${request}`, `Relato de quem implementou:\n${report.slice(0, 4_000)}`,
      `Evidência observada (não execute operações destrutivas nem repita deploy/limpeza):\n${redact(JSON.stringify(observations))}`, `Avalie o resultado solicitado, não exija diff para tarefa operacional ou somente leitura.`, `Arquivos alterados: ${changes.files.join(", ")}`, `Mudança:\n${changes.diff}${changes.truncated ? "\n[diff cortado: leia os arquivos]" : ""}`,
      "Não faça commit nem push. Capturas e arquivos temporários vão para fora do projeto (/tmp). Reprove só por dano concreto que esta mudança introduziu: pedido não atendido, algo que parou de funcionar, tela inutilizável ou falha explorável/perda de dados. O que já existia antes, endurecimento extra, estilo e sugestões não reprovam.",
      "Termine com duas linhas: `RESUMO: <o principal em uma frase>` e, por último, exatamente REVIEW_RESULT: PASS ou REVIEW_RESULT: FAIL."].join("\n\n");
    let output = await deps.runStage(stage, prompt, cwd, signal);
    // Resposta sem veredito é falha do modelo, não do código: uma segunda tentativa.
    if (!signal.aborted && !verdictLine(output)) output = await deps.runStage(stage, prompt, cwd, signal);
    return { stage, output, verdict: verdictLine(output) };
  }

  // Roda as etapas juntas. Reprovação só devolve se o Jev vir dano concreto (ou não responder); senão vira aviso.
  // Antes de devolver a decisão a você, quem só lê olha o que já mudou, como aviso: mudança fora do escopo não passa sem revisão.
  async function handOver(summary: string, changes: Changes, cwd: string, ctx: any, signal: AbortSignal) {
    findings = `Jev: ${summary}`;
    registrar(cwd, { kind: "jev", source: "pipeline", verdict: "ESCALATE", reason: `aguardando você: ${summary}` });
    if (changes.files.some((f) => !DOC.test(f))) {
      const need = needs(request, changes, 0);
      await runStages(readers(need.sec, need.ui), changes, cwd, signal, ctx, new Map(), true);
      if (signal.aborted) return;
    }
    concluded = true;
    say(stopReport("o que falta não é correção do agente", true));
  }

  /** `advisory`: só registra o resultado de cada estágio para o relatório; nada volta ao agente nem encerra. */
  async function runStages(stages: Stage[], changes: Changes, cwd: string, signal: AbortSignal, ctx: any, warnings: Map<string, string>, advisory = false): Promise<boolean> {
    if (!stages.length) return true;
    ctx.ui.setStatus("pipeline", `${stages.map((s) => s.label).join(" + ")}…`);
    const results = await Promise.all(stages.map((stage) => ask(stage, changes, cwd, signal)));
    if (signal.aborted) return false;
    const blocking: typeof results = [];
    let unfinished = "";
    const summaryOf = (output: string) => (output.match(/^\W*RESUMO:\s*(.+)$/m)?.[1] ?? output.trim().split("\n")[0] ?? "").slice(0, 240);
    for (const r of results) {
      if (!r.verdict) { unfinished = r.stage.label; stageNotes.set(r.stage.id, `${r.stage.label} sem veredito`); continue; }
      if (r.verdict === "PASS") { stageNotes.set(r.stage.id, `${r.stage.label} aprovou`); say(`✔ ${r.stage.label} aprovou.`); continue; }
      if (advisory) { stageNotes.set(r.stage.id, `${r.stage.label} reprovou (aviso): ${summaryOf(r.output).slice(0, 120)}`); continue; }
      const score = await deps.harm(r.output, changes.diff, signal);
      if (signal.aborted) return false;
      if (score === null || score >= HARM_YES) { blocking.push(r); stageNotes.set(r.stage.id, `${r.stage.label} reprovou`); }
      else {
        stageNotes.set(r.stage.id, `${r.stage.label} fez ressalva`);
        warnings.set(r.stage.id, `${r.stage.label}: ${summaryOf(r.output)}`);
        say(`• ${r.stage.label} fez ressalva sem gravidade; segue como aviso.`);
      }
    }
    if (advisory) return true;
    if (blocking.length) {
      const from = blocking.map((r) => r.stage.label).join(" e "), summary = blocking.map((r) => summaryOf(r.output)).join(" | ");
      next = "tratar o achado da revisão ou decidir se aceita o risco";
      registrar(cwd, { kind: "jev", source: "pipeline", verdict: "CONTINUE", reason: `${from}: ${summary}` });
      sendBack(from, summary, blocking.map((r) => `## ${r.stage.label}\n${r.output}`).join("\n\n"));
      return false;
    }
    if (unfinished) {
      // Sem veredito é falha do modelo ou do provedor, não do código: relatório curto já na primeira vez; segue pendente.
      findings = `${unfinished}: sem veredito`;
      next = "a revisão é refeita na próxima mensagem; se repetir, trocar o perfil de revisão (limite ou falha do provedor)";
      say(stopReport(`${unfinished} não concluiu (sem veredito); segue pendente`));
      return false;
    }
    return true;
  }

  function councilTask(changes: Changes, why: string) {
    return [`Revisão independente (${why}). Reprove só por dano concreto que esta mudança introduziu: falha de segurança, autorização ou isolamento de tenant, perda ou exposição de dados, ou o pedido não atendido. Estilo, endurecimento extra e o que já existia não reprovam.`,
      `Pedido original:\n${request.slice(0, 4_000)}`, `Arquivos alterados: ${changes.files.join(", ")}`,
      `Mudança:\n${changes.diff}${changes.truncated ? "\n[diff cortado: leia os arquivos]" : ""}`].join("\n\n");
  }

  /** Aplica o resultado do conselho: "pass" segue; "blocked" voltou ao agente; "pending" sem quórum ou erro (nunca aprova). */
  async function applyCouncil(r: CouncilResult, changes: Changes, cwd: string, signal: AbortSignal, warnings: Map<string, string>, why: string): Promise<"pass" | "blocked" | "pending"> {
    const head = r.text.split("\n")[0];
    const count = head.match(/\d+ de \d+/)?.[0] ?? "";
    if (r.verdict === "PASS") { stageNotes.set("council", `Conselho aprovou (${count})`); say(`✔ Conselho aprovou (${count}).`); return "pass"; }
    if (r.verdict === "FAIL") {
      const failing = r.text.split("\n").filter((l) => /^- \w+: FAIL — /.test(l)).map((l) => l.slice(2)).join(" | ") || head;
      const score = await deps.harm(r.text, changes.diff, signal);
      if (signal.aborted) return "pending";
      if (score === null || score >= HARM_YES) {
        stageNotes.set("council", "Conselho reprovou");
        next = "tratar o achado do conselho ou decidir se aceita o risco";
        registrar(cwd, { kind: "jev", source: "pipeline", verdict: "CONTINUE", reason: `Conselho: ${failing}` });
        sendBack("Conselho", failing, r.text);
        return "blocked";
      }
      stageNotes.set("council", "Conselho fez ressalva");
      warnings.set("council", `Conselho: ${failing.slice(0, 240)}`);
      say("• Conselho fez ressalva sem gravidade; segue como aviso.");
      return "pass";
    }
    stageNotes.set("council", r.verdict === "SEM_QUORUM" ? `Conselho sem quórum (${count})` : "Conselho falhou");
    findings = `Conselho: ${r.verdict === "SEM_QUORUM" ? head : r.text}`;
    next = "ver o motivo de cada membro (login, cota, tempo) em .jev/council e pedir de novo; JEV_COUNCIL=0 desliga";
    registrar(cwd, { kind: "jev", source: "pipeline", verdict: "UNVERIFIED", reason: `${why}: conselho sem quórum` });
    say(stopReport(`${why}: o conselho não teve quórum; segue pendente`));
    return "pending";
  }

  async function verify(ctx: any, signal: AbortSignal) {
    const cwd = resolve(ctx.cwd);
    stageNotes.clear();
    awaitingFix = false;
    let changes = changesIn(cwd);
    ctx.ui.setStatus("pipeline", "Jev…");
    let jev = await gate(changes, signal, cwd, ctx);
    if (!jev) return;
    const need = needs(request, changes, jev.risk);
    const before = state(cwd), warnings = new Map<string, string>();
    // Quem só lê roda em paralelo; o QA escreve testes e por isso vem depois. Mudança claramente sensível: o conselho
    // revisa junto e assume o papel do revisor de segurança.
    let councilRan = needsCouncil(request, changes);
    if (councilRan) ctx.ui.setStatus("pipeline", "Review + Conselho…");
    const [readersOk, councilResult] = await Promise.all([
      runStages(readers(need.sec && !councilRan, need.ui), changes, cwd, signal, ctx, warnings),
      councilRan ? deps.council(councilTask(changes, "mudança sensível"), cwd, signal) : Promise.resolve(null),
    ]);
    if (!readersOk || signal.aborted) return;
    if (councilResult && await applyCouncil(councilResult, changes, cwd, signal, warnings, "mudança sensível") !== "pass") return;
    if (need.qa && !await runStages([STAGES.qa], changes, cwd, signal, ctx, warnings)) return;
    // Arquivos mudaram durante a verificação: o diff final passa de novo. Só testes novos pedem apenas a review.
    let final = state(cwd);
    let sec = need.sec, ui = need.ui;
    if (final !== before) {
      say("Arquivos mudaram durante a verificação; reavaliando o diff final.");
      const verified = changes.diff;
      changes = changesIn(cwd);
      if (!(jev = await gate(changes, signal, cwd, ctx))) return;
      const again = needs(request, changes, jev.risk);
      sec ||= again.sec;
      ui ||= again.ui;
      const product = (diff: string) => diff.split(/^(?=diff --git )/m).filter((part) => !TEST.test(part.split("\n")[0])).join("");
      const onlyTests = !changes.truncated && product(changes.diff) === product(verified);
      if (!await runStages(onlyTests ? [STAGES.review] : readers(sec, ui), changes, cwd, signal, ctx, warnings)) return;
      if (state(cwd) !== final) { say("⚠ Os arquivos continuam mudando durante a revisão. Não aprovado; segue pendente."); return; }
      final = state(cwd);
    }
    // Jev em dúvida numa mudança de código: o conselho desempata antes de concluir (se ainda não rodou nesta verificação).
    const doubt = jev.met !== null && jev.met >= MET_NO && jev.met < MET_YES;
    let councilBreaksTie = false;
    if (doubt && !councilRan && changes.files.some((f) => !DOC.test(f)) && process.env.JEV_COUNCIL !== "0" && !process.env.TEAM_DELEGATE_ACTIVE) {
      ctx.ui.setStatus("pipeline", "Conselho (Jev em dúvida)…");
      const r = await deps.council(councilTask(changes, "o Jev ficou em dúvida"), cwd, signal);
      if (signal.aborted) return;
      if (await applyCouncil(r, changes, cwd, signal, warnings, "Jev em dúvida") !== "pass") return;
      councilRan = true; councilBreaksTie = stageNotes.get("council")?.startsWith("Conselho aprovou") ?? false;
    }
    concluded = true;
    const ran = ["review", ...(sec && !councilRan ? ["segurança"] : []), ...(councilRan ? ["conselho"] : []), ...(ui ? ["tela"] : []), ...(need.qa ? ["QA"] : [])].join(", ");
    const approved = `${ran} ${ran.includes(",") ? "aprovaram" : "aprovou"}`;
    const skipped = [...(sec || councilRan ? [] : ["segurança"]), ...(need.qa ? [] : ["QA"])];
    const note = (skipped.length ? ` Não se aplicou: ${skipped.join(" e ")}.` : "") + (warnings.size ? `\nAvisos (não bloquearam, você decide):\n- ${[...warnings.values()].join("\n- ")}` : "");
    if (jev.met !== null && jev.met >= MET_YES && !changes.truncated) {
      registrar(cwd, { kind: "jev", source: "pipeline", verdict: "ACCEPT", reason: approved, met: jev.met });
      return say(`✔ Concluído: ${approved} e o Jev confirmou o resultado (${jev.met.toFixed(2)}).${note}`);
    }
    if (councilBreaksTie && jev.met !== null) {
      registrar(cwd, { kind: "jev", source: "pipeline", verdict: "ACCEPT", reason: `Jev em dúvida (${jev.met.toFixed(2)}); conselho aprovou`, met: jev.met });
      return say(`✔ Concluído: ${approved}; o Jev ficou em dúvida (${jev.met.toFixed(2)}) e o conselho desempatou.${note}`);
    }
    const why = jev.met === null ? "indisponível" : changes.truncated ? "o diff não coube inteiro" : `em dúvida (${jev.met.toFixed(2)})`;
    registrar(cwd, { kind: "jev", source: "pipeline", verdict: "UNVERIFIED", reason: `sem validação do Jev (${why})`, met: jev.met });
    say(`⚠ Concluído sem validação do Jev (${why}). ${approved}.${note}`);
  }
}
