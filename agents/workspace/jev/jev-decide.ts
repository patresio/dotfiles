// CLI da camada de decisão do JEV (ver decision-layer.ts).
//
//   jev-decide status                      modos efetivos, kill switch, estado
//   jev-decide route   < pedido            tarefa + skill (uma chamada ao JEV)
//   jev-decide hook    < json do hook      adaptador UserPromptSubmit do Claude Code
//   jev-decide outcome <id> <accepted|rejected|rework> [nota]
//   jev-decide report                      chamadas × decisões aplicadas
//   jev-decide kill on|off                 liga/desliga o kill switch (arquivo KILL)
//   jev-decide audit-docs --repo DIR [--limit N] [--task TEXTO] [--top N]
//   jev-decide baseline [--days N]
//   jev-decide deliver [--session ID] [--repo DIR] [--base REF] [--json]   avalia a entrega; sai 0 accept | 1 incomplete | 2 review_required
//   jev-decide review [--repo DIR] [--base REF]       mostra os recibos de revisão (emitidos pelo team-delegate) e se cobrem o diff atual
//   jev-decide evidence [--session ID] --cmd "<teste/lint/build>" [--repo DIR] [--timeout S]   executa e registra a evidência (amarrada ao diff)
//   jev-decide diagnose [--session ID] [--repo DIR]  diagnóstico por critério, somente leitura, sem alterar o gate
//   jev-decide pending [--repo DIR] [--all]                      entregas que terminaram sem aceite
//   jev-decide enroll DIR [--profile NOME]                      ativa o perfil global no repositório (overlay em projects)
//   jev-decide retrieve --task TEXTO [--repo DIR] [--strategy det|jev] [--session ID] [--json]
//   jev-decide retrieve --path docs/x.md [--repo DIR]          documento inteiro (recuperação integral)
//   jev-decide retrieve --task TEXTO --full                    todos os candidatos, sem seleção
import { randomUUID } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";

import { baseline } from "./baseline.ts";
import { localProjectsPath,
  DEFAULT_CONFIG_PATH,
  DecisionLayer,
  POINTS,
  buildReport,
  decideRoute,
  killed,
  loadConfig,
  readEvents,
  realDeps,
  redact,
  resolvePoint,
  sha256,
} from "./decision-layer.ts";
import { auditInconsistencies, auditRelevance } from "./doc-audit.ts";
import { commitDelivered, retrieve, retrieveFull, retrievalScopeId, type Strategy } from "./context-retrieval.ts";
import { contractTable } from "./contracts.ts";
import { diagnoseCompletion } from "./completion-diagnostic.ts";
import { runEval } from "./eval.ts";
import { handleHook } from "./hook.ts";
import { currentSession, isEvidenceCommand, loadState, observe, saveState } from "./taskstate.ts";
import { readCheckpoint, writeCheckpoint } from "../pi/extensions/continuity.ts";
import { defaultRunner, factIsAuthentic, signFact, verifyBaseline, verifyMerge, verifyPush, type RemoteFact } from "./obligations.ts";
import { clearPending, collectChanges, deliveryInput, evaluateDelivery, gitTop, listPending, recordPending } from "./delivery.ts";
import { allReceipts, issueReceipt } from "./receipts.ts";
import { realpathSync } from "node:fs";
import { arg, discoverSkills } from "./shared.ts";

const MIN_PROMPT_LENGTH = 16;
const MAX_SKILLS = 48;
const out = (v: unknown) => console.log(JSON.stringify(v, null, 2));
const HELP = `jev-decide — demanda, evidência, revisão e entrega

Uso: jev-decide <comando> [opções]

Comandos:
  status       modos efetivos, kill switch e estado
  route        classificar uma solicitação recebida por stdin
  task         registrar ou atualizar a demanda atual
  evidence     executar e registrar uma verificação (--criterion N,M vincula a critérios)
  suspend      suspender a continuação automática de uma demanda (preserva tudo; não aceita nem cancela)
  resume       retomar a continuação (reavalia a elegibilidade; não força nada)
  verify-remote  observar o remoto e registrar fato tipado de push|merge|baseline
  diagnose     diagnóstico somente leitura da conclusão por critério
  deliver      avaliar a entrega e atualizar pendências
  review       consultar recibos que cobrem o diff
  pending      listar entregas pendentes
  retrieve     recuperar contexto da documentação
  enroll       habilitar o perfil de um repositório
  help         mostrar esta ajuda

Use "jev-decide <comando> --help" para ver a sintaxe do comando.`;

function commandHelp(command?: string): string {
  switch (command) {
    case "deliver": return `Uso: jev-decide deliver [--session ID] [--repo DIR] [--base REF] [--json]\nAvalia critérios, escopo, evidências e revisão para o diff atual.`;
    case "diagnose": return `Uso: jev-decide diagnose [--session ID] [--repo DIR]\nDiagnóstico somente leitura da conclusão por critério.`;
    case "evidence": return `Uso: jev-decide evidence [--session ID] --cmd "<teste/lint/build>" [--repo DIR] [--timeout SEGUNDOS]\nExecuta uma verificação reconhecida e vincula o resultado ao diff.`;
    case "task": return `Uso: jev-decide task [--new | --session ID] --goal "..." --accept "critério 1;critério 2" [--scope "caminhos"] [--repo DIR]\nRegistra ou atualiza a demanda identificada.`;
    case "review": return `Uso: jev-decide review [--repo DIR] [--base REF]\nConsulta recibos de revisão que cobrem o diff atual.`;
    case "pending": return `Uso: jev-decide pending [--repo DIR] [--all]\nLista entregas pendentes.`;
    default: return HELP;
  }
}

function validateOptions(args: string[], valueOptions: string[], flagOptions: string[]): string | null {
  const values = new Set(valueOptions);
  const flags = new Set(flagOptions);
  for (let i = 0; i < args.length; i += 1) {
    const option = args[i];
    if (!option.startsWith("-")) return `argumento posicional inesperado: ${option}`;
    if (flags.has(option)) continue;
    if (!values.has(option)) return `argumento inválido: ${option}`;
    if (!args[i + 1] || args[i + 1].startsWith("-")) return `falta valor para ${option}`;
    i += 1;
  }
  return null;
}

function validateHelpArguments(cmd: string | undefined, args: string[]): string | null {
  const clean = args.filter((arg) => arg !== "--help" && arg !== "-h");
  if (cmd === "task") return validateOptions(clean, ["--session", "--repo", "--goal", "--accept", "--scope", "--constraints"], ["--new"]);
  if (cmd === "diagnose") return validateOptions(clean, ["--session", "--repo"], []);
  if (cmd === "deliver") return validateOptions(clean, ["--session", "--repo", "--base"], ["--json"]);
  if (cmd === "evidence") return validateOptions(clean, ["--session", "--repo", "--cmd", "--timeout"], []);
  return null;
}

function skillsCatalog() {
  const dirs = (process.env.JEV_CONSULT_SKILL_DIRS ?? join(homedir(), ".claude/skills")).split(":");
  return discoverSkills(dirs, MAX_SKILLS);
}

function sessionId(rest: string[], stateDir: string, repo: string): string {
  const id = arg("--session", rest) ?? (process.env.PI_WORKSPACE_TASK_ID || process.env.JEV_TASK_ID || process.env.CODEX_THREAD_ID || currentSession(stateDir, gitTop(repo)));
  if (!id) { const error = new Error("Sessão ausente ou ambígua: informe --session ID (ou JEV_TASK_ID); para nova demanda use task --new."); error.name = "SessionIdentityError"; throw error; }
  return id;
}

async function main(): Promise<number> {
  const [cmd, ...rest] = process.argv.slice(2);
  // Ajuda é resolvida antes de carregar configuração, estado ou qualquer dependência mutável.
  if (cmd === "help" || cmd === "--help" || cmd === "-h" || rest.includes("--help") || rest.includes("-h")) {
    const invalid = cmd === "help" ? null : validateHelpArguments(cmd, rest);
    if (invalid) { console.error(`jev-decide ${cmd}: ${invalid}`); return 2; }
    const topic = cmd === "help" ? rest[0] : cmd?.startsWith("-") ? undefined : cmd;
    console.log(commandHelp(topic));
    return 0;
  }
  const config = loadConfig();

  if (cmd === "status") {
    out({
      killed: killed(config),
      projectMatched: config.projectMatched,
      requireCriteria: config.requireCriteria,
      allowActive: config.allowActive,
      stateDir: config.stateDir,
      points: Object.fromEntries(POINTS.map((p) => [p, resolvePoint(config, p)])),
    });
    return 0;
  }

  if (cmd === "kill") {
    mkdirSync(config.stateDir, { recursive: true, mode: 0o700 });
    const f = join(config.stateDir, "KILL");
    if (rest[0] === "on") writeFileSync(f, new Date().toISOString());
    else if (rest[0] === "off") rmSync(f, { force: true });
    out({ killed: killed(config), file: f, exists: existsSync(f) });
    return 0;
  }

  if (cmd === "report") {
    out(buildReport(readEvents(config.stateDir)));
    return 0;
  }

  if (cmd === "outcome") {
    const [id, result, ...note] = rest;
    if (!id || !["accepted", "rejected", "rework", "unknown"].includes(result)) {
      console.error("uso: jev-decide outcome <decisionId> <accepted|rejected|rework|unknown> [nota]");
      return 2;
    }
    new DecisionLayer(config, null as any).recordOutcome(id, result as any, note.join(" ") || undefined);
    out({ ok: true });
    return 0;
  }

  if (cmd === "baseline") {
    const days = arg("--days", rest) ? Number(arg("--days", rest)) : undefined;
    out(await baseline({ stateDir: config.stateDir, sinceDays: days }));
    return 0;
  }

  if (cmd === "hook") {
    // Fail-open: qualquer problema aqui sai em silêncio, sem bloquear o agente.
    let raw: any;
    try {
      raw = JSON.parse(readFileSync(0, "utf8"));
    } catch {
      return 0;
    }
    const hookConfig = loadConfig(undefined, String(raw?.cwd ?? process.cwd()));
    // Hooks de usuário valem para todos os projetos; só atua onde há overlay (sem overlay: nada é enviado ao JEV).
    if (!hookConfig.projectMatched && process.env.JEV_HOOK_ALL_PROJECTS !== "1") return 0;
    let layer: DecisionLayer | null = null;
    const getLayer = async () => (layer ??= new DecisionLayer(hookConfig, await realDeps()));
    const result = await handleHook(raw, hookConfig, getLayer);
    if (result) console.log(JSON.stringify(result));
    return 0;
  }

  if (cmd === "route") {
    const prompt = readFileSync(0, "utf8").trim();
    if (prompt.length < MIN_PROMPT_LENGTH) {
      out({ ok: false, reason: "prompt-curto", minLength: MIN_PROMPT_LENGTH });
      return 0;
    }
    const layer = new DecisionLayer(config, await realDeps());
    out(await decideRoute(layer, prompt, skillsCatalog()));
    return 0;
  }

  if (cmd === "contracts") {
    out(contractTable());
    return 0;
  }

  if (cmd === "task") {
    // jev-decide task --session ID --goal "..." --accept "a;b" --scope "p1,p2"
    const invalid = validateOptions(rest, ["--session", "--repo", "--goal", "--accept", "--scope", "--constraints"], ["--new"]);
    if (invalid) { console.error(`jev-decide task: ${invalid}`); return 2; }
    if (rest.includes("--new") && rest.includes("--session")) {
      console.error("jev-decide task: --new e --session são incompatíveis; escolha a identidade explicitamente");
      return 2;
    }
    const cfg0 = loadConfig(undefined, process.cwd());
    const sid = rest.includes("--new") ? `task-${randomUUID()}` : sessionId(rest, cfg0.stateDir, arg("--repo", rest) ?? process.cwd());
    if (!sid) {
      console.error("jev-decide task: nenhuma sessão ativa neste repositório (o hook registra no 1º prompt); use --session ID");
      return 2;
    }
    const st = loadState(cfg0.stateDir, sid, gitTop(arg("--repo", rest) ?? process.cwd()));
    if (st.registeredAt && st.goal && arg("--goal", rest) && st.goal !== arg("--goal", rest)) throw new Error("Esta sessão já tem uma demanda; use task --new e preserve o ID retornado.");
    // HEAD de partida da demanda (o gate mede o diff desde aqui, inclusive o que for commitado depois).
    if (!st.baseSha) {
      try {
        st.baseSha = execFileSync("git", ["-C", arg("--repo", rest) ?? process.cwd(), "rev-parse", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || undefined;
      } catch {
        // sem git: sem base
      }
    }
    if (st.registeredAt && [
      ["--accept", st.acceptance, ";"], ["--scope", st.scope, ","], ["--constraints", st.constraints, ";"],
    ].some(([flag, values, separator]) => {
      const supplied = arg(flag as string, rest);
      return supplied !== undefined && JSON.stringify(supplied.split(separator as string).map((v) => v.trim()).filter(Boolean)) !== JSON.stringify(values);
    })) st.editSeq += 1; // novos critérios/escopo invalidam evidência anterior sem apagá-la
    st.registeredAt ??= new Date().toISOString();
    const g = arg("--goal", rest);
    if (g) st.goal = g;
    const acc = arg("--accept", rest);
    if (acc) st.acceptance = acc.split(";").map((x) => x.trim()).filter(Boolean);
    const sc = arg("--scope", rest);
    if (sc) st.scope = sc.split(",").map((x) => x.trim()).filter(Boolean);
    const cons = arg("--constraints", rest);
    if (cons) st.constraints = cons.split(";").map((x) => x.trim()).filter(Boolean);
    if (!saveState(cfg0.stateDir, st)) throw new Error("Não foi possível persistir a demanda; entrega pendente.");
    out({ sessionId: sid, goal: st.goal, acceptance: st.acceptance, scope: st.scope, constraints: st.constraints, evidence: st.evidence.length, interventions: st.interventions });
    return 0;
  }

  if (cmd === "diagnose") {
    const invalid = validateOptions(rest, ["--session", "--repo"], []);
    if (invalid) { console.error(`jev-decide diagnose: ${invalid}`); return 2; }
    const repo = arg("--repo", rest) ?? process.cwd();
    const cfg = loadConfig(undefined, repo);
    const sid = sessionId(rest, cfg.stateDir, repo);
    const repoKey = gitTop(repo);
    const state = loadState(cfg.stateDir, sid, repoKey);
    if (!state.registeredAt) {
      console.error("jev-decide diagnose: demanda ausente nesta sessão e worktree; nenhum julgamento foi executado");
      return 2;
    }
    const changes = collectChanges(repo, { base: state.baseSha });
    const layer = new DecisionLayer(cfg, await realDeps());
    layer.sessionId = sid;
    layer.agent = process.env.PI_WORKSPACE_TASK_ID ? "pi" : process.env.CODEX_THREAD_ID ? "codex" : process.env.CLAUDE_SESSION_ID ? "claude" : "cli";
    const result = await diagnoseCompletion(layer, { ...deliveryInput(state), diffHash: changes.diffHash, requireCriteria: cfg.requireCriteria, changes: changes.files });
    out(result);
    return 0;
  }

  if (cmd === "deliver") {
    // Veredito da entrega a partir do estado da sessão (critérios, escopo, evidências, revisões) e do diff atual.
    const invalid = validateOptions(rest, ["--session", "--repo", "--base", "--phase"], ["--json"]);
    if (invalid) { console.error(`jev-decide deliver: ${invalid}`); return 2; }
    const phaseArg = arg("--phase", rest) ?? "final";
    if (!["publish", "final"].includes(phaseArg)) { console.error("jev-decide deliver: --phase aceita publish|final"); return 2; }
    const repo = arg("--repo", rest) ?? process.cwd();
    const cfg = loadConfig(undefined, repo);
    const sid = sessionId(rest, cfg.stateDir, repo);
    const st = loadState(cfg.stateDir, sid, gitTop(repo));
    if (!st.registeredAt || !st.goal) {
      console.error("jev-decide deliver: demanda ausente nesta sessão e worktree; informe a identidade correta ou registre a demanda antes da entrega");
      return 2;
    }
    const layer = new DecisionLayer(cfg, await realDeps());
    layer.sessionId = sid;
    layer.agent = "cli";
    const changes = collectChanges(repo, { base: arg("--base", rest) ?? st.baseSha });
    const root = gitTop(repo);
    const r = await evaluateDelivery(layer, deliveryInput(st), changes, { stateDir: cfg.stateDir, root, requireCriteria: cfg.requireCriteria, phase: phaseArg as "publish" | "final" });
    // Só o aceite FINAL limpa a pendência (a autorização de publicação não é entrega); qualquer outro veredito a registra.
    if (r.deliveryAccepted) clearPending(cfg.stateDir, root, sid, r.changes.diffHash);
    else if (r.verdict === "accept") { /* publicação autorizada; entrega ainda pendente de fatos pós-publicação */ }
    else recordPending(cfg.stateDir, { sessionId: sid, repo: root, verdict: r.verdict, reasons: r.reasons, at: new Date().toISOString(), diffHash: r.changes.diffHash, goal: st.goal, via: "deliver" });
    layer.emit({ event: "delivery", phase: r.phase, verdict: r.verdict, reasons: r.reasons, advisories: r.advisories, diffClass: r.diffClass, review: r.review, changes: r.changes, decisions: r.decisions, action: `exit-${r.exitCode}`, via: "cli" });
    out(r);
    return r.exitCode;
  }

  if (cmd === "receipt") {
    // INTERNO: chamado pelo team-delegate ao fim de uma revisão bem-sucedida. Só emite recibo se a execução veio de
    // `team-delegate <agente> review` (variável TEAM_DELEGATE_ACTIVE) e deixou artefatos coerentes.
    const agent = arg("--agent", rest) ?? "";
    const cwd = arg("--cwd", rest) ?? process.cwd();
    const scope = arg("--scope", rest) ?? "";
    const base = scope === "base" ? (arg("--base", rest) ?? "") : "HEAD";
    if (process.env.TEAM_DELEGATE_ACTIVE !== `${agent}/review`) {
      console.error("jev-decide receipt: só o team-delegate (review) emite recibo");
      return 2;
    }
    const cfg = loadConfig(undefined, cwd);
    const root = gitTop(cwd);
    // `--base` revisa só o que foi commitado: com alterações não commitadas, o diff do gate não é o que foi revisado.
    if (scope === "base" && execFileSync("git", ["-C", root, "status", "--porcelain", "--untracked-files=all"], { encoding: "utf8" }).trim()) {
      console.error("jev-decide receipt: sem recibo (a revisão --base cobre só commits e a árvore tem alterações não commitadas)");
      return 1;
    }
    const changes = collectChanges(root, { base: scope === "base" ? base : undefined });
    const { diffHash } = changes;
    const r = issueReceipt(cfg.stateDir, { agent, repo: root, base: changes.base, scope, diffHash, rc: Number(arg("--rc", rest) ?? 1), runDir: arg("--run-dir", rest) ?? "" });
    if (!r.ok) {
      console.error(`jev-decide receipt: sem recibo (${r.reason})`);
      return 1;
    }
    new DecisionLayer(cfg, null as any).emit({ event: "review_receipt", agent, repo: sha256(root).slice(0, 12), base: changes.base, scope, diffHash, receipt: r.receipt.id });
    out({ receipt: r.receipt.id, agent, diffHash, base: changes.base, scope });
    return 0;
  }

  if (cmd === "review") {
    // Autodeclaração não é revisão. Mostra os recibos que cobrem (ou não) o diff atual.
    const repo = gitTop(arg("--repo", rest) ?? process.cwd());
    const cfg = loadConfig(undefined, repo);
    const base = arg("--base", rest);
    const { diffHash } = collectChanges(repo, { base });
    out({ repo, base: base ?? "HEAD", diffHash, receipts: allReceipts(cfg.stateDir, repo).map((r) => ({ id: r.id, agent: r.agent, scope: r.scope, base: r.base, valid: r.valid, coversCurrentDiff: r.valid && r.diffHash === diffHash && r.base === (base ?? "HEAD") })), how: "team-delegate <codex|grok> review --uncommitted (ou --base REF) emite o recibo" });
    return 0;
  }

  if (cmd === "suspend" || cmd === "resume") {
    // Suspende (ou retoma) a continuação automática de UMA demanda, pelo mesmo checkpoint que a extensão usa. A demanda, os
    // critérios, a evidência e os recibos ficam intactos; suspender NÃO é aceitar nem cancelar. Retomar reavalia: não força nada.
    const invalid = validateOptions(rest, ["--session", "--repo", "--reason", "--unblock"], []);
    if (invalid) { console.error(`jev-decide ${cmd}: ${invalid}`); return 2; }
    const repo = gitTop(arg("--repo", rest) ?? process.cwd());
    const cfg = loadConfig(undefined, repo);
    const sid = sessionId(rest, cfg.stateDir, repo);
    const cp = readCheckpoint(cfg.stateDir, sid, repo);
    if (!cp) { console.error(`jev-decide ${cmd}: sem checkpoint de continuidade para esta demanda e worktree`); return 2; }
    if (cmd === "suspend") {
      const reason = (arg("--reason", rest) ?? "").trim();
      if (!reason) { console.error('jev-decide suspend: informe --reason "causa" (e --unblock "condição para retomar")'); return 2; }
      cp.executionState = "BLOCKED";
      cp.stopReason = "EXTERNAL_BLOCKER"; cp.stopDetail = reason.slice(0, 300); cp.stoppedAt = Date.now();
      cp.blockers = [`EXTERNAL_BLOCKER: ${cp.stopDetail}`];
      const unblock = (arg("--unblock", rest) ?? "").trim();
      if (unblock) cp.unblockCondition = unblock.slice(0, 300);
    } else {
      if (cp.executionState === "ACCEPTED") { out({ ok: true, state: "ACCEPTED", note: "demanda já aceita" }); return 0; }
      cp.executionState = "RUNNING"; cp.blockerRepeats = 0; cp.noProgressCount = 0;
      delete cp.stopReason; delete cp.stopDetail; delete cp.stoppedAt; delete cp.unblockCondition; cp.blockers = [];
    }
    writeCheckpoint(cfg.stateDir, cp);
    out({ ok: true, taskId: sid, state: cp.executionState, stopReason: cp.stopReason ?? null, unblockCondition: cp.unblockCondition ?? null, preserved: { acceptance: cp.acceptance.length, evidence: cp.evidence.length } });
    return 0;
  }

  if (cmd === "verify-remote") {
    // Observa o remoto e grava um FATO tipado (push | merge | baseline) amarrado ao commit candidato desta demanda.
    // É a única prova aceita desses critérios: teste local verde nunca os satisfaz. Só lê o remoto (ls-remote, fetch, gh pr view).
    const invalid = validateOptions(rest, ["--session", "--repo", "--kind", "--branch", "--target", "--pr", "--remote"], []);
    if (invalid) { console.error(`jev-decide verify-remote: ${invalid}`); return 2; }
    const repo = gitTop(arg("--repo", rest) ?? process.cwd());
    const cfg = loadConfig(undefined, repo);
    const sid = sessionId(rest, cfg.stateDir, repo);
    const st = loadState(cfg.stateDir, sid, repo);
    if (!st.registeredAt || !st.goal) { console.error("jev-decide verify-remote: demanda ausente nesta sessão e worktree"); return 2; }
    const kind = arg("--kind", rest);
    const remote = arg("--remote", rest);
    const facts = (st.remoteFacts ?? []).filter((f: RemoteFact) => factIsAuthentic(cfg.stateDir, f));
    const run = defaultRunner;
    let result;
    if (kind === "push") {
      const branch = arg("--branch", rest) ?? run("git", ["-C", repo, "branch", "--show-current"], repo).stdout.trim();
      if (!branch) { console.error("jev-decide verify-remote: informe --branch (HEAD destacado)"); return 2; }
      result = verifyPush(run, repo, sid, { remote, branch });
    } else if (kind === "merge") {
      const pr = Number(arg("--pr", rest)); const target = arg("--target", rest);
      if (!Number.isSafeInteger(pr) || pr <= 0 || !target) { console.error("jev-decide verify-remote --kind merge: informe --pr N e --target BRANCH"); return 2; }
      result = verifyMerge(run, repo, sid, { pr, target, remote, pushed: facts });
    } else if (kind === "baseline") {
      const target = arg("--target", rest);
      if (!target) { console.error("jev-decide verify-remote --kind baseline: informe --target BRANCH"); return 2; }
      result = verifyBaseline(run, repo, sid, { target, remote, merged: facts });
    } else { console.error("jev-decide verify-remote: --kind push|merge|baseline"); return 2; }
    if (!result.ok) { out({ ok: false, kind, reason: result.reason }); return 1; }
    // Mesmo fato = mesmo id: reexecutar não duplica nem inventa nada novo.
    const signed = signFact(cfg.stateDir, result.fact);
    st.remoteFacts = [...facts.filter((f: RemoteFact) => f.id !== signed.id), signed];
    if (!saveState(cfg.stateDir, st)) throw new Error("Não foi possível persistir o fato remoto; entrega pendente.");
    out({ ok: true, fact: signed });
    return 0;
  }

  if (cmd === "evidence") {
    // Executa UMA verificação reconhecida (teste/lint/build) e a registra como evidência da sessão, amarrada ao diff atual.
    // Quem executa é o jev-decide: o agente não "declara" que testou.
    const repo = arg("--repo", rest) ?? process.cwd();
    const invalid = validateOptions(rest, ["--session", "--repo", "--cmd", "--timeout", "--criterion"], []);
    if (invalid) { console.error(`jev-decide evidence: ${invalid}`); return 2; }
    const criteria = (arg("--criterion", rest) ?? "").split(",").map((x) => Number(x.trim())).filter((n) => Number.isSafeInteger(n) && n > 0);
    const cfg = loadConfig(undefined, repo);
    const sid = sessionId(rest, cfg.stateDir, repo);
    const command = arg("--cmd", rest) ?? "";
    if (!sid || !command) {
      console.error('uso: jev-decide evidence [--session ID] --cmd "<comando de teste/lint/build>" [--repo DIR] [--timeout SEGUNDOS]');
      return 2;
    }
    const st = loadState(cfg.stateDir, sid, gitTop(repo));
    if (!st.registeredAt || !st.goal) {
      console.error("jev-decide evidence: demanda ausente nesta sessão e worktree; nenhuma verificação foi executada");
      return 2;
    }
    if (!isEvidenceCommand(command)) {
      console.error("jev-decide evidence: comando não reconhecido como verificação (ver EVIDENCE_CMD em taskstate.ts)");
      return 2;
    }
    const timeoutS = Math.min(Math.max(Number(arg("--timeout", rest) ?? 300), 1), 1800);
    // `timeout` (coreutils) mata o comando e os filhos dele; o timeout do spawnSync só mataria o bash e deixaria o teste vivo.
    const t = spawnSync("timeout", ["--kill-after=3", String(timeoutS), "bash", "-c", command], { cwd: repo, encoding: "utf8", maxBuffer: 8_000_000 });
    const timedOut = t.status === 124 || t.status === 137;
    const failed = timedOut || t.status !== 0;
    const before = st.evidence.length;
    observe(st, { tool: "Bash", input: { command }, failed, criteria, exit: timedOut ? "timeout" : (t.status ?? undefined), response: timedOut ? `timeout após ${timeoutS}s` : `${t.stdout ?? ""}\n${t.stderr ?? ""}` });
    // Comando composto que passou não vira evidência (o exit code do shell não é de uma verificação): nada novo foi gravado.
    const last = st.evidence.length > before ? st.evidence[st.evidence.length - 1] : undefined;
    try {
      if (last) last.diffHash = collectChanges(gitTop(repo), { base: st.baseSha }).diffHash;
    } catch {
      // sem git: vale a contagem de edições
    }
    if (!saveState(cfg.stateDir, st)) throw new Error("Não foi possível persistir a evidência; entrega pendente.");
    out({ ok: !failed, exit: timedOut ? "timeout" : t.status, summary: last?.summary ?? "", diffHash: last?.diffHash ?? null, recorded: !!last,
      ...(!last ? { note: "comando composto: o sucesso do shell não prova cada verificação; rode cada verificação isoladamente (jev-decide evidence --cmd \"<uma verificação>\")" } : {}) });
    return failed ? 1 : last ? 0 : 3;
  }

  if (cmd === "pending") {
    // Entregas que terminaram sem aceite (por repositório).
    const repo = gitTop(arg("--repo", rest) ?? process.cwd());
    out({ repo, pending: listPending(loadConfig(undefined, repo).stateDir, rest.includes("--all") ? undefined : repo) });
    return 0;
  }

  if (cmd === "enroll") {
    // Ativa a política global (perfil) para um repositório: só escreve a entrada em `projects`; nenhum arquivo do repositório muda.
    const dir = rest[0] && !rest[0].startsWith("--") ? realpathSync(rest[0]) : "";
    const profile = arg("--profile", rest) ?? "standard";
    const path = process.env.JEV_DECISIONS_CONFIG ?? DEFAULT_CONFIG_PATH;
    const raw = JSON.parse(readFileSync(path, "utf8"));
    if (!dir || !raw.profiles?.[profile]) {
      console.error(`uso: jev-decide enroll DIR [--profile ${Object.keys(raw.profiles ?? {}).join("|") || "NOME"}]`);
      return 2;
    }
    // O cadastro vai para o overlay PRIVADO (nunca para a config pública versionada).
    const lp = localProjectsPath(path);
    let local: any = { projects: {} };
    try {
      local = JSON.parse(readFileSync(lp, "utf8"));
    } catch {
      // arquivo novo
    }
    local.projects ??= {};
    const known = Object.entries<any>(local.projects).find(([, v]) => (v.paths ?? []).includes(dir));
    const id = known?.[0] ?? basename(dir);
    local.projects[id] = { ...(local.projects[id] ?? {}), profile, paths: [...new Set([...(local.projects[id]?.paths ?? []), dir])] };
    mkdirSync(dirname(lp), { recursive: true, mode: 0o700 });
    writeFileSync(lp, JSON.stringify(local, null, 2) + "\n", { mode: 0o600 });
    out({ enrolled: dir, profile, project: id, config: lp });
    return 0;
  }

  if (cmd === "eval") {
    out(await runEval(config, arg("--contract", rest)));
    return 0;
  }

  if (cmd === "retrieve") {
    const repo = arg("--repo", rest) ?? process.cwd();
    const path = arg("--path", rest);
    const task = arg("--task", rest) ?? "";
    if (path || rest.includes("--full")) {
      const docs = retrieveFull(repo, { path, task });
      if (!docs.length) {
        console.error("nada encontrado (use --path docs/... ou second-brain/... dentro do repositório)");
        return 1;
      }
      for (const d of docs) console.log(`--- ${d.path} (${d.chars} chars)\n${d.text}`);
      return 0;
    }
    if (task.length < 8) {
      console.error('uso: jev-decide retrieve --task "<pergunta>" [--session ID] [--strategy det|jev] [--json]');
      return 1;
    }
    const boundSession = arg("--session", rest) || process.env.PI_WORKSPACE_TASK_ID || process.env.JEV_TASK_ID || process.env.CODEX_THREAD_ID || process.env.CLAUDE_SESSION_ID || currentSession(config.stateDir, gitTop(repo));
    const retrievalSession = boundSession || `query-${randomUUID()}`;
    const record = !!boundSession && !rest.includes("--no-record");
    const retrievalAgent = process.env.PI_WORKSPACE_TASK_ID ? "pi"
      : process.env.CODEX_THREAD_ID ? "codex"
        : process.env.CLAUDE_SESSION_ID ? "claude"
          : process.env.GROK_SESSION_ID ? "grok" : "cli";
    const ledgerSession = retrievalScopeId(repo, retrievalAgent, retrievalSession);
    const strategy = (arg("--strategy", rest) ?? (process.env.JEV_RETRIEVAL === "jev" ? "jev" : "det")) as Strategy;
    const layer = new DecisionLayer(config, await realDeps());
    layer.sessionId = retrievalSession;
    const r = await retrieve(layer, { repo, task, sessionId: ledgerSession, strategy: strategy === "jev" ? "jev" : "det", record });
    if (r.block && record) commitDelivered(config.stateDir, ledgerSession, r);
    if (rest.includes("--json")) out(r);
    else console.log(r.block || "(nenhum trecho novo relevante; use --path para ler o documento inteiro)");
    return 0;
  }

  if (cmd === "audit-docs") {
    const repo = arg("--repo", rest) ?? process.cwd();
    const limit = Number(arg("--limit", rest) ?? 40);
    const task = arg("--task", rest);
    const layer = new DecisionLayer(config, await realDeps());
    const result: any = { inconsistencies: await auditInconsistencies(layer, repo, limit) };
    if (task) result.relevance = await auditRelevance(layer, repo, task, Number(arg("--top", rest) ?? 12));
    result.telemetryFailures = layer.telemetryFailures;
    out(result);
    return 0;
  }

  console.error("uso: jev-decide status|route|hook|outcome|report|kill|audit-docs|baseline|retrieve|diagnose|deliver|review|enroll");
  return 2;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    // Fail-open: o fluxo do agente nunca depende desta camada.
    console.error(`jev-decide: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(process.argv[2] === "hook" ? 0 : error instanceof Error && error.name === "SessionIdentityError" ? 2 : 1);
  },
);
