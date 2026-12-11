// Fila de merge consciente de dependências + registro no Second Brain. Determinística; não faz merge.
// Quem integra continua sendo o `mergeGate` do jev-run (identidade do remoto, SHA exato, checks, revisão, política do projeto).
// Aqui só se decide a ORDEM e o que está elegível, adiado ou bloqueado, e se grava o estado real.
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { findCycles, type DocNode } from "./docdeps.ts";

export type Delivery = {
  docId: string; pr: number; sha: string;
  state: "in_review" | "changes_requested" | "approved" | "suspended" | "merged";
  checks: "green" | "red" | "pending";
  /** só preenchido quando o merge realmente aconteceu */
  mergedSha?: string;
};
export type Baseline = { ref: string; sha: string };
export type Queue = {
  baseline: Baseline;
  eligible: string[];
  /** ordem planejada de merge (subconjunto de eligible) */
  order: Array<{ docId: string; pr: number; sha: string; verifyOn: string }>;
  deferred: Array<{ docId: string; pr?: number; reason: string }>;
  blockers: Array<{ docId: string; blockedBy: string[]; reason: string }>;
  merged: Array<{ docId: string; pr: number; mergedSha: string }>;
};

export function buildQueue(docs: DocNode[], deliveries: Delivery[], baseline: Baseline): Queue {
  const byId = new Map(docs.map((d) => [d.id, d]));
  const live = deliveries.filter((d) => d.state !== "merged");
  const merged = deliveries.filter((d) => d.state === "merged" && d.mergedSha).map((d) => ({ docId: d.docId, pr: d.pr, mergedSha: d.mergedSha! }));
  const mergedIds = new Set([...merged.map((m) => m.docId), ...docs.filter((d) => d.status === "INTEGRATED").map((d) => d.id)]);
  const deferred: Queue["deferred"] = [], blockers: Queue["blockers"] = [];

  const candidates = new Map<string, Delivery>();
  for (const d of live) {
    const doc = byId.get(d.docId);
    // O documento aprovado é o contrato do merge: ausente, não aprovado ou com aprovação invalidada por mudança de requisito nunca é elegível.
    if (!doc || !["APPROVED", "IN_PROGRESS"].includes(doc.status)) blockers.push({ docId: d.docId, blockedBy: [], reason: !doc ? "documento da entrega não encontrado" : doc.drift || doc.unsigned ? "aprovação invalidada (requisitos mudaram ou assinatura ausente): reaprovar antes de integrar" : `documento não aprovado (${doc.status})` });
    else if (d.state === "suspended") blockers.push({ docId: d.docId, blockedBy: [], reason: "tarefa suspensa: aguarda decisão do proprietário" });
    else if (d.state !== "approved") deferred.push({ docId: d.docId, pr: d.pr, reason: d.state === "changes_requested" ? "achados abertos: correção pendente" : "revisão independente pendente" });
    else if (d.checks === "red") blockers.push({ docId: d.docId, blockedBy: [], reason: "CI falhando no SHA candidato" });
    else if (d.checks === "pending") deferred.push({ docId: d.docId, pr: d.pr, reason: "CI pendente" });
    else candidates.set(d.docId, d);
  }

  // Documentos em ciclo não têm ordem possível: nunca elegíveis, mesmo com PR aprovado e CI verde.
  const cyc = findCycles(new Map(docs.map((d) => [d.id, d]))).flat();
  for (const id of cyc) if (candidates.delete(id)) blockers.push({ docId: id, blockedBy: cyc.filter((x) => x !== id), reason: "ciclo de dependências: sem ordem de integração possível" });

  // Elegível = aprovada + CI verde + cada dependência já integrada ou elegível antes dela. Ponto fixo: remove quem depende de quem caiu.
  let changed = true;
  while (changed) {
    changed = false;
    for (const [id] of candidates) {
      const missing = (byId.get(id)?.dependsOn ?? []).filter((x) => !mergedIds.has(x) && !candidates.has(x));
      if (missing.length) {
        const upstream = missing.map((x) => deliveries.find((d) => d.docId === x && d.state !== "merged"));
        const hard = upstream.some((u) => u?.state === "suspended" || u?.checks === "red");
        (hard ? blockers : deferred).push(hard ? { docId: id, blockedBy: missing, reason: `dependência bloqueada: ${missing.join(", ")}` } : { docId: id, pr: candidates.get(id)!.pr, reason: `aguarda ${missing.join(", ")}` } as any);
        candidates.delete(id);
        changed = true;
      }
    }
  }

  const level = new Map<string, number>();
  const lv = (id: string): number => {
    if (level.has(id)) return level.get(id)!;
    level.set(id, 0); // proteção contra ciclo residual
    const l = Math.max(-1, ...(byId.get(id)?.dependsOn ?? []).filter((x) => candidates.has(x)).map(lv)) + 1;
    level.set(id, l);
    return l;
  };
  const ids = [...candidates.keys()].sort((a, b) => lv(a) - lv(b) || a.localeCompare(b));
  // Cada passo é verificado sobre a base MAIS os passos anteriores: a verificação combinada nunca usa a base antiga.
  const order = ids.map((id, i) => ({ docId: id, pr: candidates.get(id)!.pr, sha: candidates.get(id)!.sha, verifyOn: i === 0 ? baseline.sha : `${baseline.ref}+${ids.slice(0, i).join("+")}` }));
  return { baseline, eligible: ids, order, deferred: deferred.sort((a, b) => a.docId.localeCompare(b.docId)), blockers: blockers.sort((a, b) => a.docId.localeCompare(b.docId)), merged };
}

const START = "<!-- docflow:queue:start -->", END = "<!-- docflow:queue:end -->";

export function renderQueue(q: Queue, at = new Date().toISOString()): string {
  const li = (a: string[]) => (a.length ? a.map((x) => `- ${x}`).join("\n") : "- nenhum");
  return [
    START,
    "## Fila de integração (registrada pelo fluxo; fatos, não plano)",
    `Atualizado em ${at}.`,
    "",
    `**Baseline oficial:** \`${q.baseline.ref}\` @ \`${q.baseline.sha}\``,
    "",
    "**Elegíveis para merge:**", li(q.eligible),
    "",
    "**Ordem planejada de merge** (cada passo é verificado sobre a base + passos anteriores):",
    li(q.order.map((o, i) => `${i + 1}. ${o.docId} — PR #${o.pr} @ \`${o.sha.slice(0, 8)}\` verificar sobre \`${o.verifyOn}\``)),
    "",
    "**Adiados:**", li(q.deferred.map((d) => `${d.docId}${d.pr ? ` (PR #${d.pr})` : ""}: ${d.reason}`)),
    "",
    "**Bloqueios de dependência:**", li(q.blockers.map((b) => `${b.docId}: ${b.reason}`)),
    "",
    "**Integrados de fato:**", li(q.merged.map((m) => `${m.docId} — PR #${m.pr} em \`${m.mergedSha.slice(0, 8)}\``)),
    END,
  ].join("\n");
}

/** Grava o bloco no arquivo do Second Brain, substituindo o anterior; o resto do arquivo não é tocado. */
export function writeQueue(file: string, q: Queue, at?: string): void {
  const block = renderQueue(q, at);
  const cur = existsSync(file) ? readFileSync(file, "utf8") : "";
  const a = cur.indexOf(START), b = cur.indexOf(END);
  const next = a >= 0 && b > a ? cur.slice(0, a) + block + cur.slice(b + END.length) : `${cur.trimEnd()}${cur.trim() ? "\n\n" : ""}${block}\n`;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, next);
}
