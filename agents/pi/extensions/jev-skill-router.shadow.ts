import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { ClassifierQuestion } from "@earendil-works/pi-ai";

import { MongoClient, type Db } from "mongodb";

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir, hostname } from "node:os";
import { join } from "node:path";

type RouteInfo = {
  task: {
    value: string;
    confidence: number;
  };
  complexity: {
    score: number;
    confidence: number;
  };
  tier: {
    suggested: string;
    confidence: number;
    effective: "fast" | "main" | "deep";
  };
  review: {
    probability: number;
    recommended: boolean;
  };
  skill: {
    suggested: string;
    confidence: number;
    effective: string | null;
    source: "jev" | "task-policy" | "none";
  };
  usage?: unknown;
  timestamp: string;
};

type ShadowConfig = {
  enabled: boolean;
  layaBaseUrl: string;
  apiKeyFile: string;
  timeoutMs: number;
  stateChars: number;
  maxLen: number;
  headMaxLen: number;
  mongoDatabase: string;
  mongoCollection: string;
};

type LayaRouteInfo = {
  task: {
    value: string;
    confidence: number;
  };
  complexity: {
    score: number;
    confidence: number;
    bucket: number;
  };
  tier: {
    suggested: string;
    confidence: number;
    effective: "fast" | "main" | "deep";
  };
  review: {
    probability: number;
    recommended: boolean;
  };
  model: string | null;
  usage: Record<string, unknown> | null;
  latencyMs: number;
  serverInferenceMs: number | null;
  clientTruncated: boolean;
};

type ShadowAgreement = {
  task: boolean;
  complexity: boolean;
  tierSuggested: boolean;
  tierEffective: boolean;
  review: boolean;
  all: boolean;
};

type LastShadow =
  | {
      status: "pending";
      promptHash: string;
    }
  | {
      status: "ready";
      promptHash: string;
      route: LayaRouteInfo;
      agreement: ShadowAgreement;
      persisted: boolean;
    }
  | {
      status: "error" | "skipped";
      promptHash: string;
      reason: string;
    };

type ProjectIdentity = {
  projectKey: string;
  branch: string;
  headCommit: string;
};

const FAST_THRESHOLD = 0.75;
const LIGHT_TASK_FAST_THRESHOLD = 0.70;
const DEEP_THRESHOLD = 0.85;
const SKILL_THRESHOLD = 0.65;
const TASK_SKILL_THRESHOLD = 0.90;
const REVIEW_THRESHOLD = 0.80;
const MAX_SKILLS = 48;
const MAX_DESCRIPTION = 240;
const MIN_PROMPT_LENGTH = 16;

const shadowConfigPath = join(
  homedir(),
  ".pi",
  "agent",
  "extensions",
  "jev-skill-router.config.json",
);

const contextManagerConfigPath = join(
  homedir(),
  ".pi",
  "agent",
  "extensions",
  "context-manager.config.json",
);

const DEFAULT_SHADOW_CONFIG: ShadowConfig = {
  enabled: false,
  layaBaseUrl: "",
  apiKeyFile: "~/.pi/agent/laya-shadow.key",
  timeoutMs: 2500,
  stateChars: 2800,
  maxLen: 1024,
  headMaxLen: 256,
  mongoDatabase: "pi_routing",
  mongoCollection: "shadow_decisions",
};

function clampText(value: string, max: number): string {
  const clean = value.replace(/\s+/g, " ").trim();
  return clean.length <= max
    ? clean
    : `${clean.slice(0, max - 1)}…`;
}

function fmt(n: number | undefined): string {
  return typeof n === "number" ? n.toFixed(2) : "?";
}

function expandHome(value: string): string {
  if (value === "~") {
    return homedir();
  }

  if (value.startsWith("~/")) {
    return join(homedir(), value.slice(2));
  }

  return value;
}

function trimTrailingSlashes(value: string): string {
  let normalized = value;

  while (normalized.endsWith("/")) {
    normalized = normalized.slice(0, -1);
  }

  return normalized;
}

function loadShadowConfig(): ShadowConfig {
  try {
    const raw = JSON.parse(
      readFileSync(shadowConfigPath, "utf8"),
    ) as Partial<ShadowConfig>;

    return {
      ...DEFAULT_SHADOW_CONFIG,
      ...raw,
      layaBaseUrl: trimTrailingSlashes(String(raw.layaBaseUrl ?? "")),
      apiKeyFile: expandHome(
        String(raw.apiKeyFile ?? DEFAULT_SHADOW_CONFIG.apiKeyFile),
      ),
    };
  } catch {
    return DEFAULT_SHADOW_CONFIG;
  }
}

function loadMongoUri(): string | null {
  try {
    const raw = JSON.parse(
      readFileSync(contextManagerConfigPath, "utf8"),
    ) as { mongoUri?: unknown };

    return typeof raw.mongoUri === "string" && raw.mongoUri.length > 0
      ? raw.mongoUri
      : null;
  } catch {
    return null;
  }
}

function sha256(value: string): string {
  return createHash("sha256")
    .update(value)
    .digest("hex");
}

function shell(cwd: string, args: string[]): string {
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

// Remote/branch mudam raramente dentro de uma sessão; sem o cache, cada
// resposta do Laya rodava 3 `git` síncronos e travava o event loop do Pi.
const IDENTITY_TTL_MS = 60_000;
const identityCache = new Map<string, { at: number; value: ProjectIdentity }>();

function projectIdentity(cwd: string): ProjectIdentity {
  const cached = identityCache.get(cwd);

  if (cached && Date.now() - cached.at < IDENTITY_TTL_MS) {
    return cached.value;
  }

  const value = readProjectIdentity(cwd);
  identityCache.set(cwd, { at: Date.now(), value });
  return value;
}

function readProjectIdentity(cwd: string): ProjectIdentity {
  const remote =
    shell(cwd, ["git", "config", "--get", "remote.origin.url"]) || cwd;

  const projectKey = remote
    .replace(/^git@github\.com:/, "github:")
    .replace(/^https:\/\/github\.com\//, "github:")
    .replace(/\.git$/, "");

  return {
    projectKey,
    branch:
      shell(cwd, ["git", "branch", "--show-current"]) || "detached",
    headCommit:
      shell(cwd, ["git", "rev-parse", "HEAD"]) || "unknown",
  };
}

function routingState(
  request: string,
  maxChars: number,
): { state: string; clientTruncated: boolean } {
  if (request.length <= maxChars) {
    return {
      state: request,
      clientTruncated: false,
    };
  }

  const separator =
    "\n\n[... middle omitted for shadow routing ...]\n\n";

  const remaining = Math.max(256, maxChars - separator.length);
  const tailChars = Math.floor(remaining * 0.68);
  const headChars = remaining - tailChars;

  // Put the tail first because user intent and final constraints often live
  // at the end of a large pasted prompt. This also makes Laya's token-window
  // truncation prefer the newest/most actionable part of the request.
  return {
    state: [
      request.slice(-tailChars),
      separator,
      request.slice(0, headChars),
    ].join(""),
    clientTruncated: true,
  };
}

function effectiveTierFor(
  suggestedTier: string,
  tierConfidence: number,
  taskChoice: string,
  taskConfidence: number,
): "fast" | "main" | "deep" {
  const lightTask =
    taskChoice === "mechanical" || taskChoice === "research";

  if (
    suggestedTier === "fast" &&
    tierConfidence >= FAST_THRESHOLD &&
    lightTask
  ) {
    return "fast";
  }

  // pi-fast tem o Grok primeiro (cota ociosa, 97% de cache). Pesquisa e
  // tarefa mecânica são as que mais leem contexto; mandá-las para lá poupa a
  // cota do Claude. Só a confiança do JEV na TAREFA conta aqui: a do tier
  // raramente passava de 0.75 (1% dos prompts iam para fast).
  if (
    lightTask &&
    taskConfidence >= LIGHT_TASK_FAST_THRESHOLD &&
    suggestedTier !== "deep"
  ) {
    return "fast";
  }

  if (
    suggestedTier === "deep" &&
    tierConfidence >= DEEP_THRESHOLD
  ) {
    return "deep";
  }

  return "main";
}

function complexityBucket(score: number): number {
  return Math.max(0, Math.min(4, Math.round(score)));
}

// O Laya devolve dois números por resposta: `confidence` (margem, bem mais
// baixa) e `answer_confidence` (probabilidade da opção escolhida). O que
// corresponde ao `confidence` do JEV é o segundo — usar o primeiro fazia o
// Laya nunca passar dos limiares de fast/deep (100% `main` nos dados v1).
function layaConfidence(answer: any): number {
  if (typeof answer?.answer_confidence === "number") {
    return answer.answer_confidence;
  }

  return typeof answer?.confidence === "number" ? answer.confidence : 0;
}

// Para score, o `score` do Laya é a média ponderada das classes e fica
// comprimido no meio (máx 2.29 nos dados v1). A classe mais provável é o
// equivalente justo ao bucket arredondado do JEV.
function layaComplexityBucket(answer: any, score: number): number {
  const probabilities = answer?.probabilities;

  if (probabilities && typeof probabilities === "object") {
    let best = -1;
    let bestProbability = -1;

    for (const [bucket, probability] of Object.entries(probabilities)) {
      const value = Number(probability);

      if (Number.isFinite(value) && value > bestProbability) {
        best = Number(bucket);
        bestProbability = value;
      }
    }

    if (best >= 0) {
      return complexityBucket(best);
    }
  }

  return complexityBucket(score);
}

function compareRoutes(
  jev: RouteInfo,
  laya: LayaRouteInfo,
): ShadowAgreement {
  const task = jev.task.value === laya.task.value;
  const complexity =
    complexityBucket(jev.complexity.score) === laya.complexity.bucket;
  const tierSuggested =
    jev.tier.suggested === laya.tier.suggested;
  const tierEffective =
    jev.tier.effective === laya.tier.effective;
  const review =
    jev.review.recommended === laya.review.recommended;

  return {
    task,
    complexity,
    tierSuggested,
    tierEffective,
    review,
    all:
      task &&
      complexity &&
      tierSuggested &&
      tierEffective &&
      review,
  };
}

export default function jevSkillRouter(pi: ExtensionAPI) {
  let lastRoute: RouteInfo | null = null;
  let lastShadow: LastShadow | null = null;

  const shadowConfig = loadShadowConfig();
  const mongoUri = loadMongoUri();

  let mongoClient: MongoClient | null = null;
  let routingDb: Db | null = null;
  let mongoDownUntil = 0;
  let indexesReady = false;

  async function getRoutingDb(): Promise<Db | null> {
    if (!shadowConfig.enabled || !mongoUri) {
      return null;
    }

    if (routingDb && mongoClient) {
      return routingDb;
    }

    if (Date.now() < mongoDownUntil) {
      return null;
    }

    try {
      mongoClient = new MongoClient(mongoUri, {
        serverSelectionTimeoutMS: 1200,
        connectTimeoutMS: 1200,
        maxPoolSize: 2,
      });

      await mongoClient.connect();
      routingDb = mongoClient.db(shadowConfig.mongoDatabase);
      await routingDb.command({ ping: 1 });

      if (!indexesReady) {
        const collection = routingDb.collection(
          shadowConfig.mongoCollection,
        );

        await Promise.all([
          collection.createIndex({ createdAt: -1 }),
          collection.createIndex({ projectKey: 1, createdAt: -1 }),
          collection.createIndex({
            "agreement.tierEffective": 1,
            createdAt: -1,
          }),
        ]);

        indexesReady = true;
      }

      return routingDb;
    } catch {
      mongoDownUntil = Date.now() + 30_000;

      try {
        await mongoClient?.close();
      } catch {
        // fail-open
      }

      mongoClient = null;
      routingDb = null;
      return null;
    }
  }

  function layaQuestions(): Record<string, unknown> {
    return {
      task: {
        type: "choice",
        instructions:
          "Classify the predominant software-engineering task requested by the user.",
        criteria: {
          mechanical:
            "Mechanical, repetitive, formatting, rename, simple documentation, or trivial change.",
          implementation:
            "Normal implementation of a feature, behavior, API, frontend, backend, or test.",
          debugging:
            "Diagnosing and correcting an existing defect, regression, failure, or unexpected behavior.",
          architecture:
            "Architecture, broad system design, major refactor strategy, or cross-system technical decision.",
          review:
            "Code review, security review, architecture review, or independent verification.",
          research:
            "Exploration, investigation, comparison, or gathering information before deciding what to change.",
        },
      },
      complexity: {
        type: "score",
        instructions:
          "Estimate the overall technical complexity of completing the request correctly.",
        criteria: [
          "Trivial: mechanical and highly localized.",
          "Simple: small change with obvious implementation.",
          "Normal: ordinary engineering work involving several related steps.",
          "Complex: non-trivial debugging, interactions, design trade-offs, or multiple components.",
          "Very complex: architecture, distributed behavior, broad refactor, subtle correctness, or high uncertainty.",
        ],
      },
      tier: {
        type: "choice",
        instructions:
          "Choose the minimum model tier that should be sufficient to perform this task reliably.",
        criteria: {
          fast:
            "A lightweight inexpensive model should reliably complete the task.",
          main:
            "The normal development model is appropriate.",
          deep:
            "A stronger reasoning model is justified by complexity or uncertainty.",
        },
      },
      needs_review: {
        type: "noul",
        instructions:
          "Would an independent review after implementation materially improve confidence in correctness?",
      },
    };
  }

  async function callLaya(
    request: string,
  ): Promise<
    | {
        ok: true;
        route: LayaRouteInfo;
      }
    | {
        ok: false;
        reason: string;
      }
  > {
    if (!shadowConfig.enabled) {
      return { ok: false, reason: "shadow-disabled" };
    }

    if (!shadowConfig.layaBaseUrl) {
      return { ok: false, reason: "laya-base-url-missing" };
    }

    let apiKey: string;

    try {
      apiKey = readFileSync(shadowConfig.apiKeyFile, "utf8").trim();
    } catch {
      return { ok: false, reason: "laya-api-key-unreadable" };
    }

    if (!apiKey) {
      return { ok: false, reason: "laya-api-key-empty" };
    }

    const sampled = routingState(
      request,
      Math.max(512, shadowConfig.stateChars),
    );

    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      Math.max(250, shadowConfig.timeoutMs),
    );

    const startedAt = performance.now();

    try {
      const response = await fetch(
        `${shadowConfig.layaBaseUrl}/v1/systemone`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            state: sampled.state,
            questions: layaQuestions(),
            model: "multilingual",
            max_len: shadowConfig.maxLen,
            head_max_len: shadowConfig.headMaxLen,
          }),
          signal: controller.signal,
        },
      );

      const latencyMs = performance.now() - startedAt;

      if (!response.ok) {
        return {
          ok: false,
          reason: `laya-http-${response.status}`,
        };
      }

      const body = await response.json() as any;
      const task = body?.answers?.task;
      const complexity = body?.answers?.complexity;
      const tier = body?.answers?.tier;
      const review = body?.answers?.needs_review;

      const taskChoice =
        typeof task?.choice === "string"
          ? task.choice
          : "unknown";

      const suggestedTier =
        tier?.choice === "fast" ||
        tier?.choice === "main" ||
        tier?.choice === "deep"
          ? tier.choice
          : "main";

      const tierConfidence = layaConfidence(tier);

      const complexityScore =
        typeof complexity?.score === "number"
          ? complexity.score
          : 0;

      const reviewProbability =
        typeof review?.noul === "number"
          ? review.noul
          : 0;

      const serverTiming =
        response.headers.get("x-inference-time-ms");

      return {
        ok: true,
        route: {
          task: {
            value: taskChoice,
            confidence: layaConfidence(task),
          },
          complexity: {
            score: complexityScore,
            confidence: layaConfidence(complexity),
            bucket: layaComplexityBucket(complexity, complexityScore),
          },
          tier: {
            suggested: suggestedTier,
            confidence: tierConfidence,
            effective: effectiveTierFor(
              suggestedTier,
              tierConfidence,
              taskChoice,
              layaConfidence(task),
            ),
          },
          review: {
            probability: reviewProbability,
            recommended: reviewProbability >= REVIEW_THRESHOLD,
          },
          model:
            typeof body?.model === "string"
              ? body.model
              : null,
          usage:
            body?.usage && typeof body.usage === "object"
              ? body.usage
              : null,
          latencyMs,
          serverInferenceMs:
            serverTiming !== null && Number.isFinite(Number(serverTiming))
              ? Number(serverTiming)
              : null,
          clientTruncated: sampled.clientTruncated,
        },
      };
    } catch (error) {
      const reason =
        error instanceof Error && error.name === "AbortError"
          ? "laya-timeout"
          : "laya-request-failed";

      return { ok: false, reason };
    } finally {
      clearTimeout(timeout);
    }
  }

  async function finishShadow(
    promptHash: string,
    requestChars: number,
    layaPromise: ReturnType<typeof callLaya>,
    official: RouteInfo,
    ctx: any,
  ): Promise<void> {
    const result = await layaPromise;

    if (!result.ok) {
      if (
        lastShadow?.status === "pending" &&
        lastShadow.promptHash === promptHash
      ) {
        lastShadow = {
          status: "error",
          promptHash,
          reason: result.reason,
        };
      }
      return;
    }

    pi.events.emit("laya:route", { promptHash, route: result.route });

    const agreement = compareRoutes(official, result.route);
    const identity = projectIdentity(ctx.cwd);
    const sessionId = ctx.sessionManager.getSessionId();

    let persisted = false;
    const database = await getRoutingDb();

    if (database) {
      try {
        await database
          .collection(shadowConfig.mongoCollection)
          .insertOne({
            schemaVersion: 2,
            createdAt: new Date(),
            machine: hostname(),
            projectKey: identity.projectKey,
            branch: identity.branch,
            headCommit: identity.headCommit,
            sessionId,
            promptHash,
            promptChars: requestChars,
            promptStored: false,
            official: {
              engine: "jev",
              task: official.task,
              complexity: {
                ...official.complexity,
                bucket: complexityBucket(official.complexity.score),
              },
              tier: official.tier,
              review: official.review,
            },
            shadow: {
              engine: "laya",
              ...result.route,
            },
            agreement,
          });

        persisted = true;
      } catch {
        // fail-open: comparison remains visible in /jev-last
      }
    }

    if (
      lastShadow?.status === "pending" &&
      lastShadow.promptHash === promptHash
    ) {
      lastShadow = {
        status: "ready",
        promptHash,
        route: result.route,
        agreement,
        persisted,
      };
    }
  }

  // Rota de outra sessão não vale para esta (/new, /resume).
  pi.on("session_start", async () => {
    lastRoute = null;
    lastShadow = null;
  });

  pi.on("session_shutdown", async () => {
    const client = mongoClient;
    mongoClient = null;
    routingDb = null;

    try {
      await client?.close();
    } catch {
      // fail-open
    }
  });

  pi.on("before_agent_start", async (event, ctx) => {
    // Runs disparados por pi.sendMessage (messageType "custom") não têm prompt.
    const request =
      event.messageType === "user" ? event.prompt.trim() : undefined;

    // Short follow-ups such as "sim", "pode fazer", etc. keep the
    // previous routing context instead of spending another JEV call.
    // Antes zerava lastRoute, e o "pode fazer" depois de uma tarefa `deep`
    // executava em pi-main/medium. lastRoute é zerado no session_start.
    if (!request || request.length < MIN_PROMPT_LENGTH) {
      return;
    }

    try {
      const jev = ctx.modelRegistry.findOfType(
        "classifier",
        "typesafe",
        "jev-latest",
      );

      // Fail open: JEV must never prevent normal development.
      if (!jev) {
        return;
      }

      const promptHash = sha256(request);
      const layaPromise = shadowConfig.enabled
        ? callLaya(request)
        : null;

      if (layaPromise) {
        lastShadow = {
          status: "pending",
          promptHash,
        };
      } else {
        lastShadow = null;
      }

      const availableSkills = (event.systemPromptOptions.skills ?? [])
        .filter((skill) => !skill.disableModelInvocation)
        .slice(0, MAX_SKILLS);

      const skillCriteria: Record<string, string> = {
        none:
          "No specialized skill is clearly useful for this request. Use the normal project instructions.",
      };

      for (const skill of availableSkills) {
        skillCriteria[skill.name] = clampText(
          skill.description,
          MAX_DESCRIPTION,
        );
      }

      const questions: Record<string, ClassifierQuestion> = {
        task: {
          type: "choice",
          instructions:
            "Classify the predominant software-engineering task requested by the user.",
          criteria: {
            mechanical:
              "Mechanical, repetitive, formatting, rename, simple documentation, or trivial change.",
            implementation:
              "Normal implementation of a feature, behavior, API, frontend, backend, or test.",
            debugging:
              "Diagnosing and correcting an existing defect, regression, failure, or unexpected behavior.",
            architecture:
              "Architecture, broad system design, major refactor strategy, or cross-system technical decision.",
            review:
              "Code review, security review, architecture review, or independent verification.",
            research:
              "Exploration, investigation, comparison, or gathering information before deciding what to change.",
          },
        },

        complexity: {
          type: "score",
          instructions:
            "Estimate the overall technical complexity of completing the request correctly.",
          criteria: [
            "Trivial: mechanical and highly localized.",
            "Simple: small change with obvious implementation.",
            "Normal: ordinary engineering work involving several related steps.",
            "Complex: non-trivial debugging, interactions, design trade-offs, or multiple components.",
            "Very complex: architecture, distributed behavior, broad refactor, subtle correctness, or high uncertainty.",
          ],
        },

        tier: {
          type: "choice",
          instructions:
            "Choose the minimum model tier that should be sufficient to perform this task reliably.",
          criteria: {
            fast:
              "A lightweight inexpensive model should reliably complete the task.",
            main:
              "The normal development model is appropriate.",
            deep:
              "A stronger reasoning model is justified by complexity or uncertainty.",
          },
        },

        needs_review: {
          type: "bool",
          instructions:
            "Would an independent review after implementation materially improve confidence in correctness?",
          criteria: {
            true:
              "Independent review would add meaningful value.",
            false:
              "Normal automated tests and validation should be sufficient.",
          },
        },
      };

      if (availableSkills.length > 0) {
        questions.primary_skill = {
          type: "choice",
          instructions:
            "Choose the single most useful specialized skill for this request. Choose none when no skill clearly matches.",
          criteria: skillCriteria,
        };
      }

      const result = await ctx.modelRegistry.classify(
        jev,
        {
          state: {
            request,
            cwd: ctx.cwd,
          },
          questions,
        },
        {
          signal: ctx.signal,
        },
      );

      if (result.stopReason !== "stop") {
        lastRoute = null;

        if (lastShadow?.status === "pending") {
          lastShadow = {
            status: "skipped",
            promptHash: lastShadow.promptHash,
            reason: `jev-stop-${result.stopReason}`,
          };
        }

        return;
      }

      const task = result.answers.task as any;
      const complexity = result.answers.complexity as any;
      const tier = result.answers.tier as any;
      const review = result.answers.needs_review as any;
      const skill = result.answers.primary_skill as any | undefined;

      const suggestedTier =
        tier?.choice === "fast" ||
        tier?.choice === "main" ||
        tier?.choice === "deep"
          ? tier.choice
          : "main";

      // Conservative policy:
      // uncertain routing always falls back to MAIN.
      const tierConfidence = tier?.confidence ?? 0;
      const taskChoice = task?.choice ?? "unknown";

      const effectiveTier = effectiveTierFor(
        suggestedTier,
        tierConfidence,
        taskChoice,
        task?.confidence ?? 0,
      );

      const suggestedSkill =
        typeof skill?.choice === "string"
          ? skill.choice
          : "none";

      let effectiveSkill: string | null =
        suggestedSkill !== "none" &&
        (skill?.confidence ?? 0) >= SKILL_THRESHOLD
          ? suggestedSkill
          : null;

      let skillSource: "jev" | "task-policy" | "none" =
        effectiveSkill ? "jev" : "none";

      // JEV classifies the task very reliably, but choosing one item
      // among many skills spreads probability too much.
      // Use deterministic policy when task confidence is high.
      if (
        !effectiveSkill &&
        (task?.confidence ?? 0) >= TASK_SKILL_THRESHOLD
      ) {
        const taskSkillPolicy: Record<string, string[]> = {
          debugging: [
            "systematic-debugging"
          ],

          implementation: [
            "test-driven-development"
          ],

          architecture: [
            "brainstorming",
            "writing-plans"
          ],

          review: [
            "requesting-code-review"
          ],

          mechanical: [],
          research: []
        };

        const candidates =
          taskSkillPolicy[task?.choice ?? ""] ?? [];

        const availableNames = new Set(
          availableSkills.map((candidate) => candidate.name)
        );

        const mappedSkill = candidates.find(
          (name) => availableNames.has(name)
        );

        if (mappedSkill) {
          effectiveSkill = mappedSkill;
          skillSource = "task-policy";
        }
      }

      const reviewProbability =
        typeof review?.probability === "number"
          ? review.probability
          : 0;

      lastRoute = {
        task: {
          value: task?.choice ?? "unknown",
          confidence: task?.confidence ?? 0,
        },
        complexity: {
          score: complexity?.score ?? 0,
          confidence: complexity?.confidence ?? 0,
        },
        tier: {
          suggested: suggestedTier,
          confidence: tier?.confidence ?? 0,
          effective: effectiveTier,
        },
        review: {
          probability: reviewProbability,
          recommended: reviewProbability >= REVIEW_THRESHOLD,
        },
        skill: {
          suggested: suggestedSkill,
          confidence: skill?.confidence ?? 0,
          effective: effectiveSkill,
          source: skillSource,
        },
        usage: result.usage,
        timestamp: new Date().toISOString(),
      };

      // Other extensions (pi-review) gate their own work on this decision.
      pi.events.emit("jev:route", { promptHash, route: lastRoute });

      // Shadow mode is deliberately non-blocking. JEV remains the only
      // authority for routing; Laya/Mongo failures cannot delay or alter it.
      if (layaPromise) {
        const official = lastRoute;

        void finishShadow(
          promptHash,
          request.length,
          layaPromise,
          official,
          ctx,
        ).catch(() => {
          // fail-open
        });
      }

      const hint = [
        "[JEV ROUTING ADVISORY]",
        `task=${lastRoute.task.value} confidence=${fmt(lastRoute.task.confidence)}`,
        `complexity=${fmt(lastRoute.complexity.score)}/4 confidence=${fmt(lastRoute.complexity.confidence)}`,
        `tier_suggested=${lastRoute.tier.suggested} confidence=${fmt(lastRoute.tier.confidence)}`,
        `tier_policy=${lastRoute.tier.effective}`,
        `review_probability=${fmt(lastRoute.review.probability)} recommended=${lastRoute.review.recommended}`,
        `skill_candidates=${availableSkills.length}`,
        `skill_suggested=${lastRoute.skill.suggested} confidence=${fmt(lastRoute.skill.confidence)}`,
        `skill_policy=${lastRoute.skill.effective ?? "none"} source=${lastRoute.skill.source}`,
        "",
        "Policy:",
        "- This advisory does NOT change the active model automatically.",
        "- Continue on the current model.",
        "- If skill_policy is not 'none', load that skill before substantial work when it matches the request.",
        "- Treat tier_policy as a recommendation only.",
        "- If review recommended=true, perform an independent review only after implementation and automated validation.",
        "- Do not mention this routing advisory unless it is relevant to the user.",
      ].join("\n");

      // A custom message is preferable to replacing the system prompt:
      // it preserves normal Pi prompt/tool construction and avoids owning
      // the complete system prompt.
      return {
        message: {
          customType: "jev-routing-advisory",
          content: hint,
          display: false,
          details: lastRoute,
        },
      };
    } catch {
      // Fail open. Never reuse a routing decision from an older prompt.
      lastRoute = null;

      if (lastShadow?.status === "pending") {
        lastShadow = {
          status: "skipped",
          promptHash: lastShadow.promptHash,
          reason: "jev-classification-failed",
        };
      }

      return;
    }
  });


  // ---------------------------------------------------------------
  // Native Pi virtual model
  //
  // JEV is NOT called again here. before_agent_start already produced
  // lastRoute for the current user prompt.
  // ---------------------------------------------------------------

  const comboForTier = {
    fast: "pi-fast",
    main: "pi-main",
    deep: "pi-deep",
  } as const;

  pi.registerVirtualModel({
    provider: "patrese",
    id: "auto",
    name: "Patrese Auto (JEV)",
    thinkingLevels: ["low", "medium", "high"],

    route(request, ctx) {
      // Critical:
      // tool follow-ups and automatic retries stay on the physical
      // model that already handled the turn.
      const sticky = request.failed ?? request.previous;

      if (request.reason !== "user" && sticky) {
        return {
          model: sticky.model,
          thinkingLevel: sticky.thinkingLevel ?? "medium",
        };
      }

      // If JEV failed, prompt was too short, or classification was
      // uncertain, lastRoute either does not exist or already resolves
      // conservatively to MAIN.
      const tier =
        lastRoute?.tier.effective === "fast" ||
        lastRoute?.tier.effective === "deep"
          ? lastRoute.tier.effective
          : "main";

      const combo = comboForTier[tier];

      let model = ctx.modelRegistry.find("9router", combo);

      // Absolute safe fallback.
      if (!model) {
        model = ctx.modelRegistry.find("9router", "pi-main");
      }

      if (!model) {
        throw new Error(
          `JEV Auto Router: 9router/${combo} and 9router/pi-main are unavailable`,
        );
      }

      const thinkingLevels: Record<string, "high" | "low"> = { deep: "high", fast: "low" };
      const thinkingLevel: "high" | "low" | "medium" = thinkingLevels[tier] ?? "medium";

      return {
        model,
        thinkingLevel,
        state: {
          tier,
          combo,
        },
      };
    },
  });

  pi.registerCommand("jev-last", {
    description: "Show the most recent JEV routing decision",
    handler: async (_args, ctx) => {
      if (!lastRoute) {
        ctx.ui.notify(
          "JEV Router: nenhuma classificação disponível nesta sessão.",
          "info",
        );
        return;
      }

      const lines = [
        "JEV (official)",
        `task: ${lastRoute.task.value} (${fmt(lastRoute.task.confidence)})`,
        `complexity: ${fmt(lastRoute.complexity.score)}/4`,
        `tier: ${lastRoute.tier.suggested} (${fmt(lastRoute.tier.confidence)}) -> ${lastRoute.tier.effective}`,
        `skill: ${lastRoute.skill.suggested} (${fmt(lastRoute.skill.confidence)}) -> ${lastRoute.skill.effective ?? "none"} [${lastRoute.skill.source}]`,
        `review: ${fmt(lastRoute.review.probability)} -> ${lastRoute.review.recommended ? "yes" : "no"}`,
      ];

      if (!shadowConfig.enabled) {
        lines.push("", "Laya shadow: disabled");
      } else if (!lastShadow) {
        lines.push("", "Laya shadow: no result");
      } else if (lastShadow.status === "pending") {
        lines.push("", "Laya shadow: pending");
      } else if (lastShadow.status !== "ready") {
        lines.push("", `Laya shadow: ${lastShadow.status} (${lastShadow.reason})`);
      } else {
        lines.push(
          "",
          "Laya (shadow only)",
          `task: ${lastShadow.route.task.value} (${fmt(lastShadow.route.task.confidence)}) [${lastShadow.agreement.task ? "=" : "!="}]`,
          `complexity: ${fmt(lastShadow.route.complexity.score)}/4 [${lastShadow.agreement.complexity ? "=" : "!="}]`,
          `tier: ${lastShadow.route.tier.suggested} (${fmt(lastShadow.route.tier.confidence)}) -> ${lastShadow.route.tier.effective} [${lastShadow.agreement.tierEffective ? "=" : "!="}]`,
          `review: ${fmt(lastShadow.route.review.probability)} -> ${lastShadow.route.review.recommended ? "yes" : "no"} [${lastShadow.agreement.review ? "=" : "!="}]`,
          `agreement: ${lastShadow.agreement.all ? "ALL" : "PARTIAL"}`,
          `latency: ${Math.round(lastShadow.route.latencyMs)}ms server=${lastShadow.route.serverInferenceMs === null ? "?" : `${Math.round(lastShadow.route.serverInferenceMs)}ms`}`,
          `usage: ${JSON.stringify(lastShadow.route.usage ?? {})}`,
          `client_truncated: ${lastShadow.route.clientTruncated}`,
          `mongo: ${lastShadow.persisted ? "persisted" : "not-persisted"}`,
        );
      }

      ctx.ui.notify(lines.join("\n"), "info");
    },
  });
}
