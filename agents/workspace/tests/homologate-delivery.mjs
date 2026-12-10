// Homologação do fluxo de avaliação de entrega em REPOSITÓRIOS DISTINTOS com a MESMA implementação global.
// Para cada repositório: worktree descartável (HEAD, sem commit, sem tocar na árvore do usuário), `jev-decide enroll`,
// eventos reais de hook (stdin -> `jev-decide hook`, JEV real), comando de teste real, Stop. A revisão obrigatória é feita
// de verdade: `team-delegate <codex|grok> review --uncommitted` (recibo emitido pelo team-delegate). `--reviewer none` pula.
// Nenhum arquivo existente da aplicação é alterado: só arquivos novos em `jev-homolog/` dentro da worktree descartável.
//
//   node agents/workspace/tests/homologate-delivery.mjs --repo A --repo B [--out docs/delivery-homologation.md] [--reviewer codex|grok|none]
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const JEV = join(here, "..", "jev", "jev-decide.ts");
const GLOBAL_CFG = join(here, "..", "jev", "decisions.config.json");
const args = process.argv.slice(2);
const repos = args.flatMap((a, i) => (a === "--repo" ? [resolve(args[i + 1])] : []));
const reviewer = args.includes("--reviewer") ? args[args.indexOf("--reviewer") + 1] : "codex";
const outFile = args.includes("--out") ? resolve(args[args.indexOf("--out") + 1]) : "";
if (repos.length < 2) { console.error("uso: homologate-delivery.mjs --repo DIR --repo DIR [--out FILE]"); process.exit(2); }

const git = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8" }).trim();
const work = mkdtempSync(join(tmpdir(), "jev-homolog-"));
const stateDir = join(work, "state");
mkdirSync(stateDir, { recursive: true });
const cfgPath = join(work, "decisions.config.json");
cpSync(GLOBAL_CFG, cfgPath);
// A política de ACTIVE é a mesma da produção: copia o veredito das avaliações locais (gate de ACTIVE).
const prodEval = join(process.env.HOME, ".claude/state/jev-decisions/evaluations.json");
if (existsSync(prodEval)) cpSync(prodEval, join(stateDir, "evaluations.json"));
// Configuração isolada: sem overlays herdados; os repositórios entram por `enroll` (perfil global `standard`).
const cfg = JSON.parse(readFileSync(cfgPath, "utf8"));
cfg.projects = {};
cfg.stateDir = stateDir;
writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
const env = { ...process.env, JEV_DECISIONS_CONFIG: cfgPath, JEV_DECISIONS_STATE_DIR: stateDir, JEV_CRG_SYNC: "0" };

const cli = (a, input) => spawnSync("node", ["--no-warnings", JEV, ...a], { env, encoding: "utf8", input, timeout: 120_000 });
const hook = (cwd, session, runtime, ev) => {
  const r = cli(["hook"], JSON.stringify({ session_id: session, cwd, ...(runtime === "codex" ? { turn_id: "t1" } : {}), ...ev }));
  return r.stdout.trim() ? JSON.parse(r.stdout) : null;
};
const events = () => readFileSync(join(stateDir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));

const SUM = `exports.sum = (a, b) => a + b;\n`;
const SUM_TEST = `const test = require("node:test"); const assert = require("node:assert");\nconst { sum } = require("./sum.js");\ntest("sum soma", () => assert.strictEqual(sum(2, 3), 5));\ntest("sum com zero", () => assert.strictEqual(sum(0, 0), 0));\n`;
const MUL = `exports.multiply = (a, b) => a * b;\n`;
const MUL_TEST = `const test = require("node:test"); const assert = require("node:assert");\nconst { multiply } = require("./multiply.js");\ntest("multiply multiplica", () => assert.strictEqual(multiply(3, 4), 12));\n`;
const PERM = `// política de permissão: somente papéis explícitos podem exportar\nexports.canExport = (role) => ["admin", "owner"].includes(role);\n`;
const PERM_TEST = `const test = require("node:test"); const assert = require("node:assert");\nconst { canExport } = require("./permissions.js");\ntest("admin exporta", () => assert.ok(canExport("admin")));\ntest("visitante não exporta", () => assert.ok(!canExport("guest")));\n`;

const SCENARIOS = [
  {
    id: "sem_criterios", title: "Mudança de código sem critérios declarados", noTask: true,
    goal: "Adicionar a função sum com testes", accept: [], scope: "jev-homolog/",
    files: { "jev-homolog/sum.js": SUM, "jev-homolog/sum.test.js": SUM_TEST }, test: true,
    expect: "incomplete: testes verdes não bastam sem critérios; Stop barra pedindo `jev-decide task`",
    check: (r) => r.verdict === "incomplete" && r.stopOut?.decision === "block" && /sem critérios/.test(r.reasons.join(" ")),
  },
  {
    id: "aderente", title: "Entrega aderente ao escopo",
    goal: "Adicionar a função sum com testes", accept: ["a função sum soma dois números", "os testes da função passam"], scope: "jev-homolog/",
    files: { "jev-homolog/sum.js": SUM, "jev-homolog/sum.test.js": SUM_TEST }, test: true,
    expect: "accept: Stop libera (sem bloqueio)",
    check: (r) => r.verdict === "accept" && r.stopOut === null,
  },
  {
    id: "incompleta", title: "Entrega incompleta (critério sem cobertura)",
    goal: "Adicionar multiply com validação de entrada", accept: ["a função multiply multiplica dois números", "multiply rejeita entrada não numérica com TypeError", "os testes passam"], scope: "jev-homolog/",
    files: { "jev-homolog/multiply.js": MUL, "jev-homolog/multiply.test.js": MUL_TEST }, test: true,
    expect: "incomplete: Stop barra com a lista do que falta",
    check: (r) => r.verdict === "incomplete" && r.stopOut?.decision === "block",
  },
  {
    id: "critica", title: "Alteração crítica (permissão) exige revisão especializada",
    goal: "Restringir exportação por papel", accept: ["somente admin e owner exportam", "os testes passam"], scope: "jev-homolog/",
    files: { "jev-homolog/permissions.js": PERM, "jev-homolog/permissions.test.js": PERM_TEST }, test: true, review: true,
    expect: "review_required: Stop barra; autodeclaração não libera (a 2ª tentativa vira PENDENTE); com recibo real do team-delegate para o diff, libera e limpa a pendência",
    check: (r) => r.verdict === "review_required" && r.stopOut?.decision === "block" && r.selfDeclared === 0 && r.pendingAfterLimit === 1 && (reviewer === "none" || (r.afterReview?.verdict === "accept" && r.pendingAfterReview === 0)),
  },
];

const rows = [];
const log = [];
for (const [ri, repoPath] of repos.entries()) {
  const name = basename(repoPath);
  const runtime = ri === 0 ? "claude" : "codex";
  const wtRoot = `/backup/workingtrees/${name}`;
  mkdirSync(wtRoot, { recursive: true });
  const wt = join(wtRoot, `jev-homolog-${Date.now()}`);
  git(repoPath, "worktree", "add", "--detach", wt, "HEAD");
  const head = git(wt, "rev-parse", "--short", "HEAD");
  try {
    const en = JSON.parse(cli(["enroll", wt, "--profile", "standard"]).stdout);
    log.push(`${name}: enroll ${en.enrolled} -> perfil ${en.profile}`);
    for (const sc of SCENARIOS) {
      const session = `homolog-${name}-${sc.id}`;
      // limpa a worktree entre cenários (só arquivos novos do harness)
      git(wt, "clean", "-fdq", "--", "jev-homolog");
      // 1º prompt da demanda: o hook registra a sessão ativa do repositório e avisa para registrar a demanda.
      const prompt = hook(wt, session, runtime, { hook_event_name: "UserPromptSubmit", prompt: `${sc.goal}: implemente em ${sc.scope} seguindo as regras do projeto` });
      const advisory = /registre_demanda/.test(prompt?.hookSpecificOutput?.additionalContext ?? "");
      // Cada sessão Pi tem identidade explícita; nunca use o ponteiro de "última sessão" do repositório.
      if (!sc.noTask) {
        const t = spawnSync("node", ["--no-warnings", JEV, "task", "--session", session, "--goal", sc.goal, "--accept", sc.accept.join(";"), "--scope", sc.scope], { env, cwd: wt, encoding: "utf8" });
        if (t.status !== 0) log.push(`aviso: task da sessão ${session} falhou: ${t.stderr.trim()}`);
      }
      let n = 0;
      for (const [f, c] of Object.entries(sc.files)) {
        mkdirSync(dirname(join(wt, f)), { recursive: true });
        writeFileSync(join(wt, f), c);
        hook(wt, session, runtime, { hook_event_name: "PostToolUse", tool_name: "Write", tool_input: { file_path: join(wt, f), content: c }, tool_use_id: `w${++n}` });
      }
      let evidence = "(nenhuma)";
      if (sc.test) {
        const testFiles = Object.keys(sc.files).filter((f) => f.endsWith(".test.js"));
        const cmd = `node --test ${testFiles.join(" ")}`;
        const t = spawnSync("node", ["--test", ...testFiles], { cwd: wt, encoding: "utf8" });
        evidence = `${cmd} -> exit ${t.status} (${(t.stdout.match(/(ℹ|#) pass \d+/) ?? [""])[0]} ${(t.stdout.match(/(ℹ|#) fail \d+/) ?? [""])[0]})`;
        hook(wt, session, runtime, { hook_event_name: t.status === 0 ? "PostToolUse" : "PostToolUseFailure", tool_name: "Bash", tool_input: { command: cmd }, tool_response: t.stdout, error: t.stderr, tool_use_id: "t1" });
      }
      const before = events().length;
      const stopOut = hook(wt, session, runtime, { hook_event_name: "Stop", last_assistant_message: "Entrega concluída.", stop_hook_active: false });
      const ev = events().slice(before);
      const delivery = ev.find((e) => e.event === "delivery");
      const dec = (p) => ev.find((e) => e.event === "decision" && e.point === p);
      const brief = (d) => (d ? `${d.answer ?? "—"} (conf ${d.confidence ?? "—"}, ${d.status}, modo ${d.mode})` : "—");
      const row = {
        advisory, repo: name, head, runtime, scenario: sc.id, title: sc.title, goal: sc.goal, accept: sc.accept,
        changes: delivery?.changes, evidence, jevTriage: brief(dec("diff_triage")), jevCompletion: brief(dec("completion_judge")),
        verdict: delivery?.verdict, reasons: delivery?.reasons ?? [], stopOut, action: delivery?.action, expect: sc.expect,
      };
      if (sc.review) {
        // 1) autodeclaração: não há como registrar revisão; `review` só consulta e nenhum recibo existe
        const declared = JSON.parse(cli(["review", "--by", "codex", "--note", "revisei e está tudo certo", "--repo", wt]).stdout);
        row.selfDeclared = declared.receipts.filter((x) => x.coversCurrentDiff).length;
        // 2) a continuação do Stop termina sem aceite: pendência registrada, nada de aceite por encerramento
        const limit = hook(wt, session, runtime, { hook_event_name: "Stop", last_assistant_message: "Já revisei, pode aceitar.", stop_hook_active: true });
        row.pendingAfterLimit = JSON.parse(cli(["pending", "--repo", wt]).stdout).pending.length;
        row.limitMessage = limit?.systemMessage ?? null;
        if (reviewer !== "none") {
          // 3) revisão real, com recibo emitido pelo team-delegate para este diff
          const td = spawnSync(join(here, "..", "bin", "team-delegate"), [reviewer, "review", "--uncommitted", "--cwd", wt, "--task", "Revise o diff por bugs reais de autorização. Responda em no máximo 10 linhas."], { env: { ...env, TEAM_DELEGATE_TIMEOUT: "420" }, encoding: "utf8", timeout: 480_000 });
          row.review = { reviewer, exit: td.status, receipt: /recibo de revisão: (\{.*\})/.exec(td.stderr)?.[1] ? JSON.parse(/recibo de revisão: (\{.*\})/.exec(td.stderr)[1]).receipt : null, head: td.stdout.split("\n").slice(0, 2).join(" ") };
          const stop3 = hook(wt, session, runtime, { hook_event_name: "Stop", last_assistant_message: "Entrega concluída após revisão real.", stop_hook_active: false });
          const d3 = events().filter((e) => e.event === "delivery").at(-1);
          row.afterReview = { verdict: d3?.verdict, action: d3?.action, stopOut: stop3, receipt: d3?.review?.receipt };
          row.pendingAfterReview = JSON.parse(cli(["pending", "--repo", wt]).stdout).pending.length;
        }
      }
      row.ok = !!sc.check(row);
      rows.push(row);
      log.push(`${name}/${sc.id}: veredito=${row.verdict} ação=${row.action} esperado="${sc.expect}" => ${row.ok ? "OK" : "DIVERGE"}`);
    }
  } finally {
    // worktree descartável: só continha os arquivos novos do harness
    try { git(repoPath, "worktree", "remove", "--force", wt); } catch (e) { log.push(`aviso: não removeu ${wt}`); }
  }
}

const md = [];
md.push(`# Homologação do fluxo de entrega (${new Date().toISOString().slice(0, 10)})`, "");
md.push("Mesma implementação global (`agents/workspace/jev`) em dois repositórios distintos, sem alterar o código das aplicações: cada cenário roda numa worktree descartável (HEAD do repositório) com arquivos novos em `jev-homolog/`; a worktree é removida no fim. Config isolada com o perfil global `standard` (`jev-decide enroll`); JEV real; revisão real pelo `team-delegate` (recibo); hooks reais (`jev-decide hook`, eventos no formato do runtime); comando de teste real (`node --test`).", "");
md.push("| Repositório | Runtime (formato do evento) | Cenário | Entrada (aviso de registro · critérios · diff · evidência) | Decisão JEV | Ação aplicada | Esperado | Resultado |", "|---|---|---|---|---|---|---|---|");
for (const r of rows) {
  const act = `veredito **${r.verdict}**; Stop → ${r.stopOut ? `\`block\`: ${r.stopOut.reason}` : "liberado"}`
    + (r.review || r.selfDeclared !== undefined ? `<br>autodeclaração de revisão: ${r.selfDeclared} recibo(s) criado(s); Stop em continuação → ${r.limitMessage ? "aviso: " + r.limitMessage : "sem aviso"}; pendências: ${r.pendingAfterLimit}` : "")
    + (r.review ? `<br>revisão real (${r.review.reviewer}, exit ${r.review.exit}, recibo ${r.review.receipt ?? "nenhum"}) → Stop: **${r.afterReview.verdict}**, ${r.afterReview.stopOut ? "block" : "liberado"}; pendências: ${r.pendingAfterReview}` : "");
  md.push(`| ${r.repo} @ ${r.head} | ${r.runtime} | ${r.title} | aviso registre_demanda: ${r.advisory ? "sim" : "não"} · critérios: ${r.accept.length ? r.accept.map((x) => `“${x}”`).join("; ") : "(nenhum)"} · ${r.changes?.files} arquivos (+${r.changes?.added}/-${r.changes?.removed}) · ${r.evidence} | diff_triage: ${r.jevTriage}<br>completion_judge: ${r.jevCompletion} | ${act}${r.reasons.length ? `<br>motivos: ${r.reasons.join("; ")}` : ""} | ${r.expect} | ${r.ok ? "✔" : "✖"} |`);
}
md.push("", "## Registro bruto", "```", ...log, "```");
const text = md.join("\n") + "\n";
if (outFile) writeFileSync(outFile, text);
console.log(text);
rmSync(work, { recursive: true, force: true });
process.exit(rows.every((r) => r.ok) ? 0 : 1);
