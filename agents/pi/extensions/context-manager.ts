import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type { ClassifierQuestion } from "@earendil-works/pi-ai";

import {
  convertToLlm,
  serializeConversation,
} from "@earendil-works/pi-coding-agent";

import { MongoClient, type Db } from "mongodb";

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir, hostname } from "node:os";
import { join } from "node:path";

type Config = {
  mongoUri: string;

  softThreshold: number;
  hardThreshold: number;
  // Teto da janela usada no cálculo dos limiares. 0 = janela real do modelo.
  // Contexto grande deixa cada chamada mais lenta e cara mesmo com cache.
  maxContextTokens: number;

  recentFraction: number;
  minRecentTurns: number;
  minToolChars: number;

  rawTtlHours: number;

  jevProvider: string;
  jevModel: string;

  summaryProvider: string;
  summaryModel: string;
  // Tentados em ordem quando summaryModel falha.
  summaryFallbacks: {
    provider: string;
    model: string;
  }[];
  summaryMaxTokens: number;
};

type Retention = "elide" | "summarize" | "keep";

type Decision = {
  retention: Retention;
  confidence: number;
  critical: boolean;
  criticalProbability: number;
};

type ProjectIdentity = {
  projectKey: string;
  remote: string;
  branch: string;
  headCommit: string;
  clean: boolean;
};

type Stats = {
  mongoOnline: boolean;

  contextPercent: number | null;
  contextTokens: number | null;
  contextWindow: number | null;

  // Last context-management pass.
  candidates: number;
  classified: number;
  elided: number;
  summarize: number;
  kept: number;
  charsSaved: number;

  // Cumulative semantic decisions for this session.
  uniqueCandidates: number;
  uniqueClassified: number;
  totalElide: number;
  totalSummarize: number;
  totalKeep: number;

  // Elision economy.
  elisionPasses: number;
  uniqueElisionSavedTokens: number;
  cumulativeAvoidedInputTokens: number;

  // JEV / compaction.
  jevCalls: number;
  compactions: number;

  // Real coding-model provider usage.
  mainModelCalls: number;
  actualInputTokens: number;
  actualOutputTokens: number;
  actualCacheReadTokens: number;
  actualCacheWriteTokens: number;
  actualTotalTokens: number;
  actualCostUsd: number;

  // Real summarizer-provider usage.
  summaryCalls: number;
  summaryInputTokens: number;
  summaryOutputTokens: number;
  summaryCacheReadTokens: number;
  summaryCacheWriteTokens: number;
  summaryTotalTokens: number;
  summaryCostUsd: number;

  // Observed compaction results.
  lastCompactionBeforeTokens: number;
  lastCompactionAfterTokens: number;
  lastCompactionSavedTokens: number;
  totalCompactionSavedTokens: number;

  restoredSummary: boolean;
};

const configPath = join(
  homedir(),
  ".pi",
  "agent",
  "extensions",
  "context-manager.config.json",
);

const defaultConfig: Config = {
  mongoUri: "",
  softThreshold: 60,
  hardThreshold: 85,
  maxContextTokens: 0,
  recentFraction: 0.3,
  minRecentTurns: 2,
  minToolChars: 4000,
  rawTtlHours: 48,
  jevProvider: "typesafe",
  jevModel: "jev-latest",
  summaryProvider: "9router",
  summaryModel: "cx/gpt-6-luna",
  summaryFallbacks: [
    { provider: "9router", model: "gcli/grok-4.7-build-fast" },
    { provider: "9router", model: "pi-main" },
  ],
  summaryMaxTokens: 8192,
};

// Recalcula a porcentagem sobre min(janela do modelo, maxContextTokens), para
// que soft/hard disparem por tamanho absoluto também em modelos de janela enorme.
export function cappedUsage(usage: any, maxContextTokens: number): any {
  if (!usage || !(maxContextTokens > 0) || !usage.contextWindow) return usage;
  const window = Math.min(usage.contextWindow, maxContextTokens);
  if (window === usage.contextWindow) return usage;
  const percent =
    typeof usage.tokens === "number" ? (usage.tokens / window) * 100 : usage.percent;
  return { ...usage, contextWindow: window, percent };
}

// Fail open: config ausente ou inválida não pode impedir o pi de carregar.
// Sem mongoUri, a persistência fica desligada (getDb cai no catch).
function loadConfig(): Config {
  try {
    const parsed = JSON.parse(
      readFileSync(configPath, "utf8"),
    ) as Partial<Config>;

    // Segredos (mongoUri com usuário/senha) ficam fora do repositório, em
    // ~/.pi/agent/context-manager.local.json (chmod 600). Ausente: usa o versionado.
    let local: Partial<Config> = {};
    try {
      local = JSON.parse(
        readFileSync(
          join(homedir(), ".pi", "agent", "context-manager.local.json"),
          "utf8",
        ),
      ) as Partial<Config>;
    } catch {
      // sem override local
    }

    return { ...defaultConfig, ...parsed, ...local };
  } catch (error) {
    console.error(
      `[context-manager] config inválida em ${configPath}, usando defaults:`,
      error,
    );
    return defaultConfig;
  }
}

const config = loadConfig();

function shell(
  cwd: string,
  args: string[],
): string {
  try {
    return execFileSync(
      args[0],
      args.slice(1),
      {
        cwd,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      },
    ).trim();
  } catch {
    return "";
  }
}

function projectIdentity(
  cwd: string,
): ProjectIdentity {
  const remote =
    shell(cwd, [
      "git",
      "config",
      "--get",
      "remote.origin.url",
    ]) || cwd;

  const branch =
    shell(cwd, [
      "git",
      "branch",
      "--show-current",
    ]) || "detached";

  const headCommit =
    shell(cwd, [
      "git",
      "rev-parse",
      "HEAD",
    ]) || "unknown";

  const dirty =
    shell(cwd, [
      "git",
      "status",
      "--porcelain",
    ]);

  const normalizedRemote = remote
    .replace(/^git@github\.com:/, "github:")
    .replace(/^https:\/\/github\.com\//, "github:")
    .replace(/\.git$/, "");

  return {
    projectKey: normalizedRemote,
    remote,
    branch,
    headCommit,
    clean: dirty.length === 0,
  };
}

function textContent(
  content: any,
): string {
  if (typeof content === "string") {
    return content;
  }

  if (!Array.isArray(content)) {
    return "";
  }

  return content
    .flatMap((item) => (item?.type === "text" ? [item.text ?? ""] : []))
    .join("\n");
}

function messageChars(
  message: AgentMessage,
): number {
  return textContent(
    (message as any).content,
  ).length;
}

function estimateTokens(
  message: AgentMessage,
): number {
  return Math.ceil(
    messageChars(message) / 4,
  );
}

function excerpt(
  text: string,
): string {
  const normalized =
    text.replace(/\s+/g, " ").trim();

  if (normalized.length <= 1200) {
    return normalized;
  }

  return [
    normalized.slice(0, 700),
    "...",
    normalized.slice(-400),
  ].join("\n");
}

function hash(
  value: string,
): string {
  return createHash("sha256")
    .update(value)
    .digest("hex")
    .slice(0, 24);
}

function recentStartIndex(
  messages: AgentMessage[],
  recentTokenBudget: number,
  minRecentTurns: number,
): number {
  let tokens = 0;
  let userTurns = 0;

  for (
    let i = messages.length - 1;
    i >= 0;
    i--
  ) {
    const message = messages[i];

    tokens += estimateTokens(message);

    if (message.role === "user") {
      userTurns += 1;
    }

    if (
      tokens >= recentTokenBudget &&
      userTurns >= minRecentTurns
    ) {
      return i;
    }
  }

  return 0;
}

function eventKeyFor(
  sessionId: string,
  message: any,
): string {
  return hash([
    sessionId,
    message.toolCallId ?? "",
    message.toolName ?? "",
    message.timestamp ?? "",
  ].join("|"));
}

function toolStub(
  message: any,
  chars: number,
  decision: Decision,
): string {
  const status =
    message.isError
      ? "error"
      : "success";

  return [
    "[old tool output elided]",
    `tool=${message.toolName ?? "unknown"}`,
    `status=${status}`,
    `original_chars=${chars}`,
    `retention=${decision.retention}`,
    "Re-run or re-read if exact detail is needed.",
  ].join("\n");
}

function errorText(
  error: unknown,
): string {
  return error instanceof Error
    ? error.message
    : String(error);
}

function assistantText(
  response: any,
): string {
  if (!Array.isArray(response?.content)) {
    return "";
  }

  return response.content
    .flatMap((item: any) => (item?.type === "text" ? [item.text ?? ""] : []))
    .join("\n")
    .trim();
}

export default function contextManager(
  pi: ExtensionAPI,
) {
  let client: MongoClient | null = null;
  let db: Db | null = null;

  let mongoDownUntil = 0;

  const decisionCache =
    new Map<string, Decision>();

  const seenCandidateKeys =
    new Set<string>();

  const accountedDecisionKeys =
    new Set<string>();

  const accountedElisionKeys =
    new Set<string>();

  let compactionInFlight = false;
  let restoredSummaryId: string | null = null;

  let pendingGeneratedTelemetryId:
    string | null = null;

  let pendingPostCompaction:
    {
      telemetryId: string;
      tokensBefore: number;
    }
    | null = null;

  const stats: Stats = {
    mongoOnline: false,

    contextPercent: null,
    contextTokens: null,
    contextWindow: null,

    candidates: 0,
    classified: 0,
    elided: 0,
    summarize: 0,
    kept: 0,
    charsSaved: 0,

    uniqueCandidates: 0,
    uniqueClassified: 0,
    totalElide: 0,
    totalSummarize: 0,
    totalKeep: 0,

    elisionPasses: 0,
    uniqueElisionSavedTokens: 0,
    cumulativeAvoidedInputTokens: 0,

    jevCalls: 0,
    compactions: 0,

    mainModelCalls: 0,
    actualInputTokens: 0,
    actualOutputTokens: 0,
    actualCacheReadTokens: 0,
    actualCacheWriteTokens: 0,
    actualTotalTokens: 0,
    actualCostUsd: 0,

    summaryCalls: 0,
    summaryInputTokens: 0,
    summaryOutputTokens: 0,
    summaryCacheReadTokens: 0,
    summaryCacheWriteTokens: 0,
    summaryTotalTokens: 0,
    summaryCostUsd: 0,

    lastCompactionBeforeTokens: 0,
    lastCompactionAfterTokens: 0,
    lastCompactionSavedTokens: 0,
    totalCompactionSavedTokens: 0,

    restoredSummary: false,
  };

  function resetSessionStats(): void {
    const mongoOnline =
      stats.mongoOnline;

    Object.assign(
      stats,
      {
        mongoOnline,

        contextPercent: null,
        contextTokens: null,
        contextWindow: null,

        candidates: 0,
        classified: 0,
        elided: 0,
        summarize: 0,
        kept: 0,
        charsSaved: 0,

        uniqueCandidates: 0,
        uniqueClassified: 0,
        totalElide: 0,
        totalSummarize: 0,
        totalKeep: 0,

        elisionPasses: 0,
        uniqueElisionSavedTokens: 0,
        cumulativeAvoidedInputTokens: 0,

        jevCalls: 0,
        compactions: 0,

        mainModelCalls: 0,
        actualInputTokens: 0,
        actualOutputTokens: 0,
        actualCacheReadTokens: 0,
        actualCacheWriteTokens: 0,
        actualTotalTokens: 0,
        actualCostUsd: 0,

        summaryCalls: 0,
        summaryInputTokens: 0,
        summaryOutputTokens: 0,
        summaryCacheReadTokens: 0,
        summaryCacheWriteTokens: 0,
        summaryTotalTokens: 0,
        summaryCostUsd: 0,

        lastCompactionBeforeTokens: 0,
        lastCompactionAfterTokens: 0,
        lastCompactionSavedTokens: 0,
        totalCompactionSavedTokens: 0,

        restoredSummary: false,
      } satisfies Stats,
    );

    decisionCache.clear();
    seenCandidateKeys.clear();
    accountedDecisionKeys.clear();
    accountedElisionKeys.clear();

    compactionInFlight = false;
    restoredSummaryId = null;
    pendingGeneratedTelemetryId = null;
    pendingPostCompaction = null;
  }

  function accountDecisions(
    candidates: any[],
  ): void {
    for (
      const candidate of candidates
    ) {
      if (
        !seenCandidateKeys.has(
          candidate.eventKey,
        )
      ) {
        seenCandidateKeys.add(
          candidate.eventKey,
        );

        stats.uniqueCandidates += 1;
      }

      const decision =
        decisionCache.get(
          candidate.eventKey,
        );

      if (
        !decision ||
        accountedDecisionKeys.has(
          candidate.eventKey,
        )
      ) {
        continue;
      }

      accountedDecisionKeys.add(
        candidate.eventKey,
      );

      stats.uniqueClassified += 1;

      if (
        decision.retention ===
        "elide"
      ) {
        stats.totalElide += 1;
      } else if (
        decision.retention ===
        "summarize"
      ) {
        stats.totalSummarize += 1;
      } else {
        stats.totalKeep += 1;
      }
    }
  }

  function telemetrySnapshot() {
    return {
      context: {
        percent:
          stats.contextPercent,

        tokens:
          stats.contextTokens,

        window:
          stats.contextWindow,
      },

      decisions: {
        uniqueCandidates:
          stats.uniqueCandidates,

        uniqueClassified:
          stats.uniqueClassified,

        elide:
          stats.totalElide,

        summarize:
          stats.totalSummarize,

        keep:
          stats.totalKeep,
      },

      elision: {
        passes:
          stats.elisionPasses,

        uniqueSavedTokensEstimated:
          stats.uniqueElisionSavedTokens,

        cumulativeAvoidedInputTokensEstimated:
          stats.cumulativeAvoidedInputTokens,
      },

      jevCalls:
        stats.jevCalls,

      compactions:
        stats.compactions,

      providerUsage: {
        calls:
          stats.mainModelCalls,

        input:
          stats.actualInputTokens,

        output:
          stats.actualOutputTokens,

        cacheRead:
          stats.actualCacheReadTokens,

        cacheWrite:
          stats.actualCacheWriteTokens,

        total:
          stats.actualTotalTokens,

        costUsd:
          stats.actualCostUsd,
      },

      summaryUsage: {
        calls:
          stats.summaryCalls,

        input:
          stats.summaryInputTokens,

        output:
          stats.summaryOutputTokens,

        cacheRead:
          stats.summaryCacheReadTokens,

        cacheWrite:
          stats.summaryCacheWriteTokens,

        total:
          stats.summaryTotalTokens,

        costUsd:
          stats.summaryCostUsd,
      },

      compaction: {
        before:
          stats.lastCompactionBeforeTokens,

        afterObserved:
          stats.lastCompactionAfterTokens,

        savedObserved:
          stats.lastCompactionSavedTokens,

        totalSavedObserved:
          stats.totalCompactionSavedTokens,
      },

      updatedAt:
        new Date(),
    };
  }

  async function persistSessionTelemetry(
    ctx: any,
  ): Promise<void> {
    const database =
      await getDb();

    if (!database) {
      return;
    }

    const identity =
      projectIdentity(ctx.cwd);

    const sessionId =
      ctx.sessionManager.getSessionId();

    try {
      await database
        .collection("sessions")
        .updateOne(
          {
            projectKey:
              identity.projectKey,

            sessionId,
          },
          {
            $set: {
              telemetry:
                telemetrySnapshot(),

              lastSeenAt:
                new Date(),
            },
          },
        );
    } catch {
      // fail-open
    }
  }

  async function measurePostCompaction(
    ctx: any,
    usage: any,
  ): Promise<void> {
    if (
      !pendingPostCompaction ||
      usage?.tokens === null ||
      usage?.tokens === undefined
    ) {
      return;
    }

    const pending =
      pendingPostCompaction;

    const after =
      Number(usage.tokens);

    const saved =
      Math.max(
        0,
        pending.tokensBefore -
          after,
      );

    const rate =
      pending.tokensBefore > 0
        ? (
            saved /
            pending.tokensBefore
          ) * 100
        : 0;

    stats.lastCompactionBeforeTokens =
      pending.tokensBefore;

    stats.lastCompactionAfterTokens =
      after;

    stats.lastCompactionSavedTokens =
      saved;

    stats.totalCompactionSavedTokens +=
      saved;

    const database =
      await getDb();

    if (database) {
      try {
        await database
          .collection("metrics")
          .updateOne(
            {
              telemetryId:
                pending.telemetryId,
            },
            {
              $set: {
                status:
                  "measured",

                postCompactionObservedTokens:
                  after,

                observedCompactionSavedTokens:
                  saved,

                observedCompressionRatePct:
                  rate,

                measuredAt:
                  new Date(),

                telemetry:
                  telemetrySnapshot(),
              },
            },
          );
      } catch {
        // fail-open
      }
    }

    pendingPostCompaction =
      null;
  }

  async function getDb(): Promise<Db | null> {
    if (
      db &&
      client
    ) {
      return db;
    }

    if (
      Date.now() <
      mongoDownUntil
    ) {
      return null;
    }

    try {
      client = new MongoClient(
        config.mongoUri,
        {
          serverSelectionTimeoutMS: 1500,
          connectTimeoutMS: 1500,
        },
      );

      await client.connect();

      db = client.db();

      await db.command({
        ping: 1,
      });

      stats.mongoOnline = true;

      return db;
    } catch {
      stats.mongoOnline = false;

      mongoDownUntil =
        Date.now() + 30_000;

      try {
        await client?.close();
      } catch {
        // fail-open
      }

      client = null;
      db = null;

      return null;
    }
  }

  async function upsertSession(
    ctx: any,
  ): Promise<void> {
    const database =
      await getDb();

    if (!database) {
      return;
    }

    const identity =
      projectIdentity(ctx.cwd);

    const sessionId =
      ctx.sessionManager.getSessionId();

    await database
      .collection("sessions")
      .updateOne(
        {
          projectKey:
            identity.projectKey,
          sessionId,
        },
        {
          $set: {
            ...identity,

            sessionId,
            machine: hostname(),

            lastSeenAt:
              new Date(),
          },

          $setOnInsert: {
            createdAt:
              new Date(),
          },
        },
        {
          upsert: true,
        },
      );
  }

  async function loadCachedDecisions(
    ctx: any,
    candidates: any[],
  ): Promise<void> {
    const missing =
      candidates.filter(
        (candidate) =>
          !decisionCache.has(
            candidate.eventKey,
          ),
      );

    if (missing.length === 0) {
      return;
    }

    const database =
      await getDb();

    if (!database) {
      return;
    }

    const keys =
      missing.map(
        (candidate) =>
          candidate.eventKey,
      );

    const existing =
      await database
        .collection("events")
        .find({
          eventKey: {
            $in: keys,
          },
        })
        .project({
          eventKey: 1,
          decision: 1,
        })
        .toArray();

    for (
      const document of existing
    ) {
      if (
        document.eventKey &&
        document.decision
      ) {
        decisionCache.set(
          document.eventKey,
          document.decision as Decision,
        );
      }
    }
  }

  async function classifyMissing(
    ctx: any,
    candidates: any[],
  ): Promise<void> {
    const missing =
      candidates.filter(
        (candidate) =>
          !decisionCache.has(
            candidate.eventKey,
          ),
      );

    if (missing.length === 0) {
      return;
    }

    const jev =
      ctx.modelRegistry.findOfType(
        "classifier",
        config.jevProvider,
        config.jevModel,
      );

    if (!jev) {
      return;
    }

    for (
      let offset = 0;
      offset < missing.length;
      offset += 8
    ) {
      const batch =
        missing.slice(
          offset,
          offset + 8,
        );

      const stateCandidates =
        batch.map(
          (candidate, index) => ({
            id: index,

            tool:
              candidate.toolName,

            isError:
              candidate.isError,

            chars:
              candidate.chars,

            ageMessages:
              candidate.ageMessages,

            excerpt:
              candidate.excerpt,
          }),
        );

      const questions:
        Record<string, ClassifierQuestion> = {};

      for (
        let i = 0;
        i < batch.length;
        i++
      ) {
        questions[
          `retention_${i}`
        ] = {
          type: "choice",

          instructions:
            `Decide how old tool result ${i} should be handled while preserving enough context to continue the coding task.`,

          criteria: {
            elide:
              "The exact output is stale, low-value, duplicated, or easy to reproduce by re-running/re-reading. A short stub is sufficient.",

            summarize:
              "The exact output is too large to keep long-term, but it contains decisions, findings, errors, test outcomes, or state that should be preserved in the next structured summary.",

            keep:
              "The exact output remains immediately important and should stay verbatim in the current context.",
          },
        };

        questions[
          `critical_${i}`
        ] = {
          type: "bool",

          instructions:
            `Would losing the exact details of tool result ${i} create a material risk of continuing the coding task incorrectly?`,

          criteria: {
            true:
              "Exact details are currently critical.",
            false:
              "A stub or structured summary is sufficient.",
          },
        };
      }

      try {
        const result =
          await ctx.modelRegistry.classify(
            jev,
            {
              state: {
                project:
                  projectIdentity(
                    ctx.cwd,
                  ).projectKey,

                candidates:
                  stateCandidates,
              },

              questions,
            },
            {
              signal:
                ctx.signal,
            },
          );

        stats.jevCalls += 1;

        if (
          result.stopReason !==
          "stop"
        ) {
          continue;
        }

        for (
          let i = 0;
          i < batch.length;
          i++
        ) {
          const retentionAnswer:
            any =
            result.answers[
              `retention_${i}`
            ];

          const criticalAnswer:
            any =
            result.answers[
              `critical_${i}`
            ];

          const confidence =
            retentionAnswer
              ?.confidence ?? 0;

          const criticalProbability =
            criticalAnswer
              ?.probability ?? 0;

          let retention:
            Retention = "keep";

          if (
            criticalProbability >=
            0.75
          ) {
            retention = "keep";
          } else if (
            confidence >= 0.60 &&
            [
              "elide",
              "summarize",
              "keep",
            ].includes(
              retentionAnswer
                ?.choice,
            )
          ) {
            retention =
              retentionAnswer.choice;
          }

          if (
            batch[i].isError &&
            retention === "elide"
          ) {
            retention =
              "summarize";
          }

          const decision:
            Decision = {
            retention,
            confidence,
            critical:
              criticalProbability >=
              0.75,
            criticalProbability,
          };

          decisionCache.set(
            batch[i].eventKey,
            decision,
          );
        }
      } catch {
        // Fail open.
        // Missing decisions remain KEEP.
      }
    }
  }

  async function persistCandidates(
    ctx: any,
    candidates: any[],
  ): Promise<void> {
    const database =
      await getDb();

    if (!database) {
      return;
    }

    const identity =
      projectIdentity(ctx.cwd);

    const sessionId =
      ctx.sessionManager.getSessionId();

    const expiresAt =
      new Date(
        Date.now() +
          config.rawTtlHours *
            60 *
            60 *
            1000,
      );

    const operations =
      candidates
        .map((candidate) => {
          const decision =
            decisionCache.get(
              candidate.eventKey,
            );

          if (!decision) {
            return null;
          }

          return {
            updateOne: {
              filter: {
                projectKey:
                  identity.projectKey,

                sessionId,

                eventKey:
                  candidate.eventKey,
              },

              update: {
                $set: {
                  projectKey:
                    identity.projectKey,

                  sessionId,
                  branch:
                    identity.branch,

                  headCommit:
                    identity.headCommit,

                  machine:
                    hostname(),

                  eventKey:
                    candidate.eventKey,

                  toolName:
                    candidate.toolName,

                  toolCallId:
                    candidate.toolCallId,

                  isError:
                    candidate.isError,

                  chars:
                    candidate.chars,

                  excerpt:
                    candidate.excerpt,

                  raw:
                    candidate.raw,

                  decision,

                  updatedAt:
                    new Date(),

                  expiresAt,
                },

                $setOnInsert: {
                  createdAt:
                    new Date(),
                },
              },

              upsert: true,
            },
          };
        })
        .filter(Boolean) as any[];

    if (
      operations.length > 0
    ) {
      try {
        await database
          .collection("events")
          .bulkWrite(
            operations,
            {
              ordered: false,
            },
          );
      } catch {
        // fail-open
      }
    }
  }

  async function decide(
    messages: AgentMessage[],
    ctx: any,
    usage: any,
  ) {
    const recentBudget =
      Math.floor(
        usage.contextWindow *
          config.recentFraction,
      );

    const recentStart =
      recentStartIndex(
        messages,
        recentBudget,
        config.minRecentTurns,
      );

    const sessionId =
      ctx.sessionManager.getSessionId();

    const candidates: any[] =
      [];

    for (
      let i = 0;
      i < recentStart;
      i++
    ) {
      const message:
        any =
        messages[i];

      if (
        message.role !==
        "toolResult"
      ) {
        continue;
      }

      const raw =
        textContent(
          message.content,
        );

      const chars =
        raw.length;

      if (
        chars <
        config.minToolChars
      ) {
        continue;
      }

      candidates.push({
        index: i,

        eventKey:
          eventKeyFor(
            sessionId,
            message,
          ),

        toolCallId:
          message.toolCallId,

        toolName:
          message.toolName,

        isError:
          Boolean(
            message.isError,
          ),

        chars,
        raw,

        excerpt:
          excerpt(raw),

        ageMessages:
          messages.length -
          i -
          1,
      });
    }

    stats.candidates =
      candidates.length;

    await loadCachedDecisions(
      ctx,
      candidates,
    );

    await classifyMissing(
      ctx,
      candidates,
    );

    accountDecisions(
      candidates,
    );

    await persistCandidates(
      ctx,
      candidates,
    );

    return {
      candidates,
      recentStart,
    };
  }

  pi.on(
    "session_start",
    async (_event, ctx) => {
      resetSessionStats();

      await upsertSession(
        ctx,
      );
    },
  );

  pi.on(
    "context",
    async (event, ctx) => {
      const usage =
        cappedUsage(ctx.getContextUsage(), config.maxContextTokens);

      if (!usage) {
        return;
      }

      stats.contextPercent =
        usage.percent;

      stats.contextTokens =
        usage.tokens;

      stats.contextWindow =
        usage.contextWindow;

      if (
        usage.percent === null ||
        usage.percent <
          config.softThreshold
      ) {
        return;
      }

      const {
        candidates,
      } = await decide(
        event.messages,
        ctx,
        usage,
      );

      if (
        candidates.length === 0
      ) {
        return;
      }

      const replacements =
        new Map<number, any>();

      let elided = 0;
      let summarize = 0;
      let kept = 0;
      let charsSaved = 0;
      let classified = 0;

      for (
        const candidate of candidates
      ) {
        const decision =
          decisionCache.get(
            candidate.eventKey,
          );

        if (!decision) {
          kept += 1;
          continue;
        }

        classified += 1;

        if (
          decision.retention ===
          "elide"
        ) {
          const original:
            any =
            event.messages[
              candidate.index
            ];

          const stub =
            toolStub(
              original,
              candidate.chars,
              decision,
            );

          replacements.set(
            candidate.index,
            {
              ...original,

              content: [
                {
                  type: "text",
                  text: stub,
                },
              ],
            },
          );

          const savedChars =
            Math.max(
              0,
              candidate.chars -
                stub.length,
            );

          charsSaved +=
            savedChars;

          if (
            !accountedElisionKeys.has(
              candidate.eventKey,
            )
          ) {
            accountedElisionKeys.add(
              candidate.eventKey,
            );

            stats.uniqueElisionSavedTokens +=
              Math.ceil(
                savedChars / 4,
              );
          }

          elided += 1;
        } else if (
          decision.retention ===
          "summarize"
        ) {
          summarize += 1;
        } else {
          kept += 1;
        }
      }

      stats.classified =
        classified;

      stats.elided =
        elided;

      stats.summarize =
        summarize;

      stats.kept =
        kept;

      stats.charsSaved =
        charsSaved;

      if (
        replacements.size > 0
      ) {
        stats.elisionPasses += 1;

        stats.cumulativeAvoidedInputTokens +=
          Math.ceil(
            charsSaved / 4,
          );
      }

      if (
        replacements.size === 0
      ) {
        return;
      }

      return {
        messages:
          event.messages.map(
            (
              message,
              index,
            ) =>
              replacements.get(
                index,
              ) ??
              message,
          ),
      };
    },
  );

  pi.on(
    "message_end",
    (event) => {
      const message:
        any =
        event.message;

      if (
        message?.role !==
          "assistant" ||
        !message.usage
      ) {
        return;
      }

      const usage =
        message.usage;

      stats.mainModelCalls += 1;

      stats.actualInputTokens +=
        Number(
          usage.input ?? 0,
        );

      stats.actualOutputTokens +=
        Number(
          usage.output ?? 0,
        );

      stats.actualCacheReadTokens +=
        Number(
          usage.cacheRead ?? 0,
        );

      stats.actualCacheWriteTokens +=
        Number(
          usage.cacheWrite ?? 0,
        );

      stats.actualTotalTokens +=
        Number(
          usage.totalTokens ?? 0,
        );

      stats.actualCostUsd +=
        Number(
          usage.cost?.total ?? 0,
        );
    },
  );

  pi.on(
    "turn_end",
    async (_event, ctx) => {
      const usage =
        cappedUsage(ctx.getContextUsage(), config.maxContextTokens);

      if (usage) {
        stats.contextPercent =
          usage.percent;

        stats.contextTokens =
          usage.tokens;

        stats.contextWindow =
          usage.contextWindow;
      }

      await measurePostCompaction(
        ctx,
        usage,
      );

      await persistSessionTelemetry(
        ctx,
      );
    },
  );

  pi.on(
    "agent_settled",
    async (_event, ctx) => {
      const usage =
        cappedUsage(ctx.getContextUsage(), config.maxContextTokens);

      if (
        !usage ||
        usage.percent === null
      ) {
        return;
      }

      if (
        usage.percent <
          config.hardThreshold ||
        compactionInFlight
      ) {
        return;
      }

      compactionInFlight =
        true;

      ctx.compact({
        customInstructions:
          "Use the Context Manager structured coding summary.",

        onComplete: () => {
          compactionInFlight =
            false;
        },

        onError: () => {
          compactionInFlight =
            false;
        },
      });
    },
  );

  pi.on(
    "session_before_compact",
    async (event, ctx) => {
      const {
        messagesToSummarize,
        turnPrefixMessages,
        tokensBefore,
        firstKeptEntryId,
        previousSummary,
      } =
        event.preparation;

      const summaryTargets = [
        {
          provider:
            config.summaryProvider,

          model:
            config.summaryModel,
        },

        ...config.summaryFallbacks,
      ];

      // Sem resumo próprio o pi cai na compactação nativa; avisa em vez
      // de falhar calado (pi-memory ficou fora do ar dias sem ninguém ver).
      const warnSummaryFailed = (
        failures: string[],
      ) => {
        if (event.signal.aborted) {
          return;
        }

        ctx.ui.notify(
          [
            "Context Manager: resumo próprio falhou, usando compactação nativa do pi.",
            ...failures.map(
              (failure) =>
                `- ${failure}`,
            ),
          ].join("\n"),
          "warning",
        );
      };

      try {
        const allMessages = [
          ...messagesToSummarize,
          ...turnPrefixMessages,
        ];

        const usage = {
          contextWindow:
            ctx.model
              ?.contextWindow ??
            128000,

          tokens:
            tokensBefore,

          percent: 1,
        };

        const {
          candidates,
        } = await decide(
          allMessages,
          ctx,
          usage,
        );

        const replacements =
          new Map<number, any>();

        for (
          const candidate of candidates
        ) {
          const decision =
            decisionCache.get(
              candidate.eventKey,
            );

          if (
            decision
              ?.retention ===
            "elide"
          ) {
            const original:
              any =
              allMessages[
                candidate.index
              ];

            replacements.set(
              candidate.index,
              {
                ...original,

                content: [
                  {
                    type: "text",

                    text:
                      toolStub(
                        original,
                        candidate.chars,
                        decision,
                      ),
                  },
                ],
              },
            );
          }
        }

        const reducedMessages =
          allMessages.map(
            (
              message,
              index,
            ) =>
              replacements.get(
                index,
              ) ??
              message,
          );

        const conversationText =
          serializeConversation(
            convertToLlm(
              reducedMessages,
            ),
          );

        const previous =
          previousSummary
            ? [
                "",
                "## Previous summary",
                previousSummary,
              ].join("\n")
            : "";

        const prompt = `
You are compacting a coding agent session.

Produce TEXT ONLY.
Do not call tools.

Update the previous summary when one exists.
Keep still-true facts.
Drop stale facts.
Do not transcribe the conversation.

Preserve exact:
- file paths
- function/class names
- commands when operationally important
- error messages when unresolved
- test results
- architectural decisions
- constraints
- branch/commit state
- immediate next action

Use exactly these headings:

## Goal
## Current phase
## Files touched
## Decisions / constraints
## Done
## Tests / validation
## Pending
## Errors & fixes
## Current state
## Next step
${previous}

## Events to compact

${conversationText}
`.trim();

        let response:
          | Awaited<
              ReturnType<
                typeof ctx.modelRegistry.complete
              >
            >
          | undefined;

        let summary = "";

        let summaryLabel = "";

        const failures: string[] = [];

        for (
          const target of summaryTargets
        ) {
          const label =
            `${target.provider}/${target.model}`;

          const model =
            ctx.modelRegistry.find(
              target.provider,
              target.model,
            );

          if (!model) {
            failures.push(
              `${label}: modelo não encontrado`,
            );

            continue;
          }

          try {
            const attempt =
              await ctx.modelRegistry.complete(
                model,
                {
                  messages: [
                    {
                      role: "user",
                      content: [
                        {
                          type: "text",
                          text: prompt,
                        },
                      ],
                      timestamp:
                        Date.now(),
                    },
                  ],
                },
                {
                  maxTokens:
                    config.summaryMaxTokens,

                  signal:
                    event.signal,
                },
              );

            const text =
              attempt.stopReason ===
              "stop"
                ? assistantText(
                    attempt,
                  )
                : "";

            if (text) {
              response = attempt;
              summary = text;
              summaryLabel = label;
              break;
            }

            failures.push(
              `${label}: ${attempt.errorMessage ?? `stopReason=${attempt.stopReason}`}`,
            );
          } catch (error) {
            failures.push(
              `${label}: ${errorText(error)}`,
            );
          }

          if (event.signal.aborted) {
            return;
          }
        }

        if (!response) {
          warnSummaryFailed(
            failures,
          );

          return;
        }

        if (failures.length > 0) {
          ctx.ui.notify(
            [
              `Context Manager: resumo gerado pelo fallback ${summaryLabel}.`,
              ...failures.map(
                (failure) =>
                  `- ${failure}`,
              ),
            ].join("\n"),
            "warning",
          );
        }

        stats.summaryCalls += 1;

        stats.summaryInputTokens +=
          Number(
            response.usage?.input ??
              0,
          );

        stats.summaryOutputTokens +=
          Number(
            response.usage?.output ??
              0,
          );

        stats.summaryCacheReadTokens +=
          Number(
            response.usage
              ?.cacheRead ?? 0,
          );

        stats.summaryCacheWriteTokens +=
          Number(
            response.usage
              ?.cacheWrite ?? 0,
          );

        stats.summaryTotalTokens +=
          Number(
            response.usage
              ?.totalTokens ?? 0,
          );

        stats.summaryCostUsd +=
          Number(
            response.usage
              ?.cost?.total ?? 0,
          );

        const identity =
          projectIdentity(
            ctx.cwd,
          );

        const sessionId =
          ctx.sessionManager
            .getSessionId();

        const telemetryId =
          hash(
            [
              sessionId,
              identity.headCommit,
              String(tokensBefore),
              String(Date.now()),
            ].join("|"),
          );

        pendingGeneratedTelemetryId =
          telemetryId;

        stats.lastCompactionBeforeTokens =
          tokensBefore;

        const database =
          await getDb();

        if (database) {
          try {
            await database
              .collection(
                "summaries",
              )
              .insertOne({
                projectKey:
                  identity.projectKey,

                remote:
                  identity.remote,

                branch:
                  identity.branch,

                headCommit:
                  identity.headCommit,

                clean:
                  identity.clean,

                sessionId,

                telemetryId,

                status:
                  "generated",

                machine:
                  hostname(),

                summary,

                summaryModel:
                  summaryLabel,

                tokensBefore,

                firstKeptEntryId,

                createdAt:
                  new Date(),
              });

            await database
              .collection(
                "metrics",
              )
              .insertOne({
                kind:
                  "compaction",

                status:
                  "generated",

                telemetryId,

                projectKey:
                  identity.projectKey,

                sessionId,

                branch:
                  identity.branch,

                headCommit:
                  identity.headCommit,

                machine:
                  hostname(),

                contextTokens:
                  tokensBefore,

                contextTokensBefore:
                  tokensBefore,

                decisions: {
                  uniqueCandidates:
                    stats.uniqueCandidates,

                  uniqueClassified:
                    stats.uniqueClassified,

                  elide:
                    stats.totalElide,

                  summarize:
                    stats.totalSummarize,

                  keep:
                    stats.totalKeep,
                },

                elision: {
                  passes:
                    stats.elisionPasses,

                  uniqueSavedTokensEstimated:
                    stats.uniqueElisionSavedTokens,

                  cumulativeAvoidedInputTokensEstimated:
                    stats.cumulativeAvoidedInputTokens,
                },

                jevCalls:
                  stats.jevCalls,

                providerUsage: {
                  calls:
                    stats.mainModelCalls,

                  input:
                    stats.actualInputTokens,

                  output:
                    stats.actualOutputTokens,

                  cacheRead:
                    stats.actualCacheReadTokens,

                  cacheWrite:
                    stats.actualCacheWriteTokens,

                  total:
                    stats.actualTotalTokens,

                  costUsd:
                    stats.actualCostUsd,
                },

                summaryUsage: {
                  calls:
                    stats.summaryCalls,

                  input:
                    stats.summaryInputTokens,

                  output:
                    stats.summaryOutputTokens,

                  cacheRead:
                    stats.summaryCacheReadTokens,

                  cacheWrite:
                    stats.summaryCacheWriteTokens,

                  total:
                    stats.summaryTotalTokens,

                  costUsd:
                    stats.summaryCostUsd,
                },

                createdAt:
                  new Date(),
              });
          } catch {
            // fail-open
          }
        }

        return {
          compaction: {
            summary,

            firstKeptEntryId,

            tokensBefore,

            usage:
              response.usage,

            details: {
              contextManager: true,

              contextTelemetryId:
                telemetryId,

              projectKey:
                identity.projectKey,

              branch:
                identity.branch,

              headCommit:
                identity.headCommit,
            },
          },
        };
      } catch (error) {
        // Let Pi native compaction take over.
        warnSummaryFailed([
          errorText(error),
        ]);

        return;
      }
    },
  );

  pi.on(
    "before_agent_start",
    async (_event, ctx) => {
      if (
        restoredSummaryId
      ) {
        return;
      }

      const database =
        await getDb();

      if (!database) {
        return;
      }

      const identity =
        projectIdentity(
          ctx.cwd,
        );

      if (
        !identity.clean ||
        identity.headCommit ===
          "unknown"
      ) {
        return;
      }

      const sessionId =
        ctx.sessionManager
          .getSessionId();

      try {
        const latest =
          await database
            .collection(
              "summaries",
            )
            .findOne(
              {
                projectKey:
                  identity.projectKey,

                branch:
                  identity.branch,

                headCommit:
                  identity.headCommit,

                clean: true,

                sessionId: {
                  $ne: sessionId,
                },
              },
              {
                sort: {
                  createdAt: -1,
                },
              },
            );

        if (!latest) {
          return;
        }

        restoredSummaryId =
          String(latest._id);

        stats.restoredSummary =
          true;

        return {
          message: {
            customType:
              "context-ledger-restore",

            display: false,

            content: [
              "[Shared project context from another compatible Pi session]",
              `repository=${identity.projectKey}`,
              `branch=${identity.branch}`,
              `head=${identity.headCommit}`,
              "",
              latest.summary,
              "",
              "Treat this as prior project context, not as proof that the current working tree still contains uncommitted changes.",
            ].join("\n"),

            details: {
              source:
                "mongodb",

              summaryId:
                String(
                  latest._id,
                ),
            },
          },
        };
      } catch {
        return;
      }
    },
  );

  pi.on(
    "session_compact",
    async (event, ctx) => {
      compactionInFlight =
        false;

      stats.compactions += 1;

      const details:
        any =
        event.compactionEntry
          .details;

      const telemetryId =
        details
          ?.contextTelemetryId ??
        pendingGeneratedTelemetryId;

      if (telemetryId) {
        pendingPostCompaction = {
          telemetryId,

          tokensBefore:
            Number(
              event.compactionEntry
                .tokensBefore ?? 0,
            ),
        };
      }

      const database =
        await getDb();

      if (
        database &&
        telemetryId
      ) {
        try {
          await database
            .collection("metrics")
            .updateOne(
              {
                telemetryId,
              },
              {
                $set: {
                  status:
                    "applied",

                  compactionEntryId:
                    event
                      .compactionEntry
                      .id,

                  compactionReason:
                    event.reason,

                  appliedAt:
                    new Date(),
                },
              },
            );

          await database
            .collection("summaries")
            .updateOne(
              {
                telemetryId,
              },
              {
                $set: {
                  status:
                    "applied",

                  compactionEntryId:
                    event
                      .compactionEntry
                      .id,

                  appliedAt:
                    new Date(),
                },
              },
            );
        } catch {
          // fail-open
        }
      }

      pendingGeneratedTelemetryId =
        null;

      await persistSessionTelemetry(
        ctx,
      );
    },
  );

  pi.on(
    "session_compact_failed",
    async (event, ctx) => {
      compactionInFlight =
        false;

      const telemetryId =
        pendingGeneratedTelemetryId;

      const database =
        await getDb();

      if (
        database &&
        telemetryId
      ) {
        try {
          await database
            .collection("metrics")
            .updateOne(
              {
                telemetryId,
              },
              {
                $set: {
                  status:
                    "failed",

                  errorMessage:
                    event.errorMessage,

                  aborted:
                    event.aborted,

                  failedAt:
                    new Date(),
                },
              },
            );

          await database
            .collection("summaries")
            .updateOne(
              {
                telemetryId,
              },
              {
                $set: {
                  status:
                    "failed",

                  failedAt:
                    new Date(),
                },
              },
            );
        } catch {
          // fail-open
        }
      }

      pendingGeneratedTelemetryId =
        null;

      pendingPostCompaction =
        null;

      await persistSessionTelemetry(
        ctx,
      );
    },
  );

  pi.on(
    "session_shutdown",
    async () => {
      try {
        await client?.close();
      } catch {
        // ignore
      }
    },
  );

  pi.registerCommand(
    "context-task",
    {
      description:
        "Mark the current session objective as success, failed or abandoned",

      handler:
        async (args, ctx) => {
          const parts =
            args
              .trim()
              .split(/\s+/)
              .filter(Boolean);

          const result =
            parts.shift()
              ?.toLowerCase();

          if (
            !result ||
            ![
              "success",
              "failed",
              "abandoned",
            ].includes(result)
          ) {
            ctx.ui.notify(
              "Use: /context-task success|failed|abandoned [label]",
              "info",
            );

            return;
          }

          const identity =
            projectIdentity(
              ctx.cwd,
            );

          const sessionId =
            ctx.sessionManager
              .getSessionId();

          const label =
            parts.join(" ") ||
            undefined;

          const database =
            await getDb();

          if (!database) {
            ctx.ui.notify(
              "Mongo offline. Outcome not recorded.",
              "error",
            );

            return;
          }

          try {
            await database
              .collection(
                "task_outcomes",
              )
              .updateOne(
                {
                  projectKey:
                    identity.projectKey,

                  sessionId,
                },
                {
                  $set: {
                    projectKey:
                      identity.projectKey,

                    sessionId,

                    branch:
                      identity.branch,

                    headCommit:
                      identity.headCommit,

                    machine:
                      hostname(),

                    result,

                    label,

                    updatedAt:
                      new Date(),
                  },

                  $setOnInsert: {
                    createdAt:
                      new Date(),
                  },
                },
                {
                  upsert: true,
                },
              );

            ctx.ui.notify(
              `Task outcome: ${result}${label ? ` - ${label}` : ""}`,
              "info",
            );
          } catch {
            ctx.ui.notify(
              "Could not persist task outcome.",
              "error",
            );
          }
        },
    },
  );

  pi.registerCommand(
    "context-status",
    {
      description:
        "Show Context Manager telemetry",

      handler:
        async (_args, ctx) => {
          const usage =
            cappedUsage(ctx.getContextUsage(), config.maxContextTokens);

          const identity =
            projectIdentity(
              ctx.cwd,
            );

          let success = 0;
          let failed = 0;
          let abandoned = 0;

          const database =
            await getDb();

          if (database) {
            try {
              const rows =
                await database
                  .collection(
                    "task_outcomes",
                  )
                  .aggregate([
                    {
                      $match: {
                        projectKey:
                          identity.projectKey,
                      },
                    },
                    {
                      $group: {
                        _id:
                          "$result",

                        count: {
                          $sum: 1,
                        },
                      },
                    },
                  ])
                  .toArray();

              for (
                const row of rows
              ) {
                if (
                  row._id ===
                  "success"
                ) {
                  success =
                    row.count;
                } else if (
                  row._id ===
                  "failed"
                ) {
                  failed =
                    row.count;
                } else if (
                  row._id ===
                  "abandoned"
                ) {
                  abandoned =
                    row.count;
                }
              }
            } catch {
              // fail-open
            }
          }

          const evaluated =
            success + failed;

          const successRate =
            evaluated > 0
              ? (
                  (
                    success /
                    evaluated
                  ) * 100
                ).toFixed(1) +
                "%"
              : "n/a";

          const compressionRate =
            stats
              .lastCompactionBeforeTokens >
              0
              ? (
                  (
                    stats
                      .lastCompactionSavedTokens /
                    stats
                      .lastCompactionBeforeTokens
                  ) * 100
                ).toFixed(1) +
                "%"
              : "n/a";

          const text = [
            "Context Manager",

            `project: ${identity.projectKey}`,
            `branch: ${identity.branch}`,
            `head: ${identity.headCommit.slice(0, 12)}`,
            `worktree: ${identity.clean ? "clean" : "dirty"}`,
            `mongo: ${stats.mongoOnline ? "online" : "offline/fail-open"}`,

            "",

            "CONTEXT",
            `current: ${
              usage?.percent !==
                null &&
              usage?.percent !==
                undefined
                ? `${usage.percent.toFixed(1)}%`
                : "unknown"
            }`,
            `soft/hard: ${config.softThreshold.toFixed(0)}% / ${config.hardThreshold.toFixed(0)}%`,

            "",

            "JEV / RETENTION",
            `unique candidates: ${stats.uniqueCandidates}`,
            `classified: ${stats.uniqueClassified}`,
            `keep: ${stats.totalKeep}`,
            `summarize: ${stats.totalSummarize}`,
            `elide: ${stats.totalElide}`,
            `JEV calls: ${stats.jevCalls}`,

            "",

            "ELISION ECONOMY",
            `passes: ${stats.elisionPasses}`,
            `unique context removed (est.): ${stats.uniqueElisionSavedTokens.toLocaleString()} tokens`,
            `cumulative avoided input (est.): ${stats.cumulativeAvoidedInputTokens.toLocaleString()} tokens`,

            "",

            "CODING MODEL - PROVIDER REPORTED",
            `calls: ${stats.mainModelCalls}`,
            `input: ${stats.actualInputTokens.toLocaleString()}`,
            `output: ${stats.actualOutputTokens.toLocaleString()}`,
            `cache read: ${stats.actualCacheReadTokens.toLocaleString()}`,
            `cache write: ${stats.actualCacheWriteTokens.toLocaleString()}`,
            `total: ${stats.actualTotalTokens.toLocaleString()}`,
            `cost reported: $${stats.actualCostUsd.toFixed(6)}`,

            "",

            "SUMMARY MODEL - PROVIDER REPORTED",
            `calls: ${stats.summaryCalls}`,
            `input: ${stats.summaryInputTokens.toLocaleString()}`,
            `output: ${stats.summaryOutputTokens.toLocaleString()}`,
            `cache read: ${stats.summaryCacheReadTokens.toLocaleString()}`,
            `cache write: ${stats.summaryCacheWriteTokens.toLocaleString()}`,
            `total: ${stats.summaryTotalTokens.toLocaleString()}`,
            `cost reported: $${stats.summaryCostUsd.toFixed(6)}`,

            "",

            "COMPACTION",
            `count: ${stats.compactions}`,
            `last before: ${stats.lastCompactionBeforeTokens.toLocaleString()} tokens`,
            `first observed after: ${stats.lastCompactionAfterTokens.toLocaleString()} tokens`,
            `last saved: ${stats.lastCompactionSavedTokens.toLocaleString()} tokens`,
            `last compression: ${compressionRate}`,
            `total observed saved: ${stats.totalCompactionSavedTokens.toLocaleString()} tokens`,

            "",

            "TASK QUALITY",
            `success: ${success}`,
            `failed: ${failed}`,
            `abandoned: ${abandoned}`,
            `success rate: ${successRate}`,

            "",

            `cross-machine summary restored: ${stats.restoredSummary ? "yes" : "no"}`,
          ].join("\n");

          ctx.ui.notify(
            text,
            "info",
          );
        },
    },
  );
}
