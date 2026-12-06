// Validação DETERMINÍSTICA de documentação (Spec-Driven Development). Sem modelo: só o que dá para provar por regra.
// Fatos x decisões x propostas: o documento precisa dizer qual é cada um (campo Status e seções), e afirmações de implementação
// citam a fonte (arquivo, teste ou configuração) entre crases ou em link.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";

export type DocProblem = { file: string; line?: number; rule: string; message: string };
export type DocsReport = { ok: boolean; files: string[]; problems: DocProblem[] };

const ADR_STATUS = ["proposta", "aceita", "rejeitada", "substituída", "substituida", "descontinuada", "proposed", "accepted", "rejected", "superseded", "deprecated"];
const ADR_SECTIONS: Array<[string, RegExp]> = [["Contexto", /^#{1,4}\s*(?:contexto|context)\b/im], ["Alternativas", /^#{1,4}\s*(?:alternativas|alternatives)\b/im], ["Decisão", /^#{1,4}\s*(?:decis[aã]o|decision)\b/im], ["Consequências", /^#{1,4}\s*(?:consequ[eê]ncias|consequences)\b/im]];
const PLACEHOLDER = /\b(TBD|TODO|XXX|FIXME)\b/;
const FORM_PLACEHOLDER = /\[PREENCHER[^\]]*\]|<preencher[^>]*>/i;

function expand(paths: string[], root: string): string[] {
  const out: string[] = [];
  const walk = (p: string) => {
    const abs = resolve(root, p);
    if (!existsSync(abs)) return void out.push(abs);
    if (statSync(abs).isDirectory()) for (const e of readdirSync(abs)) { if (!e.startsWith(".") && e !== "node_modules") walk(join(abs, e)); }
    else if (extname(abs).toLowerCase() === ".md") out.push(abs);
  };
  for (const p of paths.length ? paths : ["docs"]) walk(p);
  return [...new Set(out)];
}

export function docsCheck(paths: string[], root: string): DocsReport {
  const files = expand(paths, root);
  const problems: DocProblem[] = [];
  const add = (file: string, rule: string, message: string, line?: number) => problems.push({ file: relative(root, file), rule, message, ...(line ? { line } : {}) });
  if (!files.length) problems.push({ file: ".", rule: "vazio", message: "nenhum documento Markdown encontrado" });
  for (const f of files) {
    if (!existsSync(f)) { add(f, "existe", "arquivo ou diretório informado não existe"); continue; }
    const text = readFileSync(f, "utf8");
    const lines = text.split("\n");
    if (!text.trim()) { add(f, "vazio", "documento vazio"); continue; }
    const isAdr = !/\/README\.md$/i.test(relative(root, f)) && /(^|\/)adr\/|(^|\/)adr-?\d|(^|\/)\d{4}-.+\.md$/i.test(relative(root, f)) && /adr/i.test(relative(root, f));
    // links relativos resolvem
    lines.forEach((l, i) => {
      for (const m of l.matchAll(/\]\(([^)\s]+)\)/g)) {
        const t = m[1].split("#")[0];
        if (!t || /^(https?:|mailto:|tel:)/i.test(t)) continue;
        if (!existsSync(resolve(dirname(f), t))) add(f, "link", `link relativo não resolve: ${m[1]}`, i + 1);
      }
      if (PLACEHOLDER.test(l) || FORM_PLACEHOLDER.test(l)) add(f, "pendência-aberta", `marcador não resolvido: "${l.trim().slice(0, 60)}"`, i + 1);
    });
    // ADR: status válido e seções obrigatórias
    if (isAdr) {
      const st = /^\s*(?:\*\*)?status(?:\*\*)?\s*[:：]\s*(?:\*\*)?\s*(.+)$/im.exec(text)?.[1]?.toLowerCase().replace(/[*_`]/g, "").trim();
      if (!st) add(f, "adr-status", "ADR sem linha `Status:`");
      else if (!ADR_STATUS.some((v) => st.startsWith(v))) add(f, "adr-status", `Status inválido para ADR: "${st}" (use Proposta, Aceita, Rejeitada, Substituída ou Descontinuada)`);
      for (const [name, re] of ADR_SECTIONS) if (!re.test(text)) add(f, "adr-seção", `ADR sem a seção "${name}"`);
    }
    // seção de fatos comprovados: cada item cita uma fonte
    let inFacts = false;
    lines.forEach((l, i) => {
      if (/^#{1,4}\s/.test(l)) inFacts = /fatos?\s+comprovados?|evid[eê]ncias?\s+do\s+c[oó]digo/i.test(l);
      else if (inFacts && /^\s*[-*]\s+\S/.test(l) && !/`[^`]+`|\]\([^)]+\)/.test(l)) add(f, "fato-sem-fonte", "item de fato comprovado sem fonte (arquivo, teste ou configuração entre crases ou em link)", i + 1);
    });
  }
  return { ok: problems.length === 0, files: files.map((x) => relative(root, x)), problems };
}
