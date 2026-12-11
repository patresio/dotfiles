// jev-run: orquestrador global (LangGraph) das demandas. Coordena jev-decide, team-delegate, o executor e a integração (git/GitHub).
//
//   jev-run start --repo DIR --goal TEXTO --accept "a;b" [--scope p1,p2] [--verify CMD]... [--kind code|docs] [--doc adr|prd|spec|...]
//                 [--publish] [--fresh] [--policy F.json] [--reviewer codex|grok] [--run-id ID] [--interrupt-after NÓ]
//   jev-run resume RUNID           retoma do último checkpoint (nós concluídos não repetem; estacionadas voltam à fase guardada)
//   jev-run answer RUNID --text T  resposta do proprietário a uma decisão pendente (e retoma)
//   jev-run approve RUNID          aprovação humana do SHA exato do PR (alvos que exigem aprovação) e retoma
//   jev-run tick [--max N]         retoma o que está esperando CI ou foi interrompido (uso em timer/cron; sem modelo)
//   jev-run handoff RUNID           inicia os seguimentos (Second Brain) de uma execução integrada
//   jev-run status [RUNID] | list | report RUNID | abort RUNID | docs-check PATH...
//   jev-run docs-deps [--root DIR] [--paths p1,p2]                   grafo de documentos: ausentes, ciclos, estado de cada um
//   jev-run docs-plan ID [--root DIR] [--paths p1,p2]                pré-requisitos, ordem, grupos paralelos, adiados e bloqueados (exit 1 se não executável)
//   jev-run docs-dispatch ID [--base REF] [--apply]                 workers do 1º grupo pronto via herdr-delegate (idempotente: detecta branch, worktree e PR)
//   jev-run docs-route DECISAO.json [--apply]                       decisão do `event` -> comando (achados voltam ao worker original via herdr agent prompt)
//   jev-run docs-approve ID [--root DIR] --by LOGIN                  APPROVED pelo proprietário (só DRAFT); docs-integrate ID --merged-sha SHA marca INTEGRATED (exige commit ancestral da base)
//   jev-run docs-id PREFIXO [--root DIR]                             próxima identidade estável livre (ex.: ADR -> ADR-015)
//   jev-run event FILE --name NOME [--delivery ID] --bot L,.. --reviewer L,..   triagem de evento do GitHub (dedupe, anti-laço, conteúdo não confiável)
//   jev-run queue --deliveries F.json --baseline REF@SHA [--root DIR] [--second-brain FILE]   fila de merge e registro no Second Brain
// Saída: JSON. Exit: 0 accepted/merged · 1 pending · 2 aborted · 3 closed · 10 interrupted · 11 waiting_ci · 12 awaiting_approval · 13 awaiting_owner · 64 uso.
import { SqliteSaver } from "@langchain/langgraph-checkpoint-sqlite";
import { closeSync, openSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { gitTop } from "../../jev/delivery.ts";
import { loadConfig } from "../../jev/decision-layer.ts";
import { loadState } from "../../jev/taskstate.ts";
import { repositoryLock, realAdapters, type Adapters } from "./adapters.ts";
import { docsCheck } from "./docscheck.ts";
import { allocateId, approve, dependents, loadDocs, resolvePlan, setStatus } from "./docdeps.ts";
import { handleEvent } from "./events.ts";
import { buildQueue, writeQueue } from "./mergequeue.ts";
import { planDispatch, routeDecision, type Probe } from "./dispatch.ts";
import { realForge } from "./forge.ts";
import { buildGraph, PARKED, sessionOf } from "./graph.ts";
import { mergePolicy, type Policy } from "./policy.ts";

const EXIT: Record<string, number> = { accepted: 0, merged: 0, pending: 1, aborted: 2, closed: 3, interrupted: 10, waiting_ci: 11, awaiting_approval: 12, awaiting_owner: 13 };
const flag = (n: string, a: string[]) => (a.includes(n) ? a[a.indexOf(n) + 1] : undefined);
const flags = (n: string, a: string[]) => a.flatMap((x, i) => (x === n ? [a[i + 1]] : []));

/** Confirmação humana da aprovação: só com terminal interativo. Sem TTY (agente, CI, pipe) recusa: não há flag nem variável que a dispense. */
async function ttyConfirm(question: string): Promise<string | null> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) return null;
  const rl = (await import("node:readline")).createInterface({ input: process.stdin, output: process.stdout });
  try { return await new Promise<string>((res) => rl.question(question, res)); } finally { rl.close(); }
}

export type Opts = { stateDir: string; adapters?: Adapters; onSummary?: (s: any) => void; probe?: Probe; confirm?: (question: string) => Promise<string | null>; launcher?: (cmd: string[]) => Promise<{ code: number | null; out?: string; err?: string }> };

// Um repositório só tem uma execução ativa por vez (worktree única por tarefa): trava por caminho, com detecção de dono morto.
function canonicalRepo(repo: string): string {
  try { return realpathSync(gitTop(repo)); } catch { return resolve(repo); }
}

async function lockRepo(dir: string, repo: string, runId: string): Promise<(() => Promise<void>) | string> {
  mkdirSync(join(dir, "locks"), { recursive: true, mode: 0o700 });
  const f = join(dir, "locks", createHash("sha1").update(repo).digest("hex").slice(0, 16) + ".lock");
  // flock locks the shared open file description. Closing our copy cannot unlock a surviving worker's copy.
  const fd = openSync(f, "a", 0o600);
  const p = spawnSync("flock", ["-w", "1", "3"], { stdio: ["ignore", "ignore", "ignore", fd], timeout: 3000 });
  if (p.error || p.status !== 0) {
    closeSync(fd);
    if (p.error) return "flock indisponível ou timeout: instale util-linux para executar demandas";
    let holder: any = {};
    try { holder = JSON.parse(readFileSync(f, "utf8")); } catch { /* metadata is optional */ }
    return `repositório ocupado pela execução ${holder.runId ?? "ativa"}`;
  }
  try { writeFileSync(f, JSON.stringify({ pid: process.pid, runId, repo }), { mode: 0o600 }); }
  catch { closeSync(fd); return "não foi possível registrar o dono da trava"; }
  const context = repositoryLock.getStore();
  if (!context) { closeSync(fd); return "contexto da trava ausente"; }
  context.fd = fd;
  return async () => { delete context.fd; closeSync(fd); };
}

// Seguimentos agendados pelo `learn` (ex.: handoff do Second Brain após integração confirmada). Cada um é uma NOVA execução,
// numa branch nova a partir da base atualizada, pelo mesmo caminho de publicação e com a mesma política do projeto.
async function followUps(runId: string, o: Opts & { quiet?: boolean }): Promise<Array<{ runId: string; exit: number }>> {
  const f = join(o.stateDir, "orchestrator", "runs", `${runId.replace(/[^\w.-]/g, "_")}.json`);
  const rec = JSON.parse(readFileSync(f, "utf8"));
  if (rec.status !== "merged" || !(rec.followUps ?? []).length) return [];
  const res: Array<{ runId: string; exit: number }> = [];
  for (const [i, fu] of rec.followUps.entries()) {
    const id = `${runId}-${fu.kind}${i || ""}`;
    const accept = [`${fu.scope.join(", ")} atualizado só com fatos confirmados: PR #${rec.prNumber} integrado (${String(rec.mergedSha ?? "").slice(0, 8)}), próxima ação e pendências reais`, "nenhum segredo, dado pessoal ou afirmação sem fonte", "documento validado por docs-check"];
    const childFile = join(o.stateDir, "orchestrator", "runs", `${id}.json`);
    if (existsSync(childFile)) {
      const child = JSON.parse(readFileSync(childFile, "utf8"));
      // Reconcile the deterministic child ID before starting: never replace an aborted or completed run.
      const code = ["interrupted", "waiting_ci"].includes(child.status)
        ? await main(["resume", id], { ...o, quiet: true }) : (EXIT[child.status] ?? 10);
      res.push({ runId: id, exit: code });
      continue;
    }
    const code = await main(["start", "--repo", rec.repo, "--run-id", id, "--kind", "docs", "--goal", fu.goal, "--accept", accept.join(";"), "--scope", fu.scope.join(","), "--publish", "--fresh"], { ...o, quiet: true });
    res.push({ runId: id, exit: code });
  }
  return res;
}

export async function main(argv: string[], o: Opts & { quiet?: boolean }): Promise<number> {
  return repositoryLock.run({}, () => mainInContext(argv, o));
}

async function mainInContext(argv: string[], o: Opts & { quiet?: boolean }): Promise<number> {
  let completedId = "";
  const code = await mainInner(argv, { ...o, onSummary: (s) => { completedId = s.runId; o.onSummary?.(s); } });
  const [cmd, ...rest] = argv;
  if (["start", "resume", "approve", "tick"].includes(cmd ?? "")) {
    const id = completedId;
    const rid = id && existsSync(join(o.stateDir, "orchestrator", "runs", `${id.replace(/[^\w.-]/g, "_")}.json`)) ? id : "";
    if (rid && code === 0) {
      const proj = (await import("./project.ts")).loadProject(JSON.parse(readFileSync(join(o.stateDir, "orchestrator", "runs", `${rid.replace(/[^\w.-]/g, "_")}.json`), "utf8")).repo ?? "");
      if (proj?.secondBrain?.auto) {
        const r = await followUps(rid, o);
        if (r.length && !o.quiet) console.log(JSON.stringify({ followUps: r }, null, 2));
      }
    }
  }
  return code;
}

async function mainInner(argv: string[], o: Opts & { quiet?: boolean }): Promise<number> {
  const [cmd, ...rest] = argv;
  const out = (v: unknown) => {
    if (!o.quiet) console.log(JSON.stringify(v, null, 2));
  };
  const dir = join(o.stateDir, "orchestrator");
  mkdirSync(join(dir, "runs"), { recursive: true, mode: 0o700 });
  const idx = (id: string) => join(dir, "runs", `${id.replace(/[^\w.-]/g, "_")}.json`);
  const readIdx = (id: string) => (existsSync(idx(id)) ? JSON.parse(readFileSync(idx(id), "utf8")) : null);
  const allRuns = () => readdirSync(join(dir, "runs")).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(join(dir, "runs", f), "utf8")));

  if (cmd === "docs-check") {
    const r = docsCheck(rest.filter((x) => !x.startsWith("--")), process.cwd());
    out(r);
    return r.ok ? 0 : 1;
  }
  if (["docs-deps", "docs-plan", "docs-approve", "docs-integrate", "docs-id", "queue", "docs-dispatch"].includes(cmd ?? "")) {
    const root = resolve(flag("--root", rest) ?? process.cwd());
    const approvalKey = (await import("./project.ts")).loadProject(canonicalRepo(root))?.docflow?.approvalKey;
    const docs = loadDocs(root, (flag("--paths", rest) ?? "docs").split(",").filter(Boolean), approvalKey);
    const arg = rest.find((x, i) => !x.startsWith("--") && !(rest[i - 1] ?? "").startsWith("--")) ?? "";
    // ID duplicado é ambíguo (qual documento aprovar, despachar ou integrar?): tudo recusa, exceto o diagnóstico (docs-deps) e a alocação (docs-id).
    const dupIds = [...new Set(docs.map((d) => d.id).filter((x, i, a) => a.indexOf(x) !== i))];
    if (dupIds.length && !["docs-deps", "docs-id"].includes(cmd ?? "")) { console.error(`jev-run ${cmd}: IDs duplicados em ${root}: ${dupIds.join(", ")} (rode docs-deps e corrija os documentos)`); return 1; }
    if (cmd === "docs-deps") {
      const all = new Set(docs.map((d) => d.id));
      const miss = [...new Set(docs.flatMap((d) => d.dependsOn).filter((x) => !all.has(x)))].sort();
      const dup = docs.map((d) => d.id).filter((x, i, a) => a.indexOf(x) !== i);
      const { findCycles } = await import("./docdeps.ts");
      const cycles = findCycles(new Map(docs.map((d) => [d.id, d])));
      out({ documents: docs.map((d) => ({ id: d.id, status: d.status, dependsOn: d.dependsOn, file: d.file })), missing: miss, duplicates: [...new Set(dup)], cycles });
      return miss.length || dup.length || cycles.length ? 1 : 0;
    }
    if (cmd === "docs-id") { try { out({ id: allocateId(docs, arg) }); return 0; } catch (e) { console.error(`jev-run docs-id: ${(e as Error).message}`); return 64; } }
    if (cmd === "docs-plan") {
      if (!docs.some((d) => d.id === arg)) { console.error(`jev-run docs-plan: documento ${arg || "(sem ID)"} não encontrado`); return 64; }
      const plan = resolvePlan(docs, arg);
      out(plan);
      return plan.ok && plan.order.length ? 0 : 1;
    }
    if (cmd === "docs-approve" || cmd === "docs-integrate") {
      const d = docs.find((x) => x.id === arg);
      if (!d) { console.error(`jev-run ${cmd}: documento ${arg || "(sem ID)"} não encontrado`); return 64; }
      const by = flag("--by", rest);
      if (cmd === "docs-approve") {
        // Aprovação é ato humano, só sai de DRAFT e fica presa à revisão exata aprovada; nunca reabre INTEGRATED nem reativa REJECTED/SUPERSEDED.
        if (!by) { console.error("jev-run docs-approve: informe --by LOGIN (o proprietário)"); return 64; }
        // Quem aprova vem do overlay PRIVADO do projeto (docflow.owners), nunca do repositório nem do pedido: sem lista, falha fechado.
        const owners = (await import("./project.ts")).loadProject(canonicalRepo(root))?.docflow?.owners ?? [];
        if (!owners.includes(by)) { console.error(`jev-run docs-approve: "${by}" não é proprietário autorizado deste projeto (overlay privado: projects.json → docflow.owners)`); return 1; }
        // `--by` é só uma alegação: o gesto de aprovar exige um humano num terminal, digitando o ID do documento.
        const said = await (o.confirm ?? ttyConfirm)(`Aprovar ${arg}${rest.includes("--with-prerequisites") ? " e seus pré-requisitos em DRAFT" : ""} como ${by}, na revisão atual? Digite o ID para confirmar: `);
        if (said === null) { console.error("jev-run docs-approve: aprovação exige terminal interativo (o proprietário confirma digitando o ID); agentes não aprovam"); return 1; }
        if (said.trim() !== arg) { console.error("jev-run docs-approve: confirmação não confere; nada foi aprovado"); return 1; }
        // Projeto ou módulo inteiro: --with-prerequisites aprova também os pré-requisitos ainda em DRAFT (cada um preso à própria revisão).
        const ids = rest.includes("--with-prerequisites") ? resolvePlan(docs, arg).tasks.map((t) => t.id).filter((i) => docs.find((x) => x.id === i)?.status === "DRAFT") : [arg];
        const done: Array<{ id: string; revision?: string }> = [];
        for (const i of ids.length ? ids : [arg]) {
          const r = approve(resolve(root, docs.find((x) => x.id === i)!.file), by, approvalKey);
          if (!r.ok) { if (i === arg || !ids.length) { console.error(`jev-run docs-approve: ${i} ${r.reason}`); return 1; } continue; }
          done.push({ id: i, revision: r.revision });
        }
        out({ status: "APPROVED", by, approved: done });
        return 0;
      }
      if (!["APPROVED", "IN_PROGRESS", "INTEGRATED"].includes(d.status)) { console.error(`jev-run docs-integrate: ${arg} está ${d.status}`); return 1; }
      // INTEGRATED libera dependentes: exige prova de merge. O commit informado precisa existir e ser ancestral da base (padrão: HEAD) neste repositório.
      if (d.status !== "INTEGRATED") {
        const sha = flag("--merged-sha", rest) ?? "";
        const repo = canonicalRepo(root);
        const g = async (a: string[]) => (await import("./adapters.ts")).run("git", ["-C", repo, ...a], { timeoutMs: 20_000 });
        // A base é sempre uma branch OFICIAL do projeto (publish.base/protegidas do overlay, ou main/master/develop/staging/production/release),
        // nunca a branch do próprio PR nem um ref arbitrário.
        const pm = await import("./project.ts");
        const proj = pm.loadProject(repo);
        const official = proj?.publish ? pm.protectedBranches(proj.publish) : pm.DEFAULT_PROTECTED;
        const baseName = flag("--base", rest) ?? (await g(["symbolic-ref", "--short", "-q", "HEAD"])).stdout.trim();
        const ok = official.includes(baseName) && /^[0-9a-f]{7,40}$/i.test(sha) && (await g(["cat-file", "-e", `${sha}^{commit}`])).code === 0 && (await g(["merge-base", "--is-ancestor", sha, `refs/heads/${baseName}`])).code === 0;
        // O commit precisa ser o merge DESTE documento, não qualquer commit da base: (a) merge comum — contém o tip da branch docflow/<ID>-* (ou --head-sha);
        // (b) squash/rebase — `--pr N` confirmado no GitHub como MERGED, com a branch do documento e exatamente este commit de merge.
        let linked = false;
        if (ok) {
          const prArg = flag("--pr", rest);
          if (prArg) {
            const r = await (await import("./adapters.ts")).run("gh", ["pr", "view", prArg, "--json", "state,mergeCommit,headRefName"], { cwd: repo, timeoutMs: 30_000 });
            try { const pr = JSON.parse(r.stdout); linked = pr.state === "MERGED" && new RegExp(`^docflow/${arg}(-|/|$)`).test(pr.headRefName ?? "") && !!pr.mergeCommit?.oid && pr.mergeCommit.oid.toLowerCase().startsWith(sha.toLowerCase()); } catch { linked = false; }
          } else {
            const head = flag("--head-sha", rest) ?? (await g(["for-each-ref", "--format=%(objectname)", `refs/heads/docflow/${arg}-*`])).stdout.split("\n").filter(Boolean)[0] ?? "";
            linked = /^[0-9a-f]{7,40}$/i.test(head) && (await g(["merge-base", "--is-ancestor", head, sha])).code === 0;
          }
        }
        if (!ok || !linked) { console.error(`jev-run docs-integrate: ${arg} exige --merged-sha do merge DESTE documento: commit ancestral de uma branch oficial que contém o tip de docflow/${arg}-* (ou --head-sha), ou --pr N confirmado como MERGED no GitHub`); return 1; }
      }
      if (d.status !== "INTEGRATED") setStatus(resolve(root, d.file), "INTEGRATED");
      const after = loadDocs(root, (flag("--paths", rest) ?? "docs").split(",").filter(Boolean), approvalKey);
      out({ id: arg, status: "INTEGRATED", reevaluate: dependents(after, [arg]).filter((x) => after.find((y) => y.id === x)?.status !== "INTEGRATED") });
      return 0;
    }
    if (cmd === "docs-dispatch") {
      if (!docs.some((d) => d.id === arg)) { console.error(`jev-run docs-dispatch: documento ${arg || "(sem ID)"} não encontrado`); return 64; }
      const plan = resolvePlan(docs, arg);
      if (!plan.ok) { out({ plan, dispatch: [], note: "plano não executável (aprovação, ausente ou ciclo)" }); return 1; }
      const repo = canonicalRepo(root);
      const g = async (a: string[]) => (await import("./adapters.ts")).run("git", ["-C", repo, ...a], { timeoutMs: 20_000 });
      const base = flag("--base", rest) ?? (await g(["symbolic-ref", "--short", "HEAD"])).stdout.trim() ?? "main";
      const probe: Probe = o.probe ?? {
        branch: async (prefix) => (await g(["for-each-ref", "--format=%(refname:short)", `refs/heads/${prefix}*`])).stdout.split("\n").filter(Boolean)[0] ?? null,
        pr: async (b) => { const r = await (await import("./adapters.ts")).run("gh", ["pr", "list", "--head", b, "--state", "all", "--json", "number,state", "--limit", "1"], { cwd: repo, timeoutMs: 30_000 }); try { return JSON.parse(r.stdout)[0] ?? null; } catch { return null; } },
      };
      const dp = await planDispatch({ repo, base, docs, plan, worktreeRoot: process.env.HERDR_DELEGATE_ROOT ?? "/backup/workingtrees", stateDir: o.stateDir, probe, repoName: repo.split("/").pop()! });
      const results: any[] = [];
      if (rest.includes("--apply")) {
        // Lança os workers independentes de uma vez (cada herdr-delegate retorna após iniciar o agente); o lock de escritor do herdr-delegate protege a worktree.
        const launch = (cmd: string[]) => (o.launcher ?? (async (c: string[]) => { const r = await (await import("./adapters.ts")).run(c[0], c.slice(1), { cwd: repo, timeoutMs: 180_000 }); return { code: r.code, out: r.stdout.slice(-400), err: r.stderr.slice(-400) }; }))(cmd);
        const todo = dp.dispatch.filter((i) => i.cmd);
        results.push(...(await Promise.all(todo.map(async (i) => ({ docId: i.docId, worker: i.worker, ...(await launch(i.cmd!)) })))));
      }
      out({ ...dp, ...(rest.includes("--apply") ? { launched: results } : { note: "simulação: use --apply para iniciar os workers" }) });
      return results.some((r) => r.code !== 0) ? 1 : 0;
    }
    // queue
    const dl = flag("--deliveries", rest);
    const [bref, bsha] = (flag("--baseline", rest) ?? "").split("@");
    if (!dl || !existsSync(dl) || !bref || !bsha) { console.error("jev-run queue: informe --deliveries F.json e --baseline REF@SHA"); return 64; }
    const q = buildQueue(docs, JSON.parse(readFileSync(dl, "utf8")), { ref: bref, sha: bsha });
    if (flag("--second-brain", rest)) writeQueue(resolve(root, flag("--second-brain", rest)!), q);
    out(q);
    return 0;
  }
  if (cmd === "docs-route") {
    // Decisão do `event` (JSON) -> comando que a cumpre. Só descreve; `--apply` executa somente comandos herdr de devolução de achados.
    const f = rest.find((x, i) => !x.startsWith("--") && !(rest[i - 1] ?? "").startsWith("--")) ?? "";
    if (!f || !existsSync(f)) { console.error("jev-run docs-route: informe o arquivo da decisão"); return 64; }
    const r = routeDecision(JSON.parse(readFileSync(f, "utf8")), {});
    if (rest.includes("--apply") && r.cmd?.[0] === "herdr") {
      const x = await (await import("./adapters.ts")).run(r.cmd[0], r.cmd.slice(1), { timeoutMs: 60_000 });
      out({ ...r, cmd: r.cmd.slice(0, 4), exit: x.code });
      return x.code === 0 ? 0 : 1;
    }
    out(r);
    return 0;
  }
  if (cmd === "event") {
    const f = rest.find((x, i) => !x.startsWith("--") && !(rest[i - 1] ?? "").startsWith("--")) ?? "";
    const name = flag("--name", rest);
    if (!f || !name || !existsSync(f)) { console.error("jev-run event: informe FILE e --name"); return 64; }
    const csv = (n: string) => (flag(n, rest) ?? "").split(",").map((x) => x.trim()).filter(Boolean);
    // --stateless (receptor em runner efêmero): só classifica; rodadas, deduplicação e suspensão pertencem ao orquestrador local, que persiste o estado.
    const stateFile = rest.includes("--stateless") ? join((await import("node:os")).tmpdir(), `docflow-stateless-${process.pid}.json`) : join(dir, "docflow-state.json");
    const d = handleEvent(stateFile, { name, deliveryId: flag("--delivery", rest), payload: JSON.parse(readFileSync(f, "utf8")) }, { botLogins: csv("--bot"), reviewerLogins: csv("--reviewer"), trustedLogins: csv("--trusted") });
    if (rest.includes("--stateless")) { try { (await import("node:fs")).rmSync(stateFile, { force: true }); } catch { /* efêmero */ } }
    out(rest.includes("--stateless") ? { ...d, stateless: true } : d);
    return 0;
  }
  if (cmd === "list") {
    out(allRuns().map((r) => ({ runId: r.runId, status: r.status, kind: r.kind, repo: r.repo, goal: String(r.goal ?? "").slice(0, 80), pr: r.prUrl || undefined, updatedAt: r.updatedAt })));
    return 0;
  }
  if (cmd === "handoff") {
    // dispara manualmente os seguimentos (Second Brain) de uma execução integrada
    const id = rest.find((x) => !x.startsWith("--")) ?? "";
    if (!id || !readIdx(id)) { console.error("jev-run handoff: execução desconhecida"); return 64; }
    const r = await followUps(id, o);
    out({ followUps: r });
    return r.every((x) => x.exit === 0) ? 0 : 1;
  }
  if (!["start", "resume", "status", "abort", "answer", "approve", "tick", "report"].includes(cmd ?? "")) {
    console.error("uso: jev-run start|resume|answer|approve|tick|status|list|report|abort|docs-check|docs-deps|docs-plan|docs-dispatch|docs-route|docs-approve|docs-integrate|docs-id|event|queue (ver cabeçalho de orchestrator/src/cli.ts)");
    return 64;
  }

  if (cmd === "tick") {
    // Retoma só o que pode andar sozinho: CI esperando ou execução interrompida. Aprovação e decisão do proprietário nunca andam sozinhas.
    const max = Number(flag("--max", rest) ?? 5);
    const done: any[] = [];
    for (const r of allRuns().filter((x) => ["running", "waiting_ci", "interrupted"].includes(x.status)).slice(0, max)) {
      const code = await main(["resume", r.runId], { ...o, quiet: true });
      done.push({ runId: r.runId, exit: code });
    }
    out({ resumed: done });
    return 0;
  }

  const checkpointer = SqliteSaver.fromConnString(join(dir, "checkpoints.sqlite"));
  let unlock: (() => Promise<void>) | null = null;
  try {
    const runId = cmd === "start" ? (flag("--run-id", rest) ?? `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`) : rest.find((x, i) => !x.startsWith("--") && !(rest[i - 1] ?? "").startsWith("--")) ?? "";
    if (cmd === "status" && !runId) {
      out(allRuns());
      return 0;
    }
    if (!runId) {
      console.error(`jev-run ${cmd}: informe o RUNID`);
      return 64;
    }
    const prev = readIdx(runId);
    let policy: Policy;
    const reviewer = (flag("--reviewer", rest) ?? prev?.reviewer ?? "codex") as "codex" | "grok";
    try {
      const pf = flag("--policy", rest);
      policy = mergePolicy(pf ? JSON.parse(readFileSync(pf, "utf8")) : (prev?.policyOverride ?? {}));
    } catch (e) {
      console.error(`jev-run: ${(e as Error).message}`);
      return 64;
    }
    const policyOverride = flag("--policy", rest) ? JSON.parse(readFileSync(flag("--policy", rest)!, "utf8")) : (prev?.policyOverride ?? {});
    const adapters = o.adapters ?? realAdapters({ reviewer }, realForge());
    const graph = buildGraph({ adapters, policy, stateDir: o.stateDir, crashAt: process.env.JEV_RUN_CRASH_AT }).compile({ checkpointer });
    const cfg = { configurable: { thread_id: runId }, recursionLimit: policy.recursionLimit, ...(flag("--interrupt-after", rest) ? { interruptAfter: [flag("--interrupt-after", rest)!] } : {}) } as any;
    const threadCfg = { configurable: { thread_id: runId } };

    const summarize = async () => {
      const snap = await graph.getState(threadCfg);
      const v: any = snap.values ?? {};
      // Terminou = finalize rodou; estacionada = nó park rodou; qualquer outra coisa (interrupt-after, queda, SIGKILL) é retomável.
      const hist = v.history ?? [];
      const lastStep = hist.at(-1)?.step;
      const finished = hist.some((x: any) => x.step === "finalize") && lastStep === "finalize";
      const parked = lastStep === "park" && PARKED.includes(v.status);
      const status = finished || parked ? v.status : "interrupted";
      const s = { runId, sessionId: sessionOf(runId), status, next: snap.next ?? [], kind: v.kind, selectedSkill: v.selectedSkill || undefined, skillDecisionId: v.skillDecisionId || undefined, stopReason: v.stopReason ?? "", repo: v.repo, goal: v.goal ?? "", execRuns: v.execRuns, reviewRuns: v.reviewRuns, ciFixRuns: v.ciFixRuns, costUsd: v.costUsd, branch: v.branch || undefined, commitSha: v.commitSha || undefined, prUrl: v.prUrl || undefined, prNumber: v.prNumber || undefined, mergedSha: v.mergedSha || undefined, ownerQuestion: status === "awaiting_owner" ? v.ownerQuestion : undefined, verdict: v.verdict ? { verdict: v.verdict.verdict, reasons: v.verdict.reasons, diffClass: v.verdict.diffClass, review: v.verdict.review } : null, followUps: v.followUps ?? [], history: hist, reviewer, policyOverride, updatedAt: new Date().toISOString() };
      writeFileSync(idx(runId), JSON.stringify(s, null, 1));
      o.onSummary?.(s);
      return s;
    };

    if (cmd === "status") {
      if (!prev) {
        console.error(`jev-run: execução ${runId} desconhecida`);
        return 64;
      }
      const s = await summarize();
      out(s);
      return EXIT[s.status] ?? 64;
    }

    if (cmd === "report") {
      if (!prev) {
        console.error(`jev-run: execução ${runId} desconhecida`);
        return 64;
      }
      // Correlação por identificador: eventos da orquestração (runId) + eventos do JEV (sessionId orch-RUNID) + estado da tarefa.
      const s = await summarize();
      const lines = (f: string) => (existsSync(f) ? readFileSync(f, "utf8").split("\n").filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }) : []);
      const orch = lines(join(dir, "events.jsonl")).filter((e) => e.runId === runId);
      const sid = sessionOf(runId);
      const jev = lines(join(o.stateDir, "events.jsonl")).filter((e) => e.sessionId === sid || e.session === sid);
      const count = (arr: any[], k: string) => Object.fromEntries([...new Set(arr.map((e) => e[k]))].filter(Boolean).map((v) => [v, arr.filter((e) => e[k] === v).length]));
      const task = loadState(o.stateDir, sid, gitTop(prev.repo));
      out({ runId, sessionId: sid, status: s.status, custo: { executorUsd: s.costUsd, tentativas: s.execRuns, revisoes: s.reviewRuns, correcoesDeCi: s.ciFixRuns }, efeitos: count(orch.filter((e) => e.kind === "side_effect"), "op"), eventosJev: count(jev, "event"), evidencias: task?.evidence?.map((e: any) => ({ ok: e.ok, summary: e.summary })) ?? [], veredito: s.verdict, pr: s.prUrl ?? null, integrado: s.mergedSha ?? null });
      return 0;
    }

    if (!prev && cmd !== "start") {
      console.error(`jev-run: execução ${runId} desconhecida`);
      return 64;
    }
    const repoForLock = canonicalRepo(cmd === "start" ? (flag("--repo", rest) ?? process.cwd()) : prev.repo);
    const lk = await lockRepo(dir, repoForLock, runId);
    if (typeof lk === "string") {
      console.error(`jev-run: ${lk}`);
      return 64;
    }
    unlock = lk;

    if (cmd === "start") {
      if (prev) {
        console.error(`jev-run: execução ${runId} já existe (use resume)`);
        return 64;
      }
      const repo = repoForLock;
      const goal = flag("--goal", rest) ?? "";
      if (goal.trim().length < 8) {
        console.error("jev-run start: --goal obrigatório");
        return 64;
      }
      const kind = (flag("--kind", rest) ?? "code") as "code" | "docs";
      const scope = (flag("--scope", rest) ?? "").split(",").map((x) => x.trim()).filter(Boolean);
      let verifyCmds = flags("--verify", rest);
      if (kind === "docs" && !verifyCmds.length) verifyCmds = [`jev-run docs-check ${scope.join(" ")}`.trim()];
      const input = { runId, repo, goal, kind, publish: rest.includes("--publish"), fresh: rest.includes("--fresh"), accept: (flag("--accept", rest) ?? "").split(";").map((x) => x.trim()).filter(Boolean), scope, verifyCmds, startedAt: Date.now() };
      writeFileSync(idx(runId), JSON.stringify({ runId, status: "running", kind, repo, goal, reviewer, policyOverride, updatedAt: new Date().toISOString() }));
      await graph.invoke(input, cfg);
    } else if (cmd === "resume" || cmd === "answer" || cmd === "approve") {
      const snap = await graph.getState(threadCfg);
      const v: any = snap.values ?? {};
      const parkedNow = PARKED.includes(v.status) && v.history?.at(-1)?.step === "park";
      if (cmd === "answer") {
        const text = flag("--text", rest) ?? "";
        if (!parkedNow || v.status !== "awaiting_owner" || !text.trim()) {
          console.error("jev-run answer: a execução não aguarda decisão do proprietário, ou falta --text");
          return 64;
        }
        await graph.updateState(threadCfg, { ownerAnswer: text.trim() });
      }
      if (cmd === "approve") {
        if (!parkedNow || v.status !== "awaiting_approval") {
          console.error("jev-run approve: a execução não aguarda aprovação");
          return 64;
        }
        // A aprovação vale para o SHA exato que o PR tem agora: se o conteúdo mudar, perde o efeito.
        await graph.updateState(threadCfg, { approvedSha: v.commitSha });
      }
      // estacionada: nova invocação (dispatch roteia para a fase); interrompida: continua o checkpoint
      await graph.invoke(parkedNow ? { phase: v.phase } : null, cfg);
    } else if (cmd === "abort") {
      await graph.updateState(threadCfg, { abortRequested: true });
      const snapA = await graph.getState(threadCfg);
      const vA: any = snapA.values ?? {};
      const parkedA = PARKED.includes(vA.status) && vA.history?.at(-1)?.step === "park";
      await graph.invoke(parkedA ? { phase: vA.phase } : null, cfg);
    }
    const s = await summarize();
    out(s);
    return EXIT[s.status] ?? 64;
  } finally {
    await unlock?.();
    (checkpointer as any).db?.close?.();
  }
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").slice(-3).join("/"))) {
  const cfg = loadConfig(undefined, process.cwd());
  main(process.argv.slice(2), { stateDir: cfg.stateDir }).then(
    (c) => process.exit(c),
    (e) => {
      console.error(`jev-run: ${e instanceof Error ? e.message : String(e)}`);
      process.exit(70);
    },
  );
}
