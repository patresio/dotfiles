// Piloto: auditoria de inconsistência documental (SOMENTE LEITURA no repositório auditado).
//
// 1) Busca determinística de candidatos: compara o estado do Feature Registry
//    (DELIVERY.md, fonte canônica) com o cabeçalho Status:/State: de cada
//    spec.md/plan.md/contract.md da feature.
// 2) O JEV só classifica a relação semântica dos candidatos (consistent,
//    stale_header, contradiction, ambiguous). Nada é escrito no repositório.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";

import { decideDocInconsistency, decideDocRelevance, tokens, type DecisionLayer } from "./decision-layer.ts";

export type RegistryRow = { feature: string; name: string; state: string; link: string };
export type Candidate = {
  feature: string;
  registryState: string;
  path: string; // relativo ao repositório
  line: number;
  field: "Status" | "State";
  headerValue: string;
  header: string; // primeiras linhas do cabeçalho (entrada do JEV)
  rule: "blocker-vs-done" | "state-mismatch";
};

export function parseRegistry(delivery: string): RegistryRow[] {
  const start = delivery.indexOf("## Feature Registry");
  if (start < 0) return [];
  const rows: RegistryRow[] = [];
  for (const line of delivery.slice(start).split("\n")) {
    if (rows.length && !line.startsWith("|")) break;
    const cells = line.split("|").map((c) => c.trim());
    if (!/^F\d{3}$/.test(cells[1] ?? "")) continue;
    const link = /\]\(([^)]+)\)/.exec(cells[10] ?? "")?.[1] ?? "";
    rows.push({ feature: cells[1], name: cells[2], state: cells[4], link });
  }
  return rows;
}

const token = (v: string) => /^[A-Za-z_]+/.exec(v.trim().replace(/[`*]/g, ""))?.[0]?.toUpperCase() ?? "";
const DONE_LIKE = new Set(["DONE", "EVIDENCE_COMPLETE"]);

function equivalent(headerTok: string, registry: string): boolean {
  if (!headerTok) return true;
  return headerTok === registry || registry.includes(headerTok) || headerTok.includes(registry);
}

export function findCandidates(repo: string): { rows: RegistryRow[]; candidates: Candidate[]; scanned: number } {
  const deliveryPath = join(repo, "docs/engineering/DELIVERY.md");
  if (!existsSync(deliveryPath)) return { rows: [], candidates: [], scanned: 0 };
  const rows = parseRegistry(readFileSync(deliveryPath, "utf8"));
  const candidates: Candidate[] = [];
  let scanned = 0;
  for (const row of rows) {
    if (!row.link) continue;
    const dir = dirname(join(repo, "docs/engineering", row.link));
    for (const file of ["spec.md", "plan.md", "contract.md"]) {
      const p = join(dir, file);
      if (!existsSync(p)) continue;
      scanned += 1;
      const lines = readFileSync(p, "utf8").split("\n").slice(0, 30);
      lines.forEach((text, i) => {
        const m = /^>?\s*\**(Status|State)\**:\**\s*(.+)$/.exec(text);
        if (!m) return;
        const field = m[1] as "Status" | "State";
        const tok = token(m[2]);
        if (equivalent(tok, row.state)) return;
        const blocker = /BLOCK|BLOQUEAD/i.test(m[2]) && DONE_LIKE.has(row.state);
        candidates.push({
          feature: row.feature,
          registryState: row.state,
          path: relative(repo, p),
          line: i + 1,
          field,
          headerValue: m[2].slice(0, 160),
          header: lines.slice(0, 12).join("\n"),
          rule: blocker ? "blocker-vs-done" : "state-mismatch",
        });
      });
    }
  }
  candidates.sort((a, b) => (a.rule === b.rule ? a.path.localeCompare(b.path) : a.rule === "blocker-vs-done" ? -1 : 1));
  return { rows, candidates, scanned };
}

async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

export async function auditInconsistencies(layer: DecisionLayer, repo: string, limit: number) {
  const { rows, candidates, scanned } = findCandidates(repo);
  const batch = candidates.slice(0, limit);
  const decisions = await pool(batch, 4, (c) => decideDocInconsistency(layer, c));
  const findings = batch.map((c, i) => ({
    feature: c.feature,
    path: c.path,
    line: c.line,
    rule: c.rule,
    registryState: c.registryState,
    header: `${c.field}: ${c.headerValue}`,
    decisionId: decisions[i].decisionId,
    mode: decisions[i].mode,
    status: decisions[i].status,
    jev: decisions[i].answer,
    confidence: decisions[i].confidence,
    flagged: decisions[i].effective, // em SHADOW é sempre "unclassified"
  }));
  const dist: Record<string, number> = {};
  for (const f of findings) dist[String(f.jev)] = (dist[String(f.jev)] ?? 0) + 1;
  return {
    repo,
    registryFeatures: rows.length,
    filesScanned: scanned,
    candidates: candidates.length,
    classified: batch.length,
    byRule: Object.fromEntries(["blocker-vs-done", "state-mismatch"].map((r) => [r, candidates.filter((c) => c.rule === r).length])),
    jevDistribution: dist,
    findings,
  };
}

// ---------- Relevância: candidatos determinísticos por sobreposição lexical ----------
function walk(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir)) {
    if (e.startsWith(".") || e === "node_modules") continue;
    const p = join(dir, e);
    const s = statSync(p);
    if (s.isDirectory()) walk(p, out);
    else if (e.endsWith(".md")) out.push(p);
  }
  return out;
}

export async function auditRelevance(layer: DecisionLayer, repo: string, task: string, topN: number) {
  const tt = tokens(task);
  const files = [...walk(join(repo, "docs")), ...walk(join(repo, "second-brain")), join(repo, "AGENTS.md")].filter(existsSync);
  const scored = files
    .map((p) => {
      const text = readFileSync(p, "utf8");
      const dt = tokens(`${relative(repo, p)} ${text.slice(0, 3000)}`);
      let hits = 0;
      for (const w of tt) if (dt.has(w)) hits += 1;
      return { path: relative(repo, p), text, hits };
    })
    .filter((f) => f.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, topN);
  // Contexto obrigatório entra sempre na lista, sem ser enviado ao JEV.
  for (const m of layer.config.mandatoryContext) {
    const p = join(repo, m);
    if (existsSync(p) && !scored.some((s) => s.path === m)) scored.push({ path: m, text: readFileSync(p, "utf8"), hits: 0 });
  }
  const decisions = await pool(scored, 4, (f) => decideDocRelevance(layer, task, { path: f.path, excerpt: f.text }));
  return {
    task: task.slice(0, 200),
    considered: files.length,
    candidates: scored.length,
    results: scored.map((f, i) => ({
      path: f.path,
      lexicalHits: f.hits,
      mode: decisions[i].mode,
      status: decisions[i].status,
      jev: decisions[i].answer,
      confidence: decisions[i].confidence,
      effective: decisions[i].effective,
      guarded: decisions[i].guarded,
    })),
  };
}
