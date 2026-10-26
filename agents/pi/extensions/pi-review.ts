import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

// pi-review — independent review before the agent stops.
//
// When an agent run is about to settle (agent_before_settle) and THIS request
// changed code (files touched since the request started, docs/lockfiles aside),
// this extension:
//   1. runs the project's tests (detected or configured);
//   2. sends the user's request, the project rules (AGENTS.md/CLAUDE.md), the
//      diff and the test output to a separate reviewer model (9router/pi-review,
//      Grok first: idle quota);
//   3. on "fail", appends the findings as a message and returns
//      `continue: true`, so the same agent reworks them ("back to the queue").
//      It keeps going until the reviewer passes: an answer that only
//      describes the fix (no file changed) is sent back again, up to
//      maxIdleRounds in a row.
// Bounded by maxRounds per user request; every failure path is fail-open.
//
// Gate (JEV + Laya): jev-skill-router.shadow.ts publishes each request's
// classification on pi.events ("jev:route", and "laya:route" when the shadow
// call answers). A request is NOT reviewed only when JEV is confident it is a
// simple mechanical/research task and neither JEV nor Laya recommends review.
// Laya can only add a reason to review, never skip one: its complexity scores
// proved unreliable. No classification at all = review (fail-safe).

const execFileAsync = promisify(execFile);

type Config = {
  enabled: boolean;
  provider: string;
  model: string;
  maxRounds: number;
  runTests: boolean;
  testCommand: string | null;
  testTimeoutMs: number;
  reviewTimeoutMs: number;
  maxDiffChars: number;
  maxDocChars: number;
  maxTestOutputChars: number;
  gate: boolean;
  skipMinTaskConfidence: number;
  skipMaxComplexity: number;
  ignorePaths: string[];
  maxIdleRounds: number;
};

type Route = {
  task?: { value?: string; confidence?: number };
  complexity?: { score?: number };
  review?: { probability?: number; recommended?: boolean };
};

type Issue = {
  severity?: string;
  file?: string;
  line?: number | string;
  problem?: string;
  fix?: string;
};

type Verdict = {
  verdict: "pass" | "fail";
  summary?: string;
  issues?: Issue[];
};

const DEFAULT_CONFIG: Config = {
  enabled: true,
  provider: "9router",
  model: "pi-review",
  maxRounds: 5,
  runTests: true,
  testCommand: null,
  testTimeoutMs: 300_000,
  reviewTimeoutMs: 180_000,
  maxDiffChars: 60_000,
  maxDocChars: 12_000,
  maxTestOutputChars: 6_000,
  gate: true,
  skipMinTaskConfidence: 0.8,
  skipMaxComplexity: 1.5,
  // Changes only in these paths are not a code/feature change: no review.
  // Globs without "/" match the file name anywhere; "**" crosses directories.
  ignorePaths: [
    "*.md",
    "*.mdx",
    "*.txt",
    "docs/**",
    "CHANGELOG*",
    "LICENSE*",
    "*.lock",
    "package-lock.json",
    "pnpm-lock.yaml",
    "yarn.lock",
    "bun.lock",
    "bun.lockb",
  ],
  // Rounds in a row where the agent answered a failed review without changing
  // any file before giving up (it described the fix instead of making it).
  maxIdleRounds: 2,
};

const configPath = join(homedir(), ".pi", "agent", "extensions", "pi-review.config.json");

const REVIEW_SYSTEM_PROMPT = `You are an independent senior code reviewer. Another coding agent just finished a task.
Decide whether the work is acceptable BEFORE it is handed back to the user.

Fail ONLY for material problems:
- the change does not do what the user asked, or is incomplete;
- bugs, regressions, or broken behavior visible in the diff;
- tests that fail because of this change;
- behavior changes without tests, when the project rules require tests;
- violations of the project rules (AGENTS.md / CLAUDE.md) shown to you;
- security or data-loss risks.

Do NOT fail for style preferences, naming, or optional refactors.
Test failures clearly unrelated to the diff: mention them, but do not fail for them.

Reply with ONLY a JSON object, no markdown fences:
{"verdict":"pass"|"fail","summary":"one sentence","issues":[{"severity":"high|medium|low","file":"path","line":123,"problem":"what is wrong","fix":"concrete correction"}]}
Use an empty issues array when the verdict is pass.`;

function loadConfig(cwd: string): Config {
  let config = { ...DEFAULT_CONFIG };

  for (const path of [configPath, join(cwd, ".pi", "review.json")]) {
    try {
      config = { ...config, ...(JSON.parse(readFileSync(path, "utf8")) as Partial<Config>) };
    } catch {
      // missing or invalid file: keep previous values
    }
  }

  return config;
}

function clip(text: string, max: number, keep: "head" | "tail" = "head"): string {
  if (text.length <= max) {
    return text;
  }

  return keep === "head"
    ? `${text.slice(0, max)}\n[... ${text.length - max} chars omitted ...]`
    : `[... ${text.length - max} chars omitted ...]\n${text.slice(-max)}`;
}

async function run(
  cwd: string,
  file: string,
  args: string[],
  timeoutMs = 30_000,
): Promise<{ code: number; output: string }> {
  try {
    const { stdout, stderr } = await execFileAsync(file, args, {
      cwd,
      timeout: timeoutMs,
      maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", CI: "1" },
    });
    return { code: 0, output: `${stdout}${stderr}` };
  } catch (error: any) {
    const output = `${error?.stdout ?? ""}${error?.stderr ?? ""}`;
    return {
      code: typeof error?.code === "number" ? error.code : 1,
      output: error?.killed ? `${output}\n[timeout after ${timeoutMs}ms]` : output,
    };
  }
}

async function gitRoot(cwd: string): Promise<string | null> {
  const { code, output } = await run(cwd, "git", ["rev-parse", "--show-toplevel"]);
  return code === 0 ? output.trim() : null;
}

async function headSha(root: string): Promise<string | null> {
  const { code, output } = await run(root, "git", ["rev-parse", "HEAD"]);
  return code === 0 ? output.trim() : null;
}

type Snapshot = Map<string, string>;

// Changed/untracked files relative to `base`, with a hash of their current
// content. Taken when a request starts and again when it settles: only files
// whose hash differs were touched by THIS request, so edits that were already
// in the tree (other work in progress) never trigger or pollute a review.
async function treeSnapshot(root: string, base: string | null): Promise<Snapshot> {
  const tracked = (await run(root, "git", ["diff", "--name-only", "--no-renames", base ?? "HEAD"])).output;
  const untracked = (await run(root, "git", ["ls-files", "--others", "--exclude-standard"])).output;
  const snapshot: Snapshot = new Map();

  for (const file of new Set(`${tracked}\n${untracked}`.split("\n").filter(Boolean))) {
    let hash = "deleted";
    try {
      hash = sha256(readFileSync(join(root, file)));
    } catch {
      // deleted or unreadable: keep the marker
    }
    snapshot.set(file, hash);
  }

  return snapshot;
}

function touchedFiles(start: Snapshot, now: Snapshot): string[] {
  const touched = new Set<string>();
  for (const [file, hash] of now) {
    if (start.get(file) !== hash) touched.add(file);
  }
  // Present at start but clean now: the request reverted it.
  for (const file of start.keys()) {
    if (!now.has(file)) touched.add(file);
  }
  return [...touched].sort((a, b) => a.localeCompare(b));
}

async function diffFor(root: string, base: string | null, files: string[], maxChars: number): Promise<string> {
  const diff = (await run(root, "git", ["diff", "--no-color", "--no-ext-diff", base ?? "HEAD", "--", ...files])).output;
  const untracked = (await run(root, "git", ["ls-files", "--others", "--exclude-standard", "--", ...files])).output
    .split("\n")
    .filter(Boolean)
    .slice(0, 50);

  let extra = "";
  for (const file of untracked) {
    try {
      extra += `\n--- new file: ${file}\n${clip(readFileSync(join(root, file), "utf8"), 8_000)}`;
    } catch {
      extra += `\n--- new file: ${file} (unreadable)`;
    }
  }

  return clip(`${diff}${extra}`, maxChars);
}

function globToRegExp(glob: string): RegExp {
  let source = "";
  for (let i = 0; i < glob.length; i++) {
    const char = glob[i];
    if (char === "*" && glob[i + 1] === "*") {
      const crossesDir = glob[i + 2] === "/";
      source += crossesDir ? "(?:.*/)?" : ".*";
      i += crossesDir ? 2 : 1;
    } else if (char === "*") {
      source += "[^/]*";
    } else if (char === "?") {
      source += "[^/]";
    } else {
      source += char.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }
  }
  return new RegExp(glob.includes("/") ? `^${source}$` : `(?:^|/)${source}$`);
}

function codeFiles(files: string[], ignorePaths: string[]): string[] {
  const ignored = ignorePaths.map(globToRegExp);
  return files.filter((file) => !ignored.some((pattern) => pattern.test(file)));
}

function detectTestCommand(root: string): string | null {
  const has = (path: string) => existsSync(join(root, path));

  if (has("package.json")) {
    try {
      const script = JSON.parse(readFileSync(join(root, "package.json"), "utf8"))?.scripts?.test;
      if (typeof script === "string" && !script.includes("no test specified")) {
        if (has("pnpm-lock.yaml")) return "pnpm test";
        if (has("bun.lock") || has("bun.lockb")) return "bun run test";
        if (has("yarn.lock")) return "yarn test";
        return "npm test --silent";
      }
    } catch {
      // invalid package.json: try the other runners
    }
  }

  if (has("tests/run-tests.sh")) return "bash tests/run-tests.sh";
  if (has("Makefile") && /^test:/m.test(readFileSync(join(root, "Makefile"), "utf8"))) return "make test";
  if (has("go.mod")) return "go test ./...";
  if (has("Cargo.toml")) return "cargo test";
  if (has("pyproject.toml") || has("pytest.ini")) return "pytest -q";
  return null;
}

function projectRules(root: string, maxChars: number): string {
  const parts: string[] = [];

  for (const name of ["AGENTS.md", "CLAUDE.md"]) {
    try {
      parts.push(`### ${name}\n${readFileSync(join(root, name), "utf8")}`);
    } catch {
      // not present
    }
  }

  return clip(parts.join("\n\n"), maxChars);
}

export function parseVerdict(text: string): Verdict | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) {
    return null;
  }

  try {
    const parsed = JSON.parse(text.slice(start, end + 1));
    if (parsed?.verdict !== "pass" && parsed?.verdict !== "fail") {
      return null;
    }
    return {
      verdict: parsed.verdict,
      summary: typeof parsed.summary === "string" ? parsed.summary : undefined,
      issues: Array.isArray(parsed.issues) ? parsed.issues : [],
    };
  } catch {
    return null;
  }
}

function sha256(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

function gateDecision(
  config: Config,
  jev: Route | undefined,
  laya: Route | undefined,
): { review: boolean; reason: string } {
  if (!config.gate) {
    return { review: true, reason: "gate desligado" };
  }
  if (!jev) {
    return { review: true, reason: "sem classificação do JEV" };
  }
  if (jev.review?.recommended) {
    return { review: true, reason: "JEV recomenda revisão" };
  }
  if (laya?.review?.recommended) {
    return { review: true, reason: "Laya recomenda revisão" };
  }

  const task = jev.task?.value ?? "unknown";
  const confidence = jev.task?.confidence ?? 0;
  const complexity = jev.complexity?.score ?? 4;
  const simple =
    (task === "mechanical" || task === "research") &&
    confidence >= config.skipMinTaskConfidence &&
    complexity <= config.skipMaxComplexity;

  return simple
    ? { review: false, reason: `tarefa ${task} simples (JEV ${confidence.toFixed(2)}, complexidade ${complexity.toFixed(1)}/4)` }
    : { review: true, reason: `${task}, complexidade ${complexity.toFixed(1)}/4` };
}

function describeRoute(label: string, route: Route | undefined): string {
  if (!route) {
    return `${label}: (no classification)`;
  }
  const review = route.review?.probability;
  return `${label}: task=${route.task?.value ?? "?"} (${(route.task?.confidence ?? 0).toFixed(2)}) complexity=${(route.complexity?.score ?? 0).toFixed(1)}/4 review_probability=${typeof review === "number" ? review.toFixed(2) : "?"}`;
}

function formatFeedback(
  verdict: Verdict,
  round: number,
  maxRounds: number,
  lastRound: boolean,
  idle = false,
): string {
  const lines = [`[PI-REVIEW] Revisão independente — rodada ${round}/${maxRounds}: REPROVADO`];
  if (idle) {
    lines.push("Nenhum arquivo mudou desde a revisão anterior: os problemas abaixo continuam abertos.");
  }
  if (verdict.summary) {
    lines.push(`Resumo: ${verdict.summary}`);
  }
  lines.push("", "Problemas encontrados:");

  (verdict.issues ?? []).forEach((issue, index) => {
    const where = [issue.file, issue.line].filter((value) => value !== undefined && value !== "").join(":");
    lines.push(
      `${index + 1}. [${issue.severity ?? "?"}]${where ? ` ${where}` : ""} — ${issue.problem ?? "(sem descrição)"}`,
    );
    if (issue.fix) {
      lines.push(`   Correção: ${issue.fix}`);
    }
  });

  lines.push(
    "",
    lastRound
      ? "Limite de rodadas atingido: NÃO corrija automaticamente. Explique ao usuário o que ficou pendente."
      : [
          "Implemente AGORA as correções acima: edite os arquivos e rode os testes.",
          "Não responda só descrevendo o que vai fazer — esta revisão só avança quando o código muda.",
          "Se algum item estiver errado, explique por quê e corrija os demais.",
        ].join("\n"),
  );

  return lines.join("\n");
}

export default function piReview(pi: ExtensionAPI) {
  // Subagent processes (pi-subagents) load this extension too; only the main
  // session reviews, otherwise every child would review its own slice.
  if (process.env.PI_SUBAGENT_CHILD === "1") {
    return;
  }

  let sessionEnabled: boolean | null = null;
  let request = "";
  let requestHash = "";
  // Keyed by prompt hash: the router may publish before this extension's own
  // before_agent_start runs (load order), so keep the last few, not one slot.
  const jevRoutes = new Map<string, Route>();
  const layaRoutes = new Map<string, Route>();

  const remember = (map: Map<string, Route>) => (data: unknown) => {
    const { promptHash, route } = (data ?? {}) as { promptHash?: string; route?: Route };
    if (!promptHash || !route) {
      return;
    }
    map.set(promptHash, route);
    while (map.size > 20) {
      map.delete(map.keys().next().value as string);
    }
  };
  pi.events.on("jev:route", remember(jevRoutes));
  pi.events.on("laya:route", remember(layaRoutes));
  let baseSha: string | null = null;
  let startSnapshot: Snapshot = new Map();
  let rounds = 0;
  let idleRounds = 0;
  let lastReviewedHash: string | null = null;
  let lastFailed: Verdict | null = null;

  const resetCycle = () => {
    rounds = 0;
    idleRounds = 0;
    lastReviewedHash = null;
    lastFailed = null;
  };

  pi.on("session_start", async () => {
    request = "";
    baseSha = null;
    startSnapshot = new Map();
    resetCycle();
  });

  // A new user request opens a new review cycle; continuations started by
  // this extension do not reset the round counter.
  pi.on("before_agent_start", async (event, ctx) => {
    if (event.messageType !== "user") {
      return;
    }

    request = event.prompt?.trim() ?? "";
    requestHash = sha256(request);
    resetCycle();

    const root = await gitRoot(ctx.cwd);
    baseSha = root ? await headSha(root) : null;
    startSnapshot = root ? await treeSnapshot(root, baseSha) : new Map();
  });

  pi.on("agent_before_settle", async (event, ctx) => {
    const config = loadConfig(ctx.cwd);
    const enabled = sessionEnabled ?? config.enabled;

    // rounds >= maxRounds: the findings already went back to the user; a new
    // review would restart the loop the limit exists to stop.
    if (!enabled || event.outcome !== "completed" || !request || rounds >= config.maxRounds) {
      return;
    }

    try {
      const root = await gitRoot(ctx.cwd);
      if (!root) {
        return;
      }

      const touched = touchedFiles(startSnapshot, await treeSnapshot(root, baseSha));
      const files = codeFiles(touched, config.ignorePaths);
      if (files.length === 0) {
        // Questions, research, or only docs/lockfiles: not a code change.
        if (touched.length > 0 && rounds === 0) {
          ctx.ui.notify(`pi-review: pulado — só docs/arquivos ignorados (${touched.length})`, "info");
        }
        return;
      }

      const diff = await diffFor(root, baseSha, files, config.maxDiffChars);
      const diffHash = sha256(diff);

      // Same diff as the last failed review: the agent answered without
      // changing code (described the fix instead of making it). Send the
      // findings back, up to maxIdleRounds in a row, then hand over to the user.
      if (diffHash === lastReviewedHash) {
        if (!lastFailed) {
          return; // already approved or skipped
        }
        idleRounds += 1;
        if (idleRounds >= config.maxIdleRounds) {
          ctx.ui.notify(
            `pi-review: o agente respondeu ${idleRounds}x sem alterar arquivos; revisão encerrada com pendências.`,
            "warning",
          );
          lastFailed = null;
          return;
        }
        return {
          entries: [
            {
              type: "custom_message",
              customType: "pi-review",
              content: formatFeedback(lastFailed, rounds, config.maxRounds, false, true),
              display: true,
              details: { verdict: lastFailed, round: rounds, idle: idleRounds },
            },
          ],
          continue: true,
        };
      }
      idleRounds = 0;

      // Only the first review of a request is gated; once findings went back
      // to the agent, its fixes are always checked.
      const jev = jevRoutes.get(requestHash);
      const laya = layaRoutes.get(requestHash);
      if (rounds === 0) {
        const gate = gateDecision(config, jev, laya);
        if (!gate.review) {
          lastReviewedHash = diffHash;
          ctx.ui.notify(`pi-review: pulado — ${gate.reason}`, "info");
          return {
            entries: [{ type: "custom", customType: "pi-review", data: { verdict: "skipped", reason: gate.reason } }],
          };
        }
      }

      const model = ctx.modelRegistry.find(config.provider, config.model);
      if (!model) {
        ctx.ui.notify(`pi-review: modelo ${config.provider}/${config.model} indisponível, revisão pulada.`, "warning");
        return;
      }

      let tests = "No test command detected; tests were not run.";
      const testCommand = config.runTests ? (config.testCommand ?? detectTestCommand(root)) : null;
      if (testCommand) {
        ctx.ui.setStatus("pi-review", `pi-review: testes (${testCommand})…`);
        const result = await run(root, "bash", ["-c", testCommand], config.testTimeoutMs);
        tests = `Command: ${testCommand}\nExit code: ${result.code}\n${clip(result.output, config.maxTestOutputChars, "tail")}`;
      }

      ctx.ui.setStatus("pi-review", "pi-review: revisando…");
      const payload = [
        "## User request",
        request,
        "",
        "## Project rules",
        projectRules(root, config.maxDocChars) || "(no AGENTS.md / CLAUDE.md)",
        "",
        "## Request classification (JEV official, Laya shadow)",
        describeRoute("JEV", jev),
        describeRoute("Laya", laya),
        "",
        "## Test results",
        tests,
        "",
        `## Changes made by the agent in this request (${files.length} file(s))`,
        diff,
      ].join("\n");

      const signal = ctx.signal
        ? AbortSignal.any([ctx.signal, AbortSignal.timeout(config.reviewTimeoutMs)])
        : AbortSignal.timeout(config.reviewTimeoutMs);

      const response = await ctx.modelRegistry.complete(
        model,
        {
          systemPrompt: REVIEW_SYSTEM_PROMPT,
          messages: [{ role: "user", content: payload, timestamp: Date.now() }],
        },
        { signal },
      );

      const text = response.content
        .flatMap((part) => (part.type === "text" ? [part.text] : []))
        .join("");
      const verdict = parseVerdict(text);

      if (!verdict) {
        ctx.ui.notify("pi-review: resposta do revisor ilegível, revisão pulada.", "warning");
        return;
      }

      lastReviewedHash = diffHash;
      lastFailed = verdict.verdict === "fail" ? verdict : null;

      if (verdict.verdict === "pass") {
        ctx.ui.notify(`pi-review: aprovado${verdict.summary ? ` — ${verdict.summary}` : ""}`, "info");
        return {
          entries: [{ type: "custom", customType: "pi-review", data: { verdict: "pass", round: rounds } }],
        };
      }

      rounds += 1;
      const lastRound = rounds >= config.maxRounds;

      if (lastRound) {
        ctx.ui.notify(`pi-review: ainda reprovado após ${rounds} rodada(s); devolvendo a você.`, "warning");
        lastFailed = null; // the last round only reports; no idle push-back after it
      }

      return {
        entries: [
          {
            type: "custom_message",
            customType: "pi-review",
            content: formatFeedback(verdict, rounds, config.maxRounds, lastRound),
            display: true,
            details: { verdict, round: rounds },
          },
        ],
        // One more pass of the same agent with the findings in context. On the
        // last round the agent still runs once, but only to report pending items.
        continue: true,
      };
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) {
        ctx.ui.notify(`pi-review: falhou (${error instanceof Error ? error.message : String(error)}), revisão pulada.`, "warning");
      }
      return;
    } finally {
      ctx.ui.setStatus("pi-review", undefined);
    }
  });

  pi.registerCommand("pi-review", {
    description: "Revisão automática ao fim de cada tarefa: /pi-review on|off|status",
    handler: async (args, ctx) => {
      const arg = String(args ?? "").trim().toLowerCase();
      const config = loadConfig(ctx.cwd);

      if (arg === "on" || arg === "off") {
        sessionEnabled = arg === "on";
      }

      const enabled = sessionEnabled ?? config.enabled;
      const root = await gitRoot(ctx.cwd);
      const testCommand = root ? (config.testCommand ?? detectTestCommand(root)) : null;

      ctx.ui.notify(
        [
          `pi-review: ${enabled ? "ligado" : "desligado"}${sessionEnabled === null ? "" : " (nesta sessão)"}`,
          `revisor: ${config.provider}/${config.model} · rodadas máx.: ${config.maxRounds}`,
          `testes: ${config.runTests ? (testCommand ?? "nenhum detectado") : "desligados"}`,
          `gate JEV/Laya: ${config.gate ? `ligado (pula mecânica/pesquisa ≥ ${config.skipMinTaskConfidence} e complexidade ≤ ${config.skipMaxComplexity})` : "desligado"}`,
          `rodadas nesta tarefa: ${rounds} (sem mudança seguidas: ${idleRounds}/${config.maxIdleRounds})`,
          `ignorados: ${config.ignorePaths.join(" ")}`,
        ].join("\n"),
        "info",
      );
    },
  });
}
