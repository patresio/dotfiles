#!/usr/bin/env node
// Briefing de revisão: risco por área, testes tocados e se a revisão independente (team-delegate) é exigida.
// Uso: review-pack.mjs --repo DIR [--base REF]
import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";

const { values: a } = parseArgs({ options: { repo: { type: "string", default: process.cwd() }, base: { type: "string" } } });
const git = (...args) => execFileSync("git", ["-C", a.repo, ...args], { encoding: "utf8", maxBuffer: 8_000_000 }).split("\n").filter(Boolean);
const base = a.base ? git("merge-base", a.base, "HEAD")[0] : "HEAD";
const TEST = /(^|\/)(tests?|__tests__)\/|\.(test|spec)\.m?[jt]sx?$|(^|\/)test[_-][^/]+\.(py|sh)$|_test\.(py|go)$/;
const files = git("diff", "--numstat", base).map((line) => {
  const [added, removed, ...file] = line.split("\t");
  return { file: file.join("\t"), added: Number(added) || 0, removed: Number(removed) || 0 };
}).concat(git("ls-files", "--others", "--exclude-standard").map((file) => ({ file, added: 0, removed: 0 })))
  .map((f) => ({ ...f, test: TEST.test(f.file) }));
const c = { base, files, added: files.reduce((n, f) => n + f.added, 0), removed: files.reduce((n, f) => n + f.removed, 0) };
const AREAS = [
  ["segurança/autorização/tenant", /(auth|permiss|tenant|secur|seguran|credential|token|crypt|csrf|rls)/i],
  ["schema/migração", /(migrat|schema|\.sql$|prisma|alembic)/i],
  ["CI/infra", /(^|\/)(\.github|\.gitlab|Dockerfile|docker-compose|terraform|k8s|deploy)/i],
  ["configuração/instalação", /(install|activation|manifests\/|\.toml$|\.conf$|settings\.json)/i],
  ["documentação", /\.(md|mdx)$/i],
];
const areas = {};
for (const f of c.files) for (const [name, re] of AREAS) if (re.test(f.file)) (areas[name] ??= []).push(f.file);
const src = c.files.filter((f) => !f.test && /\.(m?[jt]sx?|py|go|rs|sh|zsh|rb|php|java)$/.test(f.file));
const tests = c.files.filter((f) => f.test);
const sensitive = Boolean(areas["segurança/autorização/tenant"] || areas["schema/migração"]);
console.log(JSON.stringify({
  base: c.base, files: c.files.length, added: c.added, removed: c.removed,
  areas: Object.fromEntries(Object.entries(areas).map(([k, v]) => [k, v.slice(0, 8)])),
  sourceWithoutTests: src.length > 0 && tests.length === 0,
  biggest: [...c.files].sort((x, y) => y.added + y.removed - (x.added + x.removed)).slice(0, 5).map((f) => `${f.file} (+${f.added}/-${f.removed})`),
  independentReviewRequired: sensitive,
  next: sensitive ? "team-delegate <codex|grok|claude> review --uncommitted (ou --base SHA); passe o resultado ao jev-decide --review" : "revisão consultiva (agente reviewer) basta",
}, null, 1));
