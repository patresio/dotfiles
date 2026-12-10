#!/usr/bin/env node
// Briefing de revisão: risco por área, testes tocados e se a revisão independente (team-delegate) é exigida.
// Uso: review-pack.mjs --repo DIR [--base REF]
import { parseArgs } from "node:util";
import { collectChanges } from "../../../workspace/jev/delivery.ts";

const { values: a } = parseArgs({ options: { repo: { type: "string", default: process.cwd() }, base: { type: "string" } } });
const c = collectChanges(a.repo, { base: a.base, maxFiles: 0 });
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
  diffHash: c.diffHash, base: c.base, files: c.files.length, added: c.added, removed: c.removed,
  areas: Object.fromEntries(Object.entries(areas).map(([k, v]) => [k, v.slice(0, 8)])),
  sourceWithoutTests: src.length > 0 && tests.length === 0,
  biggest: [...c.files].sort((x, y) => y.added + y.removed - (x.added + x.removed)).slice(0, 5).map((f) => `${f.file} (+${f.added}/-${f.removed})`),
  independentReviewRequired: sensitive,
  next: sensitive ? "team-delegate <codex|grok> review --uncommitted (ou --base SHA com tudo commitado); só o recibo vale" : "revisão consultiva (agente reviewer) basta; o gate decide",
}, null, 1));
