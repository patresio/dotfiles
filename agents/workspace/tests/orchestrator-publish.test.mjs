// Fluxo de publicação e integração do jev-run. SIMULAÇÃO: o GitHub é um objeto em memória (forge falso); as regras puras
// (mergeGate, ciVerdict, stagingCheck) são testadas diretamente. A homologação com GitHub real fica em orchestration-demo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { main } = await import("../orchestrator/src/cli.ts");
const { mergeGate, ciVerdict, stagingCheck, branchFor, commitMessage } = await import("../orchestrator/src/publish.ts");
const { docsCheck } = await import("../orchestrator/src/docscheck.ts");

const POL = { repo: "o/r", remote: "origin", base: "develop", requiredChecks: ["CI"], merge: { auto: true, targets: ["develop"], method: "squash" }, approvalTargets: ["staging", "main"], ci: { waitSec: 1, pollSec: 0.01, maxFixRuns: 2 } };
const verdict = (v, o = {}) => ({ verdict: v, exitCode: v === "accept" ? 0 : v === "incomplete" ? 1 : 2, reasons: o.reasons ?? [], advisories: [], diffClass: o.diffClass ?? "routine", review: o.review ?? { required: false, satisfied: true }, changes: { files: o.files ?? 1, added: 1, removed: 0, diffHash: "h", base: "HEAD" } });

// ---------- regras puras ----------
const okFacts = () => ({ localSlug: "o/r", localBranch: "feat/x-1", localHead: "aaaa1111", pr: { number: 1, url: "u", state: "OPEN", headSha: "aaaa1111", headRepo: "o/r", headRef: "feat/x-1", baseRef: "develop", mergeable: "MERGEABLE" }, ci: { state: "success", reasons: [] }, deliver: { verdict: "accept", reviewRequired: false, reviewSatisfied: true }, approvedSha: null, mergeRequested: true });
test("mergeGate: tudo válido e autorizado pela política => merge", () => assert.equal(mergeGate(POL, okFacts()).action, "merge"));
test("mergeGate: cada violação bloqueia, sem exceção (identidade, origem protegida, SHA, alvo, conflito, CI, gate, revisão)", () => {
  const cases = [
    [{ localSlug: "outro/repo" }, /identidade/], [{ localBranch: "develop" }, /protegida/],
    [{ pr: { ...okFacts().pr, headSha: "bbbb2222" } }, /SHA do PR/], [{ pr: { ...okFacts().pr, baseRef: "main" } }, /alvo do PR/],
    [{ pr: { ...okFacts().pr, mergeable: "CONFLICTING" } }, /conflitos/], [{ pr: { ...okFacts().pr, state: "MERGED" } }, /estado MERGED/],
    [{ pr: null }, /inexistente/], [{ ci: { state: "failure", reasons: ["falharam: CI"] } }, /CI failure/], [{ ci: { state: "pending", reasons: [] } }, /CI pending/],
    [{ deliver: { verdict: "incomplete", reviewRequired: false, reviewSatisfied: true } }, /gate de entrega: incomplete/],
    [{ deliver: { verdict: "accept", reviewRequired: true, reviewSatisfied: false } }, /revisão independente/], [{ deliver: null }, /sem resposta/],
  ];
  for (const [patch, re] of cases) {
    const d = mergeGate(POL, { ...okFacts(), ...patch });
    assert.equal(d.action, "blocked", JSON.stringify(patch));
    assert.match(d.reasons.join(" | "), re);
  }
});
test("mergeGate: autorização — sem auto exige aprovação do SHA exato; staging/main sempre exigem; alvo fora de targets bloqueia", () => {
  const noAuto = { ...POL, merge: { auto: false } };
  assert.equal(mergeGate(noAuto, okFacts()).action, "needs_approval");
  assert.equal(mergeGate(noAuto, { ...okFacts(), approvedSha: "aaaa1111" }).action, "merge");
  assert.equal(mergeGate(noAuto, { ...okFacts(), approvedSha: "outrosha" }).action, "needs_approval", "aprovação de outro SHA não vale");
  const staging = { ...POL, base: "staging" };
  const f = okFacts(); f.pr.baseRef = "staging";
  assert.equal(mergeGate(staging, f).action, "needs_approval", "staging exige aprovação mesmo com auto");
  assert.equal(mergeGate(staging, { ...f, approvedSha: "aaaa1111" }).action, "merge");
  const other = { ...POL, base: "release-x", merge: { auto: true, targets: ["develop"] } };
  const g = okFacts(); g.pr.baseRef = "release-x";
  assert.equal(mergeGate(other, g).action, "blocked");
});
test("ciVerdict: SHA diferente, sem checks, pendente, exigido ausente, falha e sucesso", () => {
  const c = (checks, headSha = "aaaa1111") => ({ headSha, checks });
  assert.equal(ciVerdict(c([{ name: "CI", state: "success" }], "zzzz"), "aaaa1111", ["CI"]).state, "pending");
  assert.equal(ciVerdict(c([]), "aaaa1111", []).state, "pending");
  assert.equal(ciVerdict(c([{ name: "CI", state: "pending" }]), "aaaa1111", ["CI"]).state, "pending");
  assert.equal(ciVerdict(c([{ name: "lint", state: "success" }]), "aaaa1111", ["CI"]).state, "pending");
  assert.equal(ciVerdict(c([{ name: "CI", state: "failure" }]), "aaaa1111", ["CI"]).state, "failure");
  assert.equal(ciVerdict(c([{ name: "CI", state: "success" }, { name: "x", state: "skipped" }]), "aaaa1111", ["CI"]).state, "success");
});
test("stagingCheck, branchFor e commitMessage", () => {
  assert.equal(stagingCheck(["app/a.js", "docs/x.md"], ["app/", "docs/"]).ok, true);
  assert.match(stagingCheck(["app/a.js", ".env"], []).reasons[0], /sensível/);
  assert.match(stagingCheck(["app/a.js", "outro/b.js"], ["app/"]).reasons[0], /fora do escopo/);
  assert.match(branchFor(POL, "debugging", "Corrigir o Bug Ação!", "d1abc123"), /^fix\/corrigir-o-bug-acao-abc123$/);
  assert.match(commitMessage("fazer algo", "RUN1", "implementation"), /^feat: fazer algo\n\nWorkspace-Run: RUN1/);
});

async function holdRepoLock(w, name) {
  const {spawn}=await import('node:child_process'); const {createHash}=await import('node:crypto');
  import_fs.mkdirSync(join(w.stateDir,'orchestrator/locks'),{recursive:true});
  const file=join(w.stateDir,'orchestrator/locks',createHash('sha1').update(w.repo).digest('hex').slice(0,16)+'.lock');
  const child=spawn('flock',['-n',file,'sh','-c',"printf 'ready\\n'; cat >/dev/null"],{stdio:['pipe','pipe','ignore']});
  const closed=new Promise(resolve=>child.once('close',resolve));
  await new Promise((resolve,reject)=>{child.stdout.once('data',resolve);child.once('error',reject);child.once('exit',code=>{if(code)reject(new Error('fixture lock failed'));});});
  writeFileSync(file,JSON.stringify({pid:child.pid,runId:name,repo:w.repo}));
  return async()=>{child.stdin.end();await closed;};
}

// ---------- grafo com GitHub simulado ----------
function world({ sb = null, ci = [[{ name: "CI", state: "success" }]], verdicts = [verdict("accept")], pol = POL, slug = "o/r", branch = "feature-wt", task = "implementation", execHook } = {}) {
  const st = { branch, head: "sha0", dirty: [], commits: [], remote: {}, prs: [], calls: { commit: 0, push: 0, create: 0, merge: 0, exec: 0, deliver: 0, review: 0 }, ci: [...ci] };
  const stateDir = mkdtempSync(join(tmpdir(), "jev-pub-"));
  const repo = mkdtempSync(join(tmpdir(), "jev-pubrepo-"));
  const pf = join(stateDir, "projects.json");
  writeFileSync(pf, JSON.stringify({ projects: { demo: { paths: [repo], profile: "standard", publish: pol, ...(sb ? { secondBrain: sb } : {}) } } }));
  process.env.JEV_PROJECTS_FILE = pf;
  let vi = 0;
  const forge = {
    slugOf: async () => slug, branch: async () => st.branch, head: async () => st.head, changed: async () => [...st.dirty],
    switchNew: async (_r, b) => { st.branch = b; },
    freshBranch: async (_r, _rm, base, b) => { st.branch = b; st.head = `base-${base}`; st.fresh = (st.fresh ?? 0) + 1; return { sha: st.head }; },
    commit: async (_r, { message }) => { st.calls.commit++; st.head = `sha${st.calls.commit}`; st.dirty = []; st.commits.push(message); return { sha: st.head }; },
    hasRunCommit: async (_r, _b, id) => st.commits.some((m) => m.includes(`Workspace-Run: ${id}`)),
    remoteSha: async (_r, _rm, b) => st.remote[b] ?? null,
    push: async (_r, _rm, b) => { st.calls.push++; st.remote[b] = st.head; for (const p of st.prs) if (p.headRef === b) p.headSha = st.head; return { ok: true }; },
    findPr: async (_p, ref) => st.prs.find((p) => p.headRef === ref) ?? null,
    createPr: async (_p, { base, head }) => { st.calls.create++; const n = 7 + st.prs.length; const pr = { number: n, url: `https://x/pr/${n}`, state: "OPEN", headSha: st.head, headRepo: "o/r", headRef: head.split(":").pop(), baseRef: base, mergeable: "MERGEABLE" }; st.prs.push(pr); return pr; },
    checks: async () => ({ headSha: st.head, checks: st.ci.length > 1 ? st.ci.shift() : st.ci[0] }),
    failedLog: async () => "FAIL: teste x quebrou",
    merge: async (_p, n, { sha }) => { st.calls.merge++; const pr = st.prs.find((p) => p.number === n); if (sha !== pr.headSha) return { ok: false, error: "head divergiu" }; pr.state = "MERGED"; pr.mergeCommit = "merged1"; return { ok: true }; },
  };
  const adapters = {
    forge, sleep: async () => {},
    jev: {
      status: async () => ({ projectMatched: true, requireCriteria: true }), register: async () => ({ baseSha: "sha0" }), route: async () => ({ ok: true, task }),
      evidence: async (_r, c) => ({ command: c, ok: true, exit: 0, summary: "2 pass" }),
      deliver: async () => { st.calls.deliver++; return verdicts[Math.min(vi++, verdicts.length - 1)]; }, reviewCovers: async () => false,
    },
    executor: { run: async ({ prompt }) => { st.calls.exec++; st.lastPrompt = prompt; st.dirty = ["app/a.js"]; execHook?.(st); return { ok: true, costUsd: 0.1, turns: 3, subtype: "success", summary: "feito", timedOut: false, ms: 1, ...(st.ownerQuestion ? { ownerQuestion: st.ownerQuestion } : {}) }; } },
    reviewer: { review: async () => { st.calls.review++; return { ok: true, receipt: "r1", exit: 0, timedOut: false, head: "" }; } },
  };
  return { st, stateDir, repo, adapters };
}
const run = async (w, args) => { const lines = []; const o = console.log; console.log = (s) => lines.push(s); try { var code = await main(args, { stateDir: w.stateDir, adapters: w.adapters }); } finally { console.log = o; } return { code, json: lines.length ? JSON.parse(lines[0]) : null, extra: lines.slice(1).map((l) => JSON.parse(l)) }; };
const start = (w, extra = [], id = "r1") => run(w, ["start", "--repo", w.repo, "--run-id", id, "--goal", "implementar a validação do cadastro", "--accept", "valida cpf;testes passam", "--scope", "app/", "--verify", "node --test app/a.test.js", "--publish", ...extra]);

test("ciclo completo: commit, push, PR, CI verde e merge autorizado pela política => merged", async () => {
  const w = world();
  const r = await start(w);
  assert.equal(r.json.status, "merged", JSON.stringify(r.json.history));
  assert.equal(r.code, 0);
  assert.deepEqual(r.json.history.map((h) => h.step), ["register", "route", "execute", "verify", "judge", "commit", "judge", "push", "pr", "ci", "merge", "confirm", "learn", "finalize"]);
  assert.deepEqual([w.st.calls.commit, w.st.calls.push, w.st.calls.create, w.st.calls.merge], [1, 1, 1, 1]);
  assert.equal(w.st.branch, "feature-wt", "branch de trabalho já não protegida: é reaproveitada, sem criar outra");
  assert.match(w.st.commits[0], /Workspace-Run: r1/);
  assert.equal(r.json.prUrl, "https://x/pr/7");
});
test("worktree em branch protegida: cria branch de trabalho antes do commit; nunca publica na protegida", async () => {
  const w = world({ branch: "develop" });
  const r = await start(w);
  assert.equal(r.json.status, "merged");
  assert.notEqual(w.st.branch, "develop");
  assert.match(w.st.branch, /^feat\//);
});
test("falha de CI volta ao executor com o log, corrige, revalida e integra; limite de correções => pendente", async () => {
  let w = world({ ci: [[{ name: "CI", state: "failure" }], [{ name: "CI", state: "success" }]], verdicts: [verdict("accept")] });
  let r = await start(w);
  assert.equal(r.json.status, "merged", JSON.stringify(r.json.history));
  assert.equal(w.st.calls.exec, 2);
  assert.match(w.st.lastPrompt, /O CI do PR FALHOU[\s\S]*teste x quebrou/);
  assert.equal(w.st.calls.commit, 2, "a correção gera um 2º commit");
  assert.equal(w.st.calls.create, 1, "o PR é reutilizado");
  assert.equal(r.json.ciFixRuns, 1);
  w = world({ ci: [[{ name: "CI", state: "failure" }]] });
  r = await start(w);
  assert.equal(r.json.status, "pending");
  assert.match(r.json.stopReason, /limite de correções \(2\)/);
  assert.equal(w.st.calls.merge, 0, "nunca integra com CI vermelho");
});
test("merge NÃO autorizado pela política: estaciona em awaiting_approval; approve do SHA exato integra; sem aprovação nunca integra", async () => {
  const w = world({ pol: { ...POL, merge: { auto: false } } });
  let r = await start(w);
  assert.equal(r.json.status, "awaiting_approval");
  assert.equal(r.code, 12);
  assert.equal(w.st.calls.merge, 0);
  const sha = r.json.commitSha;
  r = await run(w, ["resume", "r1"]);
  assert.equal(r.json.status, "awaiting_approval", "resume sem aprovação não integra");
  assert.equal(w.st.calls.merge, 0);
  r = await run(w, ["approve", "r1"]);
  assert.equal(r.json.status, "merged");
  assert.equal(w.st.calls.merge, 1);
  assert.equal(r.json.commitSha, sha);
  assert.equal(w.st.calls.commit, 1, "a retomada não refez o commit");
});
test("aprovação perde o efeito se o conteúdo mudar (SHA diferente)", async () => {
  const w = world({ pol: { ...POL, merge: { auto: false } } });
  await start(w);
  w.st.head = "sha-alterado"; // alguém empurrou outro commit depois da validação
  w.st.prs[0].headSha = "sha-alterado";
  const r = await run(w, ["approve", "r1"]);
  assert.equal(r.json.status, "pending");
  assert.match(r.json.stopReason, /merge bloqueado.*SHA/);
  assert.equal(w.st.calls.merge, 0);
});
test("alvo de promoção (staging/main) exige aprovação mesmo com merge automático configurado", async () => {
  const w = world({ pol: { ...POL, base: "staging" } });
  const r = await start(w);
  assert.equal(r.json.status, "awaiting_approval");
  assert.match(r.json.stopReason, /staging exige aprovação/);
  assert.equal(w.st.calls.merge, 0);
});
test("identidade do remoto errada, arquivo sensível e alteração fora do escopo bloqueiam antes de publicar", async () => {
  let w = world({ slug: "outro/repo" });
  let r = await start(w);
  assert.equal(r.json.status, "aborted");
  assert.match(r.json.stopReason, /identidade do remoto/);
  assert.equal(w.st.calls.exec, 0);
  w = world({ execHook: (st) => { st.dirty = ["app/a.js", ".env"]; } });
  r = await start(w);
  assert.equal(r.json.status, "pending");
  assert.match(r.json.stopReason, /sensível/);
  assert.equal(w.st.calls.commit, 0);
  w = world({ execHook: (st) => { st.dirty = ["app/a.js", "infra/deploy.sh"]; } });
  r = await start(w);
  assert.match(r.json.stopReason, /fora do escopo/);
  assert.equal(w.st.calls.push, 0);
});
test("--publish sem política no overlay privado: abortada; worktree suja: abortada", async () => {
  const w = world();
  writeFileSync(process.env.JEV_PROJECTS_FILE, JSON.stringify({ projects: { demo: { paths: [w.repo], profile: "standard" } } }));
  let r = await start(w);
  assert.equal(r.json.status, "aborted");
  assert.match(r.json.stopReason, /sem política de publicação/);
  const w2 = world();
  w2.st.dirty = ["lixo.txt"];
  r = await start(w2);
  assert.match(r.json.stopReason, /alterações prévias/);
});
test("CI pendente: estaciona em waiting_ci (exit 11); tick retoma sem refazer commit/push/PR e integra quando fica verde", async () => {
  const w = world({ ci: [[{ name: "CI", state: "pending" }]] });
  let r = await start(w);
  assert.equal(r.json.status, "waiting_ci");
  assert.equal(r.code, 11);
  assert.deepEqual([w.st.calls.commit, w.st.calls.push, w.st.calls.create], [1, 1, 1]);
  w.st.ci = [[{ name: "CI", state: "success" }]];
  r = await run(w, ["tick"]);
  assert.equal(r.json.resumed.length, 1);
  assert.equal(r.json.resumed[0].exit, 0);
  const s = await run(w, ["status", "r1"]);
  assert.equal(s.json.status, "merged");
  assert.deepEqual([w.st.calls.commit, w.st.calls.push, w.st.calls.create, w.st.calls.merge], [1, 1, 1, 1], "nada foi repetido");
});
test("idempotência após queda: commit/push já feitos não se repetem; PR já integrado é só confirmado", async () => {
  const w = world();
  // simula: o commit existe (queda antes de registrar) e o remoto já tem o SHA
  w.st.commits.push("feat: x\n\nWorkspace-Run: r1\n"); w.st.head = "shaX"; w.st.remote["feat/x"] = "shaX";
  const r = await start(w, [], "r1");
  assert.equal(r.json.status, "merged");
  // o executor deixou arquivos sujos => novo commit; o push só ocorre uma vez e o merge uma vez
  assert.equal(w.st.calls.push, 1);
  assert.equal(w.st.calls.merge, 1);
  // segundo start com o mesmo id é recusado; PR integrado reconhecido ao reconciliar
  assert.equal(w.st.prs[0].state, "MERGED");
});
test("lock por repositório: segunda execução no mesmo repositório é recusada enquanto a primeira vive", async () => {
  const w=world(); const release=await holdRepoLock(w,'outra');
  const errs=[];const original=console.error;console.error=s=>errs.push(s);
  try {
    const result=await run(w,['start','--repo',w.repo,'--run-id','r9','--goal','outra demanda qualquer','--accept','a','--publish']);
    assert.equal(result.code,64);assert.match(errs.join(' '),/ocupado pela execução outra/);
  } finally {console.error=original;await release();}
});
test("revisão independente exigida: entra antes do commit e, após o commit, o gate é reavaliado com a revisão por --base", async () => {
  const w = world({ verdicts: [verdict("review_required", { diffClass: "security_sensitive" }), verdict("accept", { diffClass: "security_sensitive", review: { required: true, satisfied: true, by: "codex" } })] });
  const r = await start(w);
  assert.equal(r.json.status, "merged", JSON.stringify(r.json.history));
  assert.equal(w.st.calls.review, 1);
  assert.deepEqual(r.json.history.slice(4, 9).map((h) => h.step), ["judge", "review", "judge", "commit", "judge"]);
});

// ---------- documentação: decisão do proprietário e validação ----------
test("kind docs: DECISAO_PENDENTE estaciona em awaiting_owner (exit 13), answer retoma com a decisão e a entrega é aceita", async () => {
  const w = world();
  w.st.ownerQuestion = "Usar fila ou eventos síncronos entre os serviços?";
  let r = await run(w, ["start", "--repo", w.repo, "--run-id", "d1", "--kind", "docs", "--goal", "registrar a decisão de mensageria em ADR", "--accept", "ADR com alternativas e consequências", "--scope", "docs/", "--verify", "jev-run docs-check docs/"]);
  assert.equal(r.json.status, "awaiting_owner");
  assert.equal(r.code, 13);
  assert.equal(r.json.ownerQuestion, w.st.ownerQuestion);
  assert.equal(w.st.calls.exec, 1);
  w.st.ownerQuestion = "";
  const bad = await run(w, ["answer", "d1"]);
  assert.equal(bad.code, 64, "answer sem --text é recusado");
  r = await run(w, ["answer", "d1", "--text", "Eventos assíncronos com fila durável."]);
  assert.equal(r.json.status, "accepted");
  assert.match(w.st.lastPrompt, /Decisão do proprietário[\s\S]*Eventos assíncronos/);
  assert.equal(w.st.calls.exec, 2);
});
test("docsCheck: ADR sem seções/status, link quebrado, marcador pendente e fato sem fonte são reprovados; ADR correto passa", () => {
  const root = mkdtempSync(join(tmpdir(), "jev-docs-"));
  const { mkdirSync, writeFileSync: wf } = require_fs();
  mkdirSync(join(root, "docs/adr"), { recursive: true });
  wf(join(root, "docs/adr/0001-fila.md"), "# ADR 0001\nStatus: Proposta\n## Contexto\nx\n## Alternativas\ny\n## Decisão\nz\n## Consequências\nw\n");
  wf(join(root, "docs/adr/0002-ruim.md"), "# ADR 2\nStatus: Talvez\n## Contexto\nTBD\n[x](nao-existe.md)\n## Fatos comprovados\n- a API usa REST\n- usa fila (`src/queue.ts`)\n");
  const ok = docsCheck(["docs/adr/0001-fila.md"], root);
  assert.equal(ok.ok, true, JSON.stringify(ok.problems));
  const bad = docsCheck(["docs/adr/0002-ruim.md"], root);
  const rules = bad.problems.map((p) => p.rule).sort();
  for (const r of ["adr-status", "adr-seção", "link", "pendência-aberta", "fato-sem-fonte"]) assert.ok(rules.includes(r), `faltou ${r}: ${rules}`);
  assert.equal(bad.problems.filter((p) => p.rule === "fato-sem-fonte").length, 1, "só o item sem fonte");
});
function require_fs() { return { mkdirSync: (...a) => import_fs.mkdirSync(...a), writeFileSync: (...a) => import_fs.writeFileSync(...a) }; }
import * as import_fs from "node:fs";

test("Second Brain: após a integração confirmada, o seguimento roda como NOVA execução, em branch nova da base atualizada, e é integrado pelo mesmo caminho", async () => {
  const w = world({ sb: { dir: "second-brain", handoff: "HANDOFF.md", auto: true }, execHook: (st) => { st.dirty = st.fresh ? ["second-brain/HANDOFF.md"] : ["app/a.js"]; } });
  const r = await start(w);
  assert.equal(r.json.status, "merged");
  assert.deepEqual(r.json.followUps.map((f) => f.kind), ["handoff"]);
  const child = await run(w, ["status", "r1-handoff"]);
  assert.equal(child.json.status, "merged", JSON.stringify(child.json.history));
  assert.equal(child.json.kind, "docs");
  assert.equal(w.st.fresh, 1, "branch nova da base atualizada");
  assert.match(w.st.commits.at(-1), /^docs: Atualizar o Second Brain/);
  assert.equal(w.st.calls.create, 2, "dois PRs: o da demanda e o do handoff");
  assert.match(w.st.lastPrompt, /Second Brain|second-brain/);
  // sem secondBrain.auto, nada é disparado sozinho e `handoff` o faz sob demanda
  const w2 = world({ sb: { dir: "second-brain", auto: false } });
  await start(w2);
  assert.equal((await run(w2, ["list"])).json.length, 1);
  const h = await run(w2, ["handoff", "r1"]);
  assert.equal(h.json.followUps.length, 1);
});

test("após o commit, 'incomplete' com revisão exigida e sem recibo cobrindo o commit chama a revisão (--base) antes de desistir", async () => {
  const need = verdict("incomplete", { diffClass: "security_sensitive", review: { required: true, satisfied: false }, reasons: ["evidência anterior ao diff", "revisão independente exigida"] });
  const ok = verdict("accept", { diffClass: "security_sensitive", review: { required: true, satisfied: true, by: "codex" } });
  const w = world({ verdicts: [ok, need, ok] });
  const r = await start(w);
  assert.equal(r.json.status, "merged", JSON.stringify(r.json.history));
  assert.equal(w.st.calls.review, 1);
  assert.deepEqual(r.json.history.slice(5, 9).map((h) => h.step), ["commit", "judge", "review", "judge"]);
});


test("mergeGate rejects a PR from another fork even when branch and SHA match", () => {
  const f = okFacts(); f.pr.headRepo = "other/fork";
  assert.equal(mergeGate(POL, f).action, "blocked");
  delete f.pr.headRepo;
  assert.equal(mergeGate(POL, f).action, "blocked");
});
test("GitHub remote identity requires the exact host", async () => {
  const { parseSlug } = await import("../orchestrator/src/forge.ts");
  for (const u of ["https://github.com/o/r.git", "git@github.com:o/r.git", "ssh://git@github.com/o/r.git"]) assert.equal(parseSlug(u), "o/r");
  for (const u of ["https://evilgithub.com/o/r", "https://github.com.evil/o/r", "https://example.com/github.com/o/r"]) assert.equal(parseSlug(u), null);
});
test("docsCheck rejects an empty scope and accepts an ADR index and bold status", () => {
  const root = mkdtempSync(join(tmpdir(), "jev-docs-regression-"));
  import_fs.mkdirSync(join(root, "docs/adr"), { recursive: true });
  assert.equal(docsCheck(["docs/"], root).ok, false);
  writeFileSync(join(root, "docs/adr/README.md"), "# Architectural decisions\n");
  writeFileSync(join(root, "docs/adr/0001-example.md"), "# ADR\n**Status:** Proposed\n## Context\nA\n## Alternatives\nB\n## Decision\nC\n## Consequences\nD\n");
  const result = docsCheck(["docs/"], root);
  assert.equal(result.ok, true, JSON.stringify(result.problems));
});
test("Second Brain reconciles a child after interruption before its first checkpoint", async () => {
  const w = world({ sb: { dir: "second-brain", auto: false }, execHook: st => { st.dirty = st.fresh ? ["second-brain/HANDOFF.md"] : ["app/a.js"]; } });
  await start(w);
  // Old implementations marked the parent before starting the child; that marker must never hide missing work.
  const parent = join(w.stateDir, "orchestrator/runs/r1.json");
  const record = JSON.parse(import_fs.readFileSync(parent, "utf8"));
  writeFileSync(parent, JSON.stringify({ ...record, followUpsStarted: true }));
  const first = await run(w, ["handoff", "r1"]);
  assert.equal(first.json.followUps[0].exit, 0);
  const calls = { ...w.st.calls };
  await run(w, ["status", "r1"]);
  await run(w, ["handoff", "r1"]);
  assert.deepEqual(w.st.calls, calls, "status and repeated handoff cannot create another PR or execute again");
});

test("production targets always require approval even if overlay omits approvalTargets", () => {
  const f = okFacts(); f.pr.baseRef = "main";
  const p = { ...POL, base: "main", approvalTargets: [], merge: { auto: true, targets: ["main"] } };
  assert.equal(mergeGate(p, f).action, "needs_approval");
  assert.equal(mergeGate(p, { ...f, approvedSha: f.localHead }).action, "merge");
  assert.equal(mergeGate({ ...POL, merge: { auto: "false" } }, okFacts()).action, "needs_approval");
});
test("blocking reviewer findings return to correction before publication", async () => {
  const w = world({ verdicts: [verdict("review_required"), verdict("accept")] });
  w.adapters.reviewer.review = async () => ({ ok: false, receipt: null, exit: 0, timedOut: false, head: "blocking bug", findings: "Missing validation of input.\nREVIEW_RESULT: FAIL" });
  const r = await start(w);
  assert.equal(r.json.status, "merged", JSON.stringify(r.json.history));
  assert.equal(w.st.calls.exec, 2);
  assert.match(w.st.lastPrompt, /Missing validation of input/);
});
test("review without a proven result stays pending", async () => {
  const w = world({ verdicts: [verdict("review_required")] });
  w.adapters.reviewer.review = async () => ({ ok: false, receipt: null, exit: 124, timedOut: true, head: "" });
  const r = await start(w);
  assert.equal(r.json.status, "pending");
  assert.equal(w.st.calls.push, 0);
});

test("reconciliation cannot accept a merged PR from another fork", async () => {
  const w = world();
  const merge = w.adapters.forge.merge;
  w.adapters.forge.merge = async (...args) => {
    const result = await merge(...args);
    w.st.prs[0].headRepo = "other/fork";
    return result;
  };
  const result = await start(w);
  assert.equal(result.json.status, "pending");
  assert.match(result.json.stopReason, /identidade/);
  assert.equal(result.json.mergedSha, undefined);
});
test("changes introduced after commit are never pushed as if tested in that commit", async () => {
  const w = world();
  const commit = w.adapters.forge.commit;
  w.adapters.forge.commit = async (...args) => {
    const result = await commit(...args);
    w.st.dirty = ["app/a.js"];
    return result;
  };
  const result = await start(w);
  assert.equal(result.json.status, "pending");
  assert.equal(w.st.calls.push, 0);
});

test("automatic handoff also runs when the CLI generates the run ID", async () => {
  const w = world({ sb: { dir: "second-brain", auto: true }, execHook: st => { st.dirty = st.fresh ? ["second-brain/HANDOFF.md"] : ["app/a.js"]; } });
  const r = await run(w, ["start", "--repo", w.repo, "--goal", "implementar cadastro", "--accept", "critério comprovado", "--scope", "app/", "--verify", "node --test", "--publish"]);
  assert.equal(r.json.status, "merged");
  assert.equal((await run(w, ["list"])).json.length, 2);
  const calls = { ...w.st.calls };
  await run(w, ["handoff", r.json.runId]);
  assert.deepEqual(w.st.calls, calls);
});

test('tick recovers a run whose index was left running by a process crash', async () => {
  const w = world();
  await start(w,['--interrupt-after','verify']);
  const index = join(w.stateDir,'orchestrator/runs/r1.json');
  const record = JSON.parse(import_fs.readFileSync(index,'utf8'));
  writeFileSync(index,JSON.stringify({...record,status:'running'}));
  await run(w,['tick']);
  const result = await run(w,['status','r1']);
  assert.equal(result.json.status,'merged');
  assert.equal(w.st.calls.exec,1);
  assert.equal(w.st.calls.commit,1);
  assert.equal(w.st.calls.create,1);
});

test('repository aliases share the same live execution lock', async () => {
  const w=world(); const release=await holdRepoLock(w,'holder');
  const alias=join(w.stateDir,'repo-alias');import_fs.symlinkSync(w.repo,alias);
  const original=console.error;console.error=()=>{};
  try {
    for(const path of [w.repo+'/.',alias]) {
      const result=await run(w,['start','--repo',path,'--run-id','alias-run','--goal','implementar cadastro','--accept','critério','--publish']);
      assert.equal(result.code,64);
    }
  } finally {console.error=original;await release();}
  assert.equal(w.st.calls.exec,0);
});
test('real forge stages and commits a rename with spaces without inventing a path', async () => {
  const {execFileSync}=await import('node:child_process');
  const {realForge}=await import('../orchestrator/src/forge.ts');
  const root=mkdtempSync(join(tmpdir(),'lean-rename-'));
  const git=(...a)=>execFileSync('git',['-C',root,...a],{stdio:'pipe'});
  git('init','-q');git('config','user.name','fixture');git('config','user.email','fixture@example.com');
  writeFileSync(join(root,'old name.txt'),'fixture\n');git('add','old name.txt');git('commit','-qm','base');
  git('mv','old name.txt','new name.txt');
  const forge=realForge(); const files=await forge.changed(root);
  assert.deepEqual(files.sort(),['new name.txt','old name.txt']);
  const result=await forge.commit(root,{message:'refactor: rename fixture',paths:files});
  assert.ok(result.sha);assert.deepEqual(await forge.changed(root),[]);
});


test('Portuguese prose using todo is not an unresolved TODO marker', () => {
  const root=mkdtempSync(join(tmpdir(),'lean-doc-prose-'));
  writeFileSync(join(root,'guide.md'),'# Fluxo\nO plano cobre todo o fluxo.\n');
  assert.equal(docsCheck(['guide.md'],root).ok,true);
  writeFileSync(join(root,'guide.md'),'# Fluxo\nTODO: completar a evidência.\n');
  assert.equal(docsCheck(['guide.md'],root).ok,false);
});


test("failed mandatory verification cannot publish even if deliver accepts an earlier successful command", async () => {
  const w=world();
  w.st.calls.evidence=0;
  w.adapters.jev.evidence=async (_r,c)=>{w.st.calls.evidence++;return {command:c,ok:c==='npm test',exit:c==='npm test'?0:2,summary:c==='npm test'?'2 pass':'unrecognized verification command'};};
  const result=await run(w,['start','--repo',w.repo,'--run-id','required-checks','--goal','Complete required checks before publication','--accept','both checks pass','--verify','npm test','--verify','unrecognized-check','--publish']);
  assert.equal(result.code,1);assert.equal(result.json.status,'pending');
  assert.match(result.json.verdict.reasons.join(' '),/verificações obrigatórias sem aprovação: unrecognized-check/);
  assert.deepEqual([w.st.calls.commit,w.st.calls.push,w.st.calls.create,w.st.calls.merge],[0,0,0,0]);
  assert.equal(w.st.calls.exec,1,'failed verification never repeats implementation');
  assert.equal(w.st.calls.evidence,2,'each required check is recorded once');
  assert.match(result.json.stopReason,/evidência ausente ou recusada/);
});

test("report usa evidência da worktree atual e ignora estado legado/estrangeiro", async () => {
  const { loadState, saveState } = await import("../jev/taskstate.ts");
  const { sessionOf } = await import("../orchestrator/src/graph.ts");
  const w = world(); await start(w, [], "scoped-report");
  const sid = sessionOf("scoped-report");
  const own = loadState(w.stateDir, sid, w.repo);
  own.evidence.push({ at: "t", command: "node --test", ok: true, seq: 0, summary: "evidência atual" });
  saveState(w.stateDir, own);
  const other = loadState(w.stateDir, sid, "/another-worktree");
  other.evidence.push({ at: "t", command: "node --test", ok: true, seq: 0, summary: "estrangeira" });
  saveState(w.stateDir, other);
  writeFileSync(join(w.stateDir, "tasks", sid + ".json"), JSON.stringify({ sessionId: sid, evidence: [{ ok: true, summary: "legada" }] }));
  const result = await run(w, ["report", "scoped-report"]);
  assert.equal(result.code, 0);
  assert.deepEqual(result.json.evidencias, [{ ok: true, summary: "evidência atual" }]);
});
