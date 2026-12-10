#!/usr/bin/env node
// Pacote de evidência por critério, paginado: para diffs grandes o juiz lê página a página, em vez de depender
// dos poucos arquivos que cabem no contexto automático do gate. Somente leitura; conteúdo sensível nunca sai.
// Uso: judge-pack.mjs --repo DIR [--base REF] --criterion "texto" [--page 1] [--size 5] [--manifest]
import { parseArgs } from "node:util";
import { collectChanges, retrieveCriterionEvidence } from "../../../workspace/jev/delivery.ts";

const { values: a } = parseArgs({ options: {
  repo: { type: "string", default: process.cwd() }, base: { type: "string" }, criterion: { type: "string" },
  page: { type: "string", default: "1" }, size: { type: "string", default: "5" }, manifest: { type: "boolean", default: false },
} });
const page = Math.max(1, Number(a.page) || 1);
const size = Math.min(10, Math.max(1, Number(a.size) || 5));
const changes = collectChanges(a.repo, { base: a.base, maxFiles: 0 });
const out = { diffHash: changes.diffHash, base: changes.base, files: changes.files.length, added: changes.added, removed: changes.removed };

if (a.manifest || !a.criterion) {
  const groups = {};
  for (const f of changes.files) {
    const k = f.file.split("/").slice(0, 2).join("/");
    const g = (groups[k] ??= { files: 0, added: 0, removed: 0, tests: 0 });
    g.files += 1; g.added += f.added; g.removed += f.removed; g.tests += f.test ? 1 : 0;
  }
  console.log(JSON.stringify({ ...out, groups }, null, 1));
  process.exit(0);
}

// Pede tudo que pontua e fatia a página pedida; o corte (limit) é só a janela, a ordenação é a do gate.
const all = retrieveCriterionEvidence(a.repo, changes, a.criterion, [], page * size);
const files = all.files.slice((page - 1) * size);
const readable = changes.files.filter((f) => !f.omitted?.includes("segredo") && !/\.(csv|tsv|xlsx?|sql|dump|jsonl?|log|lock|svg|png|jpe?g|webp|pdf|pem|key)$|(^|\/)\.env/i.test(f.file)).length;
console.log(JSON.stringify({
  ...out, criterion: a.criterion, page, size, matched: all.matched,
  total: readable, hasMore: page * size < readable,
  files: files.map((f) => ({ file: f.file, added: f.added, removed: f.removed, test: f.test, hunkLine: f.lines, excerpt: f.addedLines })),
  next: page * size < readable ? `--page ${page + 1}` : null,
  sensitiveOmitted: changes.files.filter((f) => f.omitted?.includes("segredo")).length,
}, null, 1));
