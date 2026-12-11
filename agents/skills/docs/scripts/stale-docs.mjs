#!/usr/bin/env node
// Documentos que citam o que mudou no diff e não foram atualizados junto. Somente leitura.
// Uso: stale-docs.mjs --repo DIR [--base REF]
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { parseArgs } from "node:util";

const { values: a } = parseArgs({ options: { repo: { type: "string", default: process.cwd() }, base: { type: "string", default: "HEAD" } } });
const git = (...args) => execFileSync("git", ["-C", a.repo, ...args], { encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "ignore"] });
const changed = git("diff", "--name-only", a.base).split("\n").filter(Boolean);
const untracked = git("ls-files", "--others", "--exclude-standard").split("\n").filter(Boolean);
const touched = new Set([...changed, ...untracked]);
const isDoc = (f) => /\.mdx?$/.test(f) && !/node_modules|(^|\/)history\//.test(f);
const tokens = new Set();
for (const f of touched.size ? [...touched] : []) {
  if (isDoc(f) || !existsSync(join(a.repo, f))) continue;
  tokens.add(f); tokens.add(basename(f));
  const diff = git("diff", "-U0", a.base, "--", f) + (untracked.includes(f) ? readFileSync(join(a.repo, f), "utf8") : "");
  for (const m of diff.matchAll(/^[+]?.*?\b(?:export\s+(?:async\s+)?(?:function|const|class)|def|function)\s+([A-Za-z_][\w]{3,})/gm)) tokens.add(m[1]);
  for (const m of diff.matchAll(/\b([A-Z][A-Z0-9_]{5,})\b/g)) tokens.add(m[1]); // variáveis de ambiente/constantes
}
const docs = git("ls-files", "*.md", "*.mdx").split("\n").filter((f) => f && isDoc(f) && !touched.has(f));
const stale = [];
for (const d of docs) {
  let text; try { text = readFileSync(join(a.repo, d), "utf8"); } catch { continue; }
  const hits = [...tokens].filter((t) => t.length >= 5 && text.includes(t));
  if (hits.length) stale.push({ doc: d, mentions: hits.slice(0, 6), count: hits.length });
}
stale.sort((x, y) => y.count - x.count);
console.log(JSON.stringify({ changedFiles: touched.size, tokens: tokens.size, staleCandidates: stale.slice(0, 25), note: "candidatos: confira se o texto ainda descreve o comportamento atual; atualize ou declare que está vigente" }, null, 1));
