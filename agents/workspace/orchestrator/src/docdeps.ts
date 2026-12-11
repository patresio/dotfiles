// Resolvedor mínimo de dependências entre documentos (Spec-Driven). Fonte canônica: o front matter dos próprios Markdown.
//   ---
//   id: ADR-014            identidade estável (nunca muda; o nome do arquivo pode mudar)
//   status: APPROVED       DRAFT | APPROVED | IN_PROGRESS | INTEGRATED | DEFERRED | REJECTED | SUPERSEDED
//   depends_on: [ADR-012, SPEC-003]
//   issue: 123             opcional (Issue do GitHub que originou o documento)
//   ---
// Sem modelo, sem rede. Só decide o que é provável por regra: o que pode rodar, em que ordem, o que roda junto e o que espera.
// Regras duras: INTEGRATED nunca reabre; pré-requisito não aprovado nunca executa; ciclo e ausente bloqueiam.
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { extname, join, relative, resolve } from "node:path";

export type DocStatus = "DRAFT" | "APPROVED" | "IN_PROGRESS" | "INTEGRATED" | "DEFERRED" | "REJECTED" | "SUPERSEDED";
export type DocNode = {
  id: string; title: string; status: DocStatus; dependsOn: string[]; issue?: number; file: string;
  /** hash da revisão atual (requisitos) e da revisão que o proprietário aprovou; divergência = aprovação invalidada */
  revision?: string; approvedRev?: string;
  /** o front matter diz APPROVED/IN_PROGRESS, mas o conteúdo mudou depois da aprovação: vale como DRAFT */
  drift?: boolean;
  /** há chave de aprovação no overlay privado e a aprovação não traz assinatura válida: vale como DRAFT */
  unsigned?: boolean;
};
export type TaskState = "integrated" | "ready" | "blocked" | "deferred";
export type PlanTask = { id: string; state: TaskState; level?: number; reason?: string; blockedBy?: string[]; warning?: string };
export type DocPlan = {
  target: string;
  /** o alvo pode ser executado (aprovado, sem ciclo, sem ausente na sua cadeia) */
  ok: boolean;
  tasks: PlanTask[];
  /** ordem topológica só das tarefas prontas */
  order: string[];
  /** grupos paralelos: tudo no mesmo grupo é independente entre si; o grupo N só começa quando N-1 integrou */
  groups: string[][];
  missing: string[];
  cycles: string[][];
};

const STATUS_ALIASES: Record<string, DocStatus> = {
  draft: "DRAFT", rascunho: "DRAFT", proposta: "DRAFT", proposed: "DRAFT",
  approved: "APPROVED", aprovado: "APPROVED", aprovada: "APPROVED", accepted: "APPROVED", aceita: "APPROVED", aceito: "APPROVED",
  in_progress: "IN_PROGRESS", "em andamento": "IN_PROGRESS",
  integrated: "INTEGRATED", integrado: "INTEGRATED", integrada: "INTEGRATED", implemented: "INTEGRATED", implementada: "INTEGRATED",
  deferred: "DEFERRED", adiado: "DEFERRED", adiada: "DEFERRED",
  rejected: "REJECTED", rejeitada: "REJECTED", rejeitado: "REJECTED",
  superseded: "SUPERSEDED", "substituída": "SUPERSEDED", substituida: "SUPERSEDED", deprecated: "SUPERSEDED", descontinuada: "SUPERSEDED",
};
const EXECUTABLE: DocStatus[] = ["APPROVED", "IN_PROGRESS"];

export function normalizeStatus(raw: string | undefined): DocStatus {
  const k = (raw ?? "").toLowerCase().replace(/[*`]/g, "").trim();
  if (STATUS_ALIASES[k]) return STATUS_ALIASES[k];
  const first = k.split(/[\s(—-]/)[0];
  return STATUS_ALIASES[first] ?? "DRAFT"; // desconhecido nunca vale como aprovado
}

const list = (v: string | undefined) => (v ?? "").replace(/^\[|\]$/g, "").split(/[,;]/).map((x) => x.replace(/["'`]/g, "").trim()).filter(Boolean);
const ID = /^[A-Za-z][A-Za-z0-9]*-\d+$/;

/** Hash do que o proprietário aprova: título, dependências e corpo. Metadados de ciclo de vida (status, aprovação, Issue) e o estado das caixas
 *  de checklist ficam de fora: marcar progresso não invalida a aprovação, mudar requisito invalida. */
export function revisionOf(text: string): string {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  const fm = m?.[1] ?? "";
  const body = (m ? text.slice(m[0].length) : text).replace(/\r\n/g, "\n").replace(/\[[ xX]\]/g, "[ ]").replace(/[ \t]+$/gm, "").trim();
  const get = (k: string) => new RegExp(`^${k}\\s*:\\s*(.*)$`, "im").exec(fm)?.[1]?.replace(/#.*$/, "").trim() ?? "";
  const deps = list(get("depends_on")).sort().join(",");
  return createHash("sha256").update(`${get("title")}\n${deps}\n${body}`).digest("hex").slice(0, 16);
}

/** Assinatura da aprovação: HMAC(chave do overlay privado, id|revisão|aprovador). Quem só tem acesso ao conteúdo do repositório não a forja. */
export const approvalSig = (key: string, id: string, rev: string, by: string) => createHmac("sha256", key).update(`${id}|${rev}|${by}`).digest("hex").slice(0, 32);

export function parseDoc(text: string, file: string, key?: string): DocNode | null {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? "";
  const get = (k: string) => new RegExp(`^${k}\\s*:\\s*(.*)$`, "im").exec(fm)?.[1]?.trim();
  const id = get("id");
  if (!id || !ID.test(id)) return null; // sem identidade estável não participa do grafo
  // depends_on aceita lista em linha ([A, B]) ou em bloco (- A)
  let dep = get("depends_on");
  if (dep === "" || dep === undefined) {
    const blk = /^depends_on\s*:\s*\r?\n((?:\s*-\s*.+\r?\n?)+)/im.exec(fm)?.[1];
    dep = blk ? blk.split(/\r?\n/).map((l) => l.replace(/^\s*-\s*/, "")).filter(Boolean).join(",") : "";
  }
  const issue = Number(get("issue")?.replace(/\D/g, ""));
  const declared = normalizeStatus(get("status"));
  const revision = revisionOf(text);
  const approvedRev = get("approved_rev")?.replace(/#.*$/, "").trim() || undefined;
  // Aprovação presa à revisão: se o conteúdo mudou depois de aprovar, o documento volta a valer como DRAFT. INTEGRATED nunca reabre.
  // Aprovação legada (sem approved_rev, ex.: ADR "Aceita" antigo) segue valendo; o plano avisa que ela não está presa a uma revisão.
  const drift = EXECUTABLE.includes(declared) && !!approvedRev && approvedRev !== revision;
  // Com chave configurada, aprovação (inclusive a legada) só vale com assinatura correta para esta revisão e este aprovador.
  const sig = get("approved_sig")?.replace(/#.*$/, "").trim() ?? "";
  const by = get("approved_by")?.replace(/#.*$/, "").trim() ?? "";
  const expected = key && approvedRev ? approvalSig(key, id, approvedRev, by) : "";
  const unsigned = !!key && EXECUTABLE.includes(declared) && !drift && !(expected && sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected)));
  return { id, title: (get("title") ?? "").replace(/^["']|["']$/g, ""), status: drift || unsigned ? "DRAFT" : declared, dependsOn: list(dep), ...(issue ? { issue } : {}), file, revision, ...(approvedRev ? { approvedRev } : {}), ...(drift ? { drift } : {}), ...(unsigned ? { unsigned } : {}) };
}

export function loadDocs(root: string, paths: string[] = ["docs"], key?: string): DocNode[] {
  const out: DocNode[] = [];
  const walk = (abs: string) => {
    if (!existsSync(abs)) return;
    if (statSync(abs).isDirectory()) { for (const e of readdirSync(abs)) if (!e.startsWith(".") && e !== "node_modules") walk(join(abs, e)); return; }
    if (extname(abs).toLowerCase() !== ".md") return;
    const d = parseDoc(readFileSync(abs, "utf8"), relative(root, abs), key);
    if (d) out.push(d);
  };
  for (const p of paths) walk(resolve(root, p));
  return out;
}

/** Componentes fortemente conexos com mais de um nó (ou laço em si mesmo): os ciclos reais do grafo. */
export function findCycles(nodes: Map<string, DocNode>): string[][] {
  let idx = 0;
  const index = new Map<string, number>(), low = new Map<string, number>(), onStack = new Set<string>(), stack: string[] = [], out: string[][] = [];
  const visit = (v: string) => {
    index.set(v, idx); low.set(v, idx); idx++; stack.push(v); onStack.add(v);
    for (const w of nodes.get(v)!.dependsOn) {
      if (!nodes.has(w)) continue;
      if (!index.has(w)) { visit(w); low.set(v, Math.min(low.get(v)!, low.get(w)!)); }
      else if (onStack.has(w)) low.set(v, Math.min(low.get(v)!, index.get(w)!));
    }
    if (low.get(v) === index.get(v)) {
      const comp: string[] = [];
      let w: string;
      do { w = stack.pop()!; onStack.delete(w); comp.push(w); } while (w !== v);
      if (comp.length > 1 || nodes.get(v)!.dependsOn.includes(v)) out.push(comp.sort());
    }
  };
  for (const id of [...nodes.keys()].sort()) if (!index.has(id)) visit(id);
  return out.sort((a, b) => a[0].localeCompare(b[0]));
}

export function resolvePlan(docs: DocNode[], target: string): DocPlan {
  const nodes = new Map(docs.map((d) => [d.id, d]));
  const missing = new Set<string>();
  const closure: string[] = [];
  const seen = new Set<string>();
  const walk = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    const n = nodes.get(id);
    if (!n) { missing.add(id); return; }
    closure.push(id);
    n.dependsOn.forEach(walk);
  };
  walk(target);

  const cycles = findCycles(new Map(closure.map((id) => [id, nodes.get(id)!]))).filter((c) => c.length);
  const inCycle = new Set(cycles.flat());
  const state = new Map<string, PlanTask>();
  const level = new Map<string, number>();

  // Avaliação em profundidade (o grafo restante é acíclico para quem não está em ciclo).
  const evalNode = (id: string, trail: Set<string>): PlanTask => {
    const hit = state.get(id);
    if (hit) return hit;
    const n = nodes.get(id)!;
    const set = (t: PlanTask) => (state.set(id, t), t);
    if (n.status === "INTEGRATED") return set({ id, state: "integrated" }); // nunca reabre
    if (inCycle.has(id)) return set({ id, state: "blocked", reason: `ciclo de dependências: ${cycles.find((c) => c.includes(id))!.join(" → ")}`, blockedBy: cycles.find((c) => c.includes(id))!.filter((x) => x !== id) });
    if (n.status === "REJECTED" || n.status === "SUPERSEDED") return set({ id, state: "blocked", reason: `documento ${n.status.toLowerCase()}: não executa` });
    if (n.status === "DEFERRED") return set({ id, state: "deferred", reason: "adiado pelo proprietário" });
    if (!EXECUTABLE.includes(n.status)) return set({ id, state: "blocked", reason: n.drift ? "requisitos mudaram depois da aprovação: reaprovar a nova revisão (docs-approve)" : n.unsigned ? "aprovação sem assinatura válida do proprietário (chave do overlay privado): reaprovar com docs-approve" : `não aprovado (${n.status}): aguarda aprovação do proprietário` });
    const waiting: string[] = [];
    let lvl = 0;
    for (const d of n.dependsOn) {
      if (!nodes.has(d)) { waiting.push(d); continue; }
      if (trail.has(d)) continue;
      const t = evalNode(d, new Set([...trail, id]));
      if (t.state === "integrated") continue;
      if (t.state === "ready") { lvl = Math.max(lvl, (t.level ?? 0) + 1); continue; }
      waiting.push(d);
    }
    if (waiting.length) {
      const why = waiting.map((d) => (nodes.has(d) ? `${d} (${state.get(d)?.state ?? "?"})` : `${d} (ausente)`));
      return set({ id, state: "deferred", reason: `aguarda ${why.join(", ")}`, blockedBy: waiting });
    }
    level.set(id, lvl);
    return set({ id, state: "ready", level: lvl, ...(n.approvedRev ? {} : { warning: "aprovação sem revisão registrada (legada)" }) });
  };
  for (const id of closure) evalNode(id, new Set());

  const tasks = closure.map((id) => state.get(id)!).sort((a, b) => (a.level ?? 99) - (b.level ?? 99) || a.id.localeCompare(b.id));
  const ready = tasks.filter((t) => t.state === "ready");
  const groups: string[][] = [];
  for (const t of ready) (groups[t.level!] ??= []).push(t.id);
  const compact = groups.filter(Boolean).map((g) => g.sort());
  const tgt = state.get(target);
  const nodeT = nodes.get(target);
  // O alvo só é "ok" se ele próprio é aprovado e nada na sua cadeia está ausente ou em ciclo; o que ficou adiado espera, não bloqueia.
  const ok = !!nodeT && tgt?.state !== "blocked" && !missing.size && !cycles.length;
  return { target, ok, tasks, order: compact.flat(), groups: compact, missing: [...missing].sort(), cycles };
}

/** Documentos que dependem (direta ou transitivamente) dos ids informados: para reavaliar o que ficou adiado. */
export function dependents(docs: DocNode[], ids: string[]): string[] {
  const out = new Set<string>();
  const grow = (x: string) => docs.filter((d) => d.dependsOn.includes(x) && !out.has(d.id)).forEach((d) => (out.add(d.id), grow(d.id)));
  ids.forEach(grow);
  return [...out].sort();
}

/** Alocação de identidade estável: próximo número livre do prefixo, olhando todos os documentos do repositório. */
export function allocateId(docs: DocNode[], prefix: string): string {
  const p = prefix.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!p) throw new Error("prefixo inválido");
  const max = docs.map((d) => d.id).filter((i) => i.startsWith(p + "-")).reduce((m, i) => Math.max(m, Number(i.slice(p.length + 1))), 0);
  return `${p}-${String(max + 1).padStart(3, "0")}`;
}

/** Troca (ou acrescenta) campos do front matter, sem tocar no corpo. Exige que o front matter exista e tenha `status`. */
export function setFields(file: string, fields: Record<string, string>): boolean {
  const text = readFileSync(file, "utf8");
  const m = /^(---\r?\n)([\s\S]*?)(\r?\n---)/.exec(text);
  if (!m) return false; // sem front matter não há onde gravar; campo ausente (ex.: status) é acrescentado
  let fm = m[2];
  for (const [k, v] of Object.entries(fields)) {
    const re = new RegExp(`^${k}\\s*:.*$`, "im");
    fm = re.test(fm) ? fm.replace(re, () => `${k}: ${v}`) : `${fm}\n${k}: ${v}`;
  }
  writeFileSync(file, text.replace(m[0], () => m[1] + fm + m[3]));
  return true;
}
export const setStatus = (file: string, status: DocStatus) => setFields(file, { status });

/** Aprovação do proprietário: grava quem aprovou e a revisão EXATA aprovada. Só vale para DRAFT (inclui aprovação invalidada por mudança). */
export function approve(file: string, by: string, key?: string): { ok: boolean; revision?: string; reason?: string } {
  const d = parseDoc(readFileSync(file, "utf8"), file, key);
  if (!d) return { ok: false, reason: "documento sem identidade" };
  if (d.status !== "DRAFT") return { ok: false, reason: `está ${d.status}; só DRAFT é aprovado` };
  // A revisão não depende dos campos de status/aprovação, então gravá-los não a altera.
  if (!setFields(file, { status: "APPROVED", approved_by: by, approved_rev: d.revision!, ...(key ? { approved_sig: approvalSig(key, d.id, d.revision!, by) } : {}) })) return { ok: false, reason: "não foi possível gravar a aprovação no front matter" };
  const after = parseDoc(readFileSync(file, "utf8"), file, key);
  if (after?.status !== "APPROVED" || after.approvedRev !== d.revision) return { ok: false, reason: "a aprovação não foi gravada como esperado" };
  return { ok: true, revision: d.revision };
}
