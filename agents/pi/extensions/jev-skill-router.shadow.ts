import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type {
  ClassifierQuestion,
  ClassifierResult,
} from "@earendil-works/pi-ai";

import { MongoClient, type Db } from "mongodb";

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir, hostname } from "node:os";
import { join } from "node:path";

export type RouteInfo = {
  engine: "jev" | "laya";
  model: string | null;
  // Só no fallback: por que o JEV não respondeu.
  fallbackReason: string | null;
  task: {
    value: string;
    confidence: number;
    // Probabilidade da opção escolhida. O JEV devolve os dois números e
    // `confidence` é sempre menor; guardamos ambos para recalibrar limiares.
    probability: number | null;
  };
  complexity: {
    score: number;
    confidence: number;
  };
  tier: {
    suggested: string;
    confidence: number;
    probability: number | null;
    effective: "fast" | "main" | "deep";
  };
  review: {
    probability: number;
    recommended: boolean;
  };
  skill: {
    suggested: string;
    confidence: number;
    probability: number | null;
    effective: string | null;
    source: "jev" | "task-policy" | "none";
  };
  usage?: unknown;
  latencyMs: number;
  clientTruncated: boolean;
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
  decisionCollection: string;
  failureCollection: string;
  jevTimeoutMs: number;
  jevModel: string;
};

type RouteFailure = {
  reason: string;
  at: string;
  promptHash: string;
  // "laya", "laya-failed: <motivo>" ou "disabled".
  fallback: string;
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

type ProjectIdentity = {
  projectKey: string;
  branch: string;
  headCommit: string;
};

const FAST_THRESHOLD = 0.75;
const LIGHT_TASK_FAST_THRESHOLD = 0.70;
const DEEP_THRESHOLD = 0.85;
const SKILL_THRESHOLD = 0.65;
export const TASK_SKILL_THRESHOLD = 0.90;
const REVIEW_THRESHOLD = 0.80;
export const MAX_SKILLS = 48;
const MAX_DESCRIPTION = 240;
export const MIN_PROMPT_LENGTH = 16;
// O JEV aceita 64k tokens; prompt colado maior que isso era rejeitado inteiro.
// Mantém o fim (intenção e restrições finais) e o começo do pedido.
const JEV_MAX_STATE_CHARS = 60_000;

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

// Mesmo override local do context-manager: o mongoUri com usuário e senha fica
// fora do repositório e vence o versionado.
const contextManagerLocalPath = join(
  homedir(),
  ".pi",
  "agent",
  "context-manager.local.json",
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
  decisionCollection: "routing_decisions",
  failureCollection: "routing_failures",
  jevTimeoutMs: 3000,
  jevModel: "jev-1.14.0",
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
  for (const path of [contextManagerLocalPath, contextManagerConfigPath]) {
    try {
      const raw = JSON.parse(readFileSync(path, "utf8")) as {
        mongoUri?: unknown;
      };

      if (typeof raw.mongoUri === "string" && raw.mongoUri.length > 0) {
        return raw.mongoUri;
      }
    } catch {
      // arquivo ausente ou inválido: tenta o próximo
    }
  }

  return null;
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
    "\n\n[... middle omitted for routing ...]\n\n";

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
  // cota do Claude. Só a probabilidade da TAREFA conta aqui: a do tier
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

// JEV e Laya (fallback) recebem as mesmas perguntas, para a rota do Laya
// significar o mesmo que a do JEV. Só a de revisão muda de tipo.
const TASK_QUESTION = {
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
} satisfies ClassifierQuestion;

const COMPLEXITY_QUESTION = {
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
} satisfies ClassifierQuestion;

const TIER_QUESTION = {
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
} satisfies ClassifierQuestion;

const REVIEW_INSTRUCTIONS =
  "Would an independent review after implementation materially improve confidence in correctness?";

function jevQuestions(): Record<string, ClassifierQuestion> {
  return {
    task: TASK_QUESTION,
    complexity: COMPLEXITY_QUESTION,
    tier: TIER_QUESTION,
    needs_review: {
      type: "bool",
      instructions: REVIEW_INSTRUCTIONS,
      criteria: {
        true:
          "Independent review would add meaningful value.",
        false:
          "Normal automated tests and validation should be sufficient.",
      },
    },
  };
}

// O Laya não tem `bool`; `noul` devolve a probabilidade de "sim".
function layaQuestions(): Record<string, unknown> {
  return {
    task: TASK_QUESTION,
    complexity: COMPLEXITY_QUESTION,
    tier: TIER_QUESTION,
    needs_review: {
      type: "noul",
      instructions: REVIEW_INSTRUCTIONS,
    },
  };
}

function chosenProbability(answer: any): number | null {
  const value = answer?.probabilities?.[answer?.choice];
  return typeof value === "number" ? value : null;
}

// Score usado nos limiares: probabilidade da escolha; sem ela, `confidence`.
function decisionScore(answer: any): number {
  return chosenProbability(answer) ?? answer?.confidence ?? 0;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// Resolve com null no prazo, mesmo que o provedor ignore o AbortSignal.
async function withDeadline<T>(
  promise: Promise<T>,
  ms: number,
): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    return await Promise.race([
      promise,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------
// Núcleo do JEV, independente do Pi: classificação (JEV com fallback
// Laya), limiares, política de tier/skill/revisão e telemetria no Mongo.
// A extensão do Pi abaixo e o consultor do Claude (agents/workspace/jev/)
// usam esta mesma fábrica e a mesma configuração.
// ---------------------------------------------------------------
export function createJevRouter(
  shadowConfig: ShadowConfig = loadShadowConfig(),
  mongoUri: string | null = loadMongoUri(),
) {
  let lastFailure: RouteFailure | null = null;
  const pendingWrites = new Set<Promise<void>>();

  let mongoClient: MongoClient | null = null;
  let routingDb: Db | null = null;
  let mongoDownUntil = 0;
  let indexesReady = false;

  async function getRoutingDb(): Promise<Db | null> {
    // Independe do fallback Laya: decisões e falhas sempre vão para o Mongo.
    if (!mongoUri) {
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
        const decisions = routingDb.collection(
          shadowConfig.decisionCollection,
        );

        await Promise.all([
          decisions.createIndex({ createdAt: -1 }),
          decisions.createIndex({ projectKey: 1, createdAt: -1 }),
          decisions.createIndex({ engine: 1, createdAt: -1 }),
          routingDb
            .collection(shadowConfig.failureCollection)
            .createIndex({ createdAt: -1 }),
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

  // Grava fora do caminho do prompt; Mongo fora do ar não atrasa o turno.
  function persist(
    collection: string,
    ctx: any,
    document: Record<string, unknown>,
  ): void {
    const write = (async () => {
      const database = await getRoutingDb();

      if (!database) {
        return;
      }

      const identity = projectIdentity(ctx.cwd);

      await database.collection(collection).insertOne({
        createdAt: new Date(),
        machine: hostname(),
        projectKey: identity.projectKey,
        branch: identity.branch,
        headCommit: identity.headCommit,
        sessionId: ctx.sessionManager?.getSessionId?.() ?? null,
        ...document,
      });
    })().catch(() => {
      // fail-open
    });

    pendingWrites.add(write);
    void write.finally(() => pendingWrites.delete(write));
  }

  // Toda rota (JEV ou Laya) fica no Mongo: é a base para recalibrar os
  // limiares e para ensinar o Laya com os rótulos do JEV.
  function recordDecision(
    route: RouteInfo,
    promptHash: string,
    promptChars: number,
    ctx: any,
  ): void {
    persist(shadowConfig.decisionCollection, ctx, {
      schemaVersion: 3,
      promptHash,
      promptChars,
      promptStored: false,
      ...route,
    });
  }

  // Falhas do JEV antes passavam em silêncio; agora ficam no /jev-last e no
  // Mongo para dar para medir quantos prompts ficaram sem rota e por quê.
  function recordFailure(
    reason: string,
    promptHash: string,
    fallback: string,
    ctx: any,
  ): void {
    lastFailure = {
      reason: clampText(reason, 300),
      at: new Date().toISOString(),
      promptHash,
      fallback,
    };

    persist(shadowConfig.failureCollection, ctx, {
      schemaVersion: 2,
      promptHash,
      reason: lastFailure.reason,
      fallback,
    });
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

  function routeFromLaya(
    laya: LayaRouteInfo,
    fallbackReason: string,
  ): RouteInfo {
    return {
      engine: "laya",
      model: laya.model,
      fallbackReason,
      task: { ...laya.task, probability: null },
      complexity: {
        score: laya.complexity.score,
        confidence: laya.complexity.confidence,
      },
      tier: { ...laya.tier, probability: null },
      review: laya.review,
      // O Laya não escolhe skill.
      skill: {
        suggested: "none",
        confidence: 0,
        probability: null,
        effective: null,
        source: "none",
      },
      usage: laya.usage ?? undefined,
      latencyMs: Math.round(laya.latencyMs),
      clientTruncated: laya.clientTruncated,
      timestamp: new Date().toISOString(),
    };
  }

  // JEV falhou: tenta o Laya para o turno não perder a rota. Sem Laya (ou
  // com ele fora), o turno segue sem rota, em pi-main.
  async function fallbackRoute(
    request: string,
    promptHash: string,
    reason: string,
    ctx: any,
  ): Promise<RouteInfo | null> {
    if (!shadowConfig.enabled) {
      recordFailure(reason, promptHash, "disabled", ctx);
      return null;
    }

    const laya = await callLaya(request);

    if (!laya.ok) {
      recordFailure(reason, promptHash, `laya-failed: ${laya.reason}`, ctx);
      return null;
    }

    recordFailure(reason, promptHash, "laya", ctx);
    return routeFromLaya(laya.route, reason);
  }

  async function classifyWithJev(
    jev: any,
    request: string,
    availableSkills: Array<{ name: string; description: string }>,
    ctx: any,
  ): Promise<{ ok: true; route: RouteInfo } | { ok: false; reason: string }> {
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

    const questions = jevQuestions();

    if (availableSkills.length > 0) {
      questions.primary_skill = {
        type: "choice",
        instructions:
          "Choose the single most useful specialized skill for this request. Choose none when no skill clearly matches.",
        criteria: skillCriteria,
      };
    }

    const sampled = routingState(request, JEV_MAX_STATE_CHARS);

    // Sem prazo, um JEV lento segurava o prompt: o turno só começa depois
    // desta chamada. Latência normal fica entre 0,2 e 0,6 s.
    const timeoutMs = Math.max(500, shadowConfig.jevTimeoutMs);
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const signal = ctx.signal
      ? AbortSignal.any([ctx.signal, timeoutSignal])
      : timeoutSignal;

    const context = {
      state: {
        request: sampled.state,
        cwd: ctx.cwd,
      },
      questions,
    };

    // Versão fixa: `jev-latest` muda sem aviso e desloca os scores que os
    // limiares assumem. A segunda tentativa (erro da 1ª, dentro do mesmo
    // prazo) vai em `jev-latest`, que também cobre a versão fixa aposentada.
    const pinned = shadowConfig.jevModel
      ? { ...jev, id: shadowConfig.jevModel }
      : jev;
    const attempts = pinned === jev ? [jev, jev] : [pinned, jev];

    const startedAt = performance.now();
    let result: ClassifierResult | null = null;

    for (const model of attempts) {
      const remainingMs = timeoutMs - (performance.now() - startedAt);

      if (remainingMs <= 0 || signal.aborted) {
        break;
      }

      result = await withDeadline(
        ctx.modelRegistry.classify(model, context, { signal }) as Promise<ClassifierResult>,
        remainingMs,
      );

      if (result?.stopReason !== "error") {
        break;
      }
    }

    if (!result || result.stopReason !== "stop") {
      return {
        ok: false,
        reason:
          !result || timeoutSignal.aborted
            ? "jev-timeout"
            : result.stopReason === "error"
              ? `jev-error: ${result.errorMessage ?? "unknown"}`
              : `jev-stop-${result.stopReason}`,
      };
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
    // Limiares comparam a probabilidade da opção escolhida, não `confidence`
    // (~0,18 menor): com `confidence`, 72% das sugestões `deep` do JEV iam
    // para main (replay de 300 prompts, 30/10).
    const tierScore = decisionScore(tier);
    const taskScore = decisionScore(task);
    const taskChoice = task?.choice ?? "unknown";

    const effectiveTier = effectiveTierFor(
      suggestedTier,
      tierScore,
      taskChoice,
      taskScore,
    );

    const suggestedSkill =
      typeof skill?.choice === "string"
        ? skill.choice
        : "none";

    let effectiveSkill: string | null =
      suggestedSkill !== "none" &&
      decisionScore(skill) >= SKILL_THRESHOLD
        ? suggestedSkill
        : null;

    let skillSource: "jev" | "task-policy" | "none" =
      effectiveSkill ? "jev" : "none";

    // JEV classifies the task very reliably, but choosing one item
    // among many skills spreads probability too much.
    // Use deterministic policy when task confidence is high.
    if (
      !effectiveSkill &&
      taskScore >= TASK_SKILL_THRESHOLD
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

    return {
      ok: true,
      route: {
        engine: "jev",
        model: result.model ?? null,
        fallbackReason: null,
        task: {
          value: taskChoice,
          confidence: task?.confidence ?? 0,
          probability: chosenProbability(task),
        },
        complexity: {
          score: complexity?.score ?? 0,
          confidence: complexity?.confidence ?? 0,
        },
        tier: {
          suggested: suggestedTier,
          confidence: tier?.confidence ?? 0,
          probability: chosenProbability(tier),
          effective: effectiveTier,
        },
        review: {
          probability: reviewProbability,
          recommended: reviewProbability >= REVIEW_THRESHOLD,
        },
        skill: {
          suggested: suggestedSkill,
          confidence: skill?.confidence ?? 0,
          probability: chosenProbability(skill),
          effective: effectiveSkill,
          source: skillSource,
        },
        usage: result.usage,
        latencyMs: Math.round(performance.now() - startedAt),
        clientTruncated: sampled.clientTruncated,
        timestamp: new Date().toISOString(),
      },
    };
  }

  // Fluxo completo de um prompt: JEV, fallback Laya, registro no Mongo.
  // Esc do usuário (ctx.signal) devolve null sem fallback.
  async function routeRequest(
    request: string,
    availableSkills: Array<{ name: string; description: string }>,
    ctx: any,
  ): Promise<{ route: RouteInfo; promptHash: string } | null> {
    const promptHash = sha256(request);

    let route: RouteInfo | null;

    try {
      const jev = ctx.modelRegistry.findOfType(
        "classifier",
        "typesafe",
        "jev-latest",
      );

      const outcome = jev
        ? await classifyWithJev(jev, request, availableSkills, ctx)
        : { ok: false as const, reason: "jev-unavailable" };

      // Esc do usuário não é falha do JEV nem motivo para chamar o Laya.
      if (ctx.signal?.aborted) {
        return null;
      }

      route = outcome.ok
        ? outcome.route
        : await fallbackRoute(request, promptHash, outcome.reason, ctx);
    } catch (error) {
      // Fail open: routing must never prevent normal development.
      route = await fallbackRoute(
        request,
        promptHash,
        `jev-exception: ${errorMessage(error)}`,
        ctx,
      ).catch(() => null);
    }

    if (!route) {
      return null;
    }

    recordDecision(route, promptHash, request.length, ctx);
    return { route, promptHash };
  }

  async function flush(): Promise<void> {
    await Promise.allSettled([...pendingWrites]);
  }

  async function close(): Promise<void> {
    const client = mongoClient;
    mongoClient = null;
    routingDb = null;

    try {
      await client?.close();
    } catch {
      // fail-open
    }
  }

  return {
    shadowConfig,
    classifyWithJev,
    fallbackRoute,
    recordDecision,
    recordFailure,
    routeRequest,
    flush,
    close,
    getLastFailure: (): RouteFailure | null => lastFailure,
    resetFailure: (): void => {
      lastFailure = null;
    },
  };
}

export default function jevSkillRouter(pi: ExtensionAPI) {
  let lastRoute: RouteInfo | null = null;

  const jevRouter = createJevRouter();
  const { shadowConfig } = jevRouter;

  function advisoryFor(route: RouteInfo, skillCandidates: number) {
    const hint = [
      "[JEV ROUTING ADVISORY]",
      ...(route.engine === "laya"
        ? [`engine=laya fallback_reason=${route.fallbackReason}`]
        : []),
      `task=${route.task.value} probability=${fmt(route.task.probability ?? route.task.confidence)}`,
      `complexity=${fmt(route.complexity.score)}/4 confidence=${fmt(route.complexity.confidence)}`,
      `tier_suggested=${route.tier.suggested} probability=${fmt(route.tier.probability ?? route.tier.confidence)}`,
      `tier_policy=${route.tier.effective}`,
      `review_probability=${fmt(route.review.probability)} recommended=${route.review.recommended}`,
      `skill_candidates=${skillCandidates}`,
      `skill_suggested=${route.skill.suggested} probability=${fmt(route.skill.probability ?? route.skill.confidence)}`,
      `skill_policy=${route.skill.effective ?? "none"} source=${route.skill.source}`,
      "",
      "Policy:",
      "- With the patrese/auto model, tier_policy already chose the model for this turn. Never switch models yourself.",
      "- If skill_policy is not 'none', load that skill before substantial work when it matches the request.",
      "- If review recommended=true and this turn changed code: after implementation and automated validation, run exactly one independent review pass. Fix its blocking findings, validate again, and finish. Do not review those fixes again; list the non-blocking findings in the final reply.",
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
        details: route,
      },
    };
  }

  // Rota de outra sessão não vale para esta (/new, /resume).
  pi.on("session_start", async () => {
    lastRoute = null;
    jevRouter.resetFailure();
  });

  pi.on("session_shutdown", async () => {
    await jevRouter.close();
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

    const availableSkills = (event.systemPromptOptions.skills ?? [])
      .filter((skill) => !skill.disableModelInvocation)
      .slice(0, MAX_SKILLS);

    // Nunca reaproveita a rota de um prompt anterior.
    lastRoute = null;

    const routed = await jevRouter.routeRequest(request, availableSkills, ctx);

    if (!routed) {
      return;
    }

    const { route, promptHash } = routed;
    lastRoute = route;

    // Other extensions may gate their own work on this decision.
    pi.events.emit("jev:route", { promptHash, route });

    return advisoryFor(route, availableSkills.length);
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
      const lastFailure = jevRouter.getLastFailure();
      const failureLines = lastFailure
        ? [
            `última falha: ${lastFailure.reason} (${lastFailure.at})`,
            `fallback: ${lastFailure.fallback}`,
          ]
        : [];

      if (!lastRoute) {
        ctx.ui.notify(
          [
            "JEV Router: nenhuma classificação disponível nesta sessão.",
            ...failureLines,
          ].join("\n"),
          "info",
        );
        return;
      }

      const lines = [
        lastRoute.engine === "jev"
          ? `JEV (${lastRoute.model ?? "?"})`
          : `Laya (fallback: ${lastRoute.fallbackReason})`,
        `task: ${lastRoute.task.value} (p=${fmt(lastRoute.task.probability ?? lastRoute.task.confidence)})`,
        `complexity: ${fmt(lastRoute.complexity.score)}/4`,
        `tier: ${lastRoute.tier.suggested} (p=${fmt(lastRoute.tier.probability ?? lastRoute.tier.confidence)}) -> ${lastRoute.tier.effective}`,
        `skill: ${lastRoute.skill.suggested} (p=${fmt(lastRoute.skill.probability ?? lastRoute.skill.confidence)}) -> ${lastRoute.skill.effective ?? "none"} [${lastRoute.skill.source}]`,
        `review: ${fmt(lastRoute.review.probability)} -> ${lastRoute.review.recommended ? "yes" : "no"}`,
        `latency: ${lastRoute.latencyMs}ms`,
        `fallback Laya: ${shadowConfig.enabled ? "ligado" : "desligado"}`,
      ];

      if (failureLines.length > 0) {
        lines.push("", ...failureLines);
      }

      ctx.ui.notify(lines.join("\n"), "info");
    },
  });
}
