// jev-run: ciclo de execução e correção (`start`) e ferramentas de documentos usadas pelas skills. Nada aqui publica.
//
//   jev-run start --repo DIR --goal TEXTO|@arquivo --verify CMD [--verify CMD]... [--accept "a;b"] [--doc ARQUIVO]...
//                 [--review codex|grok|claude] [--attempts N]              implement -> verify -> Jev -> corrige (padrão: 3 tentativas)
//   jev-run docs-check PATH...
//   jev-run docs-deps [--root DIR] [--paths p1,p2]                   grafo de documentos: ausentes, ciclos, estado de cada um
//   jev-run docs-plan ID [--root DIR] [--paths p1,p2]                pré-requisitos, ordem, grupos paralelos, adiados e bloqueados (exit 1 se não executável)
//   jev-run docs-dispatch ID [--base REF] [--apply]                 workers do 1º grupo pronto via herdr-delegate (idempotente: detecta branch, worktree e PR)
//   jev-run docs-route DECISAO.json [--apply]                       decisão do `event` -> comando (achados voltam ao worker original via herdr agent prompt)
//   jev-run docs-integrate ID --merged-sha SHA                      marca INTEGRATED (exige commit ancestral da base)
//   jev-run docs-id PREFIXO [--root DIR]                             próxima identidade estável livre (ex.: ADR -> ADR-015)
//   jev-run event FILE --name NOME [--delivery ID] --bot L,.. --reviewer L,..   triagem de evento do GitHub (dedupe, anti-laço, conteúdo não confiável)
//   jev-run queue --deliveries F.json --baseline REF@SHA [--root DIR] [--second-brain FILE]   ordem de merge e registro no Second Brain
// Saída: JSON. Exit: 0 ok · 1 não executável/falha · 2 escalado ao modelo principal · 64 uso · 130 cancelado.
import { existsSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { acquire, release } from "../../jev/worktree-lock.ts";
import { docsCheck } from "./docscheck.ts";
import { allocateId, dependents, loadDocs, resolvePlan, setStatus } from "./docdeps.ts";
import { handleEvent } from "./events.ts";
import { buildQueue, writeQueue } from "./mergequeue.ts";
import { planDispatch, routeDecision, type Probe } from "./dispatch.ts";
import { gitTop, run } from "./exec.ts";

const flag = (n: string, a: string[]) => (a.includes(n) ? a[a.indexOf(n) + 1] : undefined);

export type Opts = { stateDir: string; probe?: Probe; quiet?: boolean; launcher?: (cmd: string[]) => Promise<{ code: number | null; out?: string; err?: string }> };

function canonicalRepo(repo: string): string {
  try { return realpathSync(gitTop(repo)); } catch { return resolve(repo); }
}

async function start(args: string[], out: (v: unknown) => void): Promise<number> {
  const all = (n: string) => args.flatMap((x, i) => (x === n && args[i + 1] ? [args[i + 1]] : []));
  const goal = flag("--goal", args) ?? "";
  const reviewer = flag("--review", args) ?? "codex";
  const attempts = Number(flag("--attempts", args) ?? 3);
  const verify = all("--verify");
  if (!goal || !verify.length || !["codex", "grok", "claude"].includes(reviewer) || !Number.isInteger(attempts) || attempts < 1 || attempts > 6) {
    console.error("uso: jev-run start --repo DIR --goal TEXTO|@arquivo --verify CMD [--accept \"a;b\"] [--doc F] [--review codex|grok|claude] [--attempts 1..6]");
    return 64;
  }
  const repo = canonicalRepo(flag("--repo", args) ?? process.cwd());
  // Um escritor por worktree, na mesma trava do herdr-delegate.
  const owner = `jev-run-${process.pid}`;
  const lock = acquire({ worktree: repo, owner, kind: "jev-run", probe: () => null });
  if (!lock.ok) { console.error(`jev-run start: ${lock.reason}`); return 1; }
  const cancel = new AbortController();
  const stop = () => cancel.abort();
  process.once("SIGINT", stop).once("SIGTERM", stop);
  try {
    const { execute } = await import("./graph.ts");
    const result = await execute({ repo, request: goal.startsWith("@") ? readFileSync(goal.slice(1), "utf8") : goal, verify, maxAttempts: attempts,
      accept: (flag("--accept", args) ?? "").split(";").map((x) => x.trim()).filter(Boolean),
      docs: all("--doc").map((f) => ({ name: f, text: readFileSync(resolve(repo, f), "utf8") })), reviewer: reviewer as "codex" | "grok" | "claude" }, undefined, cancel.signal);
    out(result);
    return result.status === "done" ? 0 : result.status === "cancelled" ? 130 : 2;
  } finally {
    process.off("SIGINT", stop).off("SIGTERM", stop);
    release({ worktree: repo, owner });
  }
}

export async function main(argv: string[], o: Opts): Promise<number> {
  const [cmd, ...rest] = argv;
  const out = (v: unknown) => {
    if (!o.quiet) console.log(JSON.stringify(v, null, 2));
  };
  if (cmd === "start") return start(rest, out);
  const dir = join(o.stateDir, "orchestrator");
  mkdirSync(dir, { recursive: true, mode: 0o700 });

  if (cmd === "docs-check") {
    const r = docsCheck(rest.filter((x) => !x.startsWith("--")), process.cwd());
    out(r);
    return r.ok ? 0 : 1;
  }
  if (["docs-deps", "docs-plan", "docs-integrate", "docs-id", "queue", "docs-dispatch"].includes(cmd ?? "")) {
    const root = resolve(flag("--root", rest) ?? process.cwd());
    const docs = loadDocs(root, (flag("--paths", rest) ?? "docs").split(",").filter(Boolean));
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
    if (cmd === "docs-integrate") {
      const d = docs.find((x) => x.id === arg);
      if (!d) { console.error(`jev-run ${cmd}: documento ${arg || "(sem ID)"} não encontrado`); return 64; }
      if (["REJECTED", "SUPERSEDED", "DEFERRED"].includes(d.status)) { console.error(`jev-run docs-integrate: ${arg} está ${d.status}`); return 1; }
      // INTEGRATED libera dependentes: exige prova de merge. O commit informado precisa existir e ser ancestral da base (padrão: HEAD) neste repositório.
      if (d.status !== "INTEGRATED") {
        const sha = flag("--merged-sha", rest) ?? "";
        const repo = canonicalRepo(root);
        const g = async (a: string[]) => run("git", ["-C", repo, ...a], { timeoutMs: 20_000 });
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
            const r = await run("gh", ["pr", "view", prArg, "--json", "state,mergeCommit,headRefName"], { cwd: repo, timeoutMs: 30_000 });
            try { const pr = JSON.parse(r.stdout); linked = pr.state === "MERGED" && new RegExp(`^docflow/${arg}(-|/|$)`).test(pr.headRefName ?? "") && !!pr.mergeCommit?.oid && pr.mergeCommit.oid.toLowerCase().startsWith(sha.toLowerCase()); } catch { linked = false; }
          } else {
            const head = flag("--head-sha", rest) ?? (await g(["for-each-ref", "--format=%(objectname)", `refs/heads/docflow/${arg}-*`])).stdout.split("\n").filter(Boolean)[0] ?? "";
            linked = /^[0-9a-f]{7,40}$/i.test(head) && (await g(["merge-base", "--is-ancestor", head, sha])).code === 0;
          }
        }
        if (!ok || !linked) { console.error(`jev-run docs-integrate: ${arg} exige --merged-sha do merge DESTE documento: commit ancestral de uma branch oficial que contém o tip de docflow/${arg}-* (ou --head-sha), ou --pr N confirmado como MERGED no GitHub`); return 1; }
      }
      if (d.status !== "INTEGRATED") setStatus(resolve(root, d.file), "INTEGRATED");
      const after = loadDocs(root, (flag("--paths", rest) ?? "docs").split(",").filter(Boolean));
      out({ id: arg, status: "INTEGRATED", reevaluate: dependents(after, [arg]).filter((x) => after.find((y) => y.id === x)?.status !== "INTEGRATED") });
      return 0;
    }
    if (cmd === "docs-dispatch") {
      if (!docs.some((d) => d.id === arg)) { console.error(`jev-run docs-dispatch: documento ${arg || "(sem ID)"} não encontrado`); return 64; }
      const plan = resolvePlan(docs, arg);
      if (!plan.ok) { out({ plan, dispatch: [], note: "plano não executável (aprovação, ausente ou ciclo)" }); return 1; }
      const repo = canonicalRepo(root);
      const g = async (a: string[]) => run("git", ["-C", repo, ...a], { timeoutMs: 20_000 });
      const base = flag("--base", rest) ?? (await g(["symbolic-ref", "--short", "HEAD"])).stdout.trim() ?? "main";
      const probe: Probe = o.probe ?? {
        branch: async (prefix) => (await g(["for-each-ref", "--format=%(refname:short)", `refs/heads/${prefix}*`])).stdout.split("\n").filter(Boolean)[0] ?? null,
        pr: async (b) => { const r = await run("gh", ["pr", "list", "--head", b, "--state", "all", "--json", "number,state", "--limit", "1"], { cwd: repo, timeoutMs: 30_000 }); try { return JSON.parse(r.stdout)[0] ?? null; } catch { return null; } },
      };
      const dp = await planDispatch({ repo, base, docs, plan, worktreeRoot: process.env.HERDR_DELEGATE_ROOT ?? "/backup/workingtrees", stateDir: o.stateDir, probe, repoName: repo.split("/").pop()! });
      const results: any[] = [];
      if (rest.includes("--apply")) {
        // Lança os workers independentes de uma vez (cada herdr-delegate retorna após iniciar o agente); o lock de escritor do herdr-delegate protege a worktree.
        const launch = (cmd: string[]) => (o.launcher ?? (async (c: string[]) => { const r = await run(c[0], c.slice(1), { cwd: repo, timeoutMs: 180_000 }); return { code: r.code, out: r.stdout.slice(-400), err: r.stderr.slice(-400) }; }))(cmd);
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
      const x = await run(r.cmd[0], r.cmd.slice(1), { timeoutMs: 60_000 });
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
  console.error("uso: jev-run start|docs-check|docs-deps|docs-plan|docs-dispatch|docs-route|docs-integrate|docs-id|event|queue (ver cabeçalho de orchestrator/src/cli.ts)");
  return 64;
}

if (import.meta.main) {
  // Mesmo diretório de estado de antes: preserva a triagem de eventos já registrada.
  const stateDir = process.env.JEV_DECISIONS_STATE_DIR ?? join(homedir(), ".claude/state/jev-decisions");
  process.exitCode = await main(process.argv.slice(2), { stateDir });
}
