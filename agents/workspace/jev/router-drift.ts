// Deriva de combos do 9router: compara a especificação (combos.spec) com os combos efetivos (sqlite) e com o catálogo
// de modelos. Somente leitura: produz relatório e um plano em dry-run; nunca escreve no servidor.
export type Combo = { name: string; models: string[] };
export interface Drift { combo: string; kind: "missing_live" | "extra_live" | "order" | "extra_model" | "missing_model" | "unknown_model"; detail: string }

export function parseSpec(text: string): Combo[] {
  const out: Combo[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const i = line.indexOf(":");
    if (i < 1) throw new Error(`linha inválida na spec: ${line.slice(0, 60)}`);
    const models = line.slice(i + 1).split(">").map((m) => m.trim()).filter(Boolean);
    if (!models.length) throw new Error(`combo sem modelos: ${line.slice(0, 40)}`);
    out.push({ name: line.slice(0, i).trim(), models });
  }
  return out;
}

export function compare(spec: Combo[], live: Combo[], catalog?: Set<string>): Drift[] {
  const drift: Drift[] = [];
  const byName = new Map(live.map((c) => [c.name, c]));
  for (const s of spec) {
    const l = byName.get(s.name);
    if (!l) { drift.push({ combo: s.name, kind: "missing_live", detail: "existe na spec e não no servidor" }); continue; }
    const extra = l.models.filter((m) => !s.models.includes(m));
    const missing = s.models.filter((m) => !l.models.includes(m));
    for (const m of extra) drift.push({ combo: s.name, kind: "extra_model", detail: `${m} está no servidor e não na spec` });
    for (const m of missing) drift.push({ combo: s.name, kind: "missing_model", detail: `${m} está na spec e não no servidor` });
    const common = s.models.filter((m) => l.models.includes(m));
    const liveCommon = l.models.filter((m) => s.models.includes(m));
    if (!extra.length && !missing.length ? s.models.join() !== l.models.join() : common.join() !== liveCommon.join()) drift.push({ combo: s.name, kind: "order", detail: `ordem difere: spec ${common.join(" > ")} | servidor ${liveCommon.join(" > ")}` });
    if (catalog) for (const m of new Set([...s.models, ...l.models])) if (!catalog.has(m) && !m.includes("*")) drift.push({ combo: s.name, kind: "unknown_model", detail: `${m} não aparece no catálogo (/v1/models)` });
  }
  const specNames = new Set(spec.map((s) => s.name));
  for (const l of live) if (!specNames.has(l.name)) drift.push({ combo: l.name, kind: "extra_live", detail: "existe no servidor e não na spec (legado/UI)" });
  return drift;
}

// Plano de reconciliação em dry-run: o que mudaria o servidor para a spec. Nunca executado por esta ferramenta.
export function plan(spec: Combo[], drift: Drift[]): string[] {
  const names = new Set(drift.filter((d) => ["missing_live", "order", "extra_model", "missing_model"].includes(d.kind)).map((d) => d.combo));
  const q = (v: string) => `'${v.replace(/'/g, "''")}'`; // literal SQL seguro: aspas simples dobradas
  return spec.filter((s) => names.has(s.name)).map((s) => `UPDATE combos SET models=${q(JSON.stringify(s.models))} WHERE name=${q(s.name)}  -- aplicar só com backup e autorização`);
}
