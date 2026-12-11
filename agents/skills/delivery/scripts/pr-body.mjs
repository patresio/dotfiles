#!/usr/bin/env node
// Rascunho de descrição de PR a partir dos commits e do diff. Não faz push nem abre PR.
// Uso: pr-body.mjs --repo DIR --base REF [--verified "comando: resultado"] [--verdict "accept|pending ..."]
import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";

const { values: a, } = parseArgs({ options: { repo: { type: "string", default: process.cwd() }, base: { type: "string", default: "origin/main" }, verified: { type: "string", multiple: true, default: [] }, verdict: { type: "string", default: "não informado" } } });
const git = (...args) => execFileSync("git", ["-C", a.repo, ...args], { encoding: "utf8", maxBuffer: 64 << 20 }).trim();
const commits = git("log", "--reverse", "--format=%s", `${a.base}..HEAD`).split("\n").filter(Boolean);
const stat = git("diff", "--shortstat", `${a.base}...HEAD`);
const areas = {};
for (const f of git("diff", "--name-only", `${a.base}...HEAD`).split("\n").filter(Boolean)) { const k = f.split("/").slice(0, 2).join("/"); areas[k] = (areas[k] ?? 0) + 1; }
console.log([
  "## O que mudou", ...commits.map((c) => `- ${c}`), "",
  `Alcance: ${stat || "sem diferença"}`, ...Object.entries(areas).sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, n]) => `- \`${k}\`: ${n} arquivo(s)`), "",
  "## Por quê", "<preencha: problema e decisão>", "",
  "## Como foi verificado", ...(a.verified.length ? a.verified.map((v) => `- ${v}`) : ["- <comandos e resultados reais>"]), "",
  `## Gate\n${a.verdict}`, "",
  "## Riscos e impacto", "<distros, migração, configuração, rollback>",
].join("\n"));
