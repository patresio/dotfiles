#!/usr/bin/env node
// Superfície pública (exports/funções de topo) antes e depois: um refactor que mantém o comportamento não remove nada sem aviso.
// Uso: api-surface.mjs --repo DIR [--base REF]
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

const { values: a } = parseArgs({ options: { repo: { type: "string", default: process.cwd() }, base: { type: "string", default: "HEAD" } } });
const git = (...args) => execFileSync("git", ["-C", a.repo, ...args], { encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "ignore"] });
const RULES = [
  [/\.(m?[jt]sx?)$/, /^export\s+(?:default\s+)?(?:async\s+)?(?:function\*?|const|let|class|type|interface|enum)?\s*([A-Za-z_$][\w$]*)/gm],
  [/\.py$/, /^(?:async\s+)?(?:def|class)\s+([A-Za-z][\w]*)/gm],
  [/\.(sh|bash|zsh)$/, /^(?:function\s+)?([a-z][\w-]*)\s*\(\)\s*\{/gm],
];
const surface = (file, text) => { const rule = RULES.find(([re]) => re.test(file)); return rule ? [...text.matchAll(rule[1])].map((m) => m[1]) : null; };
const files = git("diff", "--name-only", a.base).split("\n").filter(Boolean);
const report = [];
for (const f of files) {
  let before = ""; try { before = git("show", `${a.base}:${f}`); } catch {}
  let after = ""; try { after = readFileSync(join(a.repo, f), "utf8"); } catch {}
  const b = surface(f, before); if (!b) continue;
  const aft = new Set(surface(f, after) ?? []);
  const removed = b.filter((x) => !aft.has(x));
  const added = [...aft].filter((x) => !b.includes(x));
  if (removed.length || added.length) report.push({ file: f, removed, added });
}
console.log(JSON.stringify({ base: a.base, changed: report, removedAny: report.some((r) => r.removed.length), note: "símbolo removido/renomeado: confirme que não há chamadores (grep/CRG) ou que o refactor declara a mudança" }, null, 1));
