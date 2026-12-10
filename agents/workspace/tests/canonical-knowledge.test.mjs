import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readSkill } from "../jev/shared.ts";
import { indexRepo, canonicalPaths, authorityWeight, retrieveFull } from "../jev/context-retrieval.ts";

test("frontmatter multilinha e invocação explícita seguem o parser YAML existente", () => {
  const path = join(mkdtempSync(join(tmpdir(), "ws002-skill-")), "SKILL.md");
  writeFileSync(path, "---\nname: fixture\ndescription: >\n  Use when reading\n  canonical knowledge.\ndisable-model-invocation: true\n---\n");
  const skill = readSkill(path);
  assert.match(skill.description, /Use when reading canonical knowledge/);
  assert.equal(skill.modelInvocable, false);
});

test("conhecimento global usa o mesmo índice, autoridade e leitura integral; auditoria histórica fica fora", () => {
  const repo = mkdtempSync(join(tmpdir(), "ws002-knowledge-"));
  mkdirSync(join(repo, "docs")); mkdirSync(join(repo, "agents/workspace/docs"), { recursive: true });
  writeFileSync(join(repo, "docs/README.md"), "# Docs\n\n## Fontes vigentes\n\n[Guia](../agents/workspace/docs/guia-operacional.md)\n");
  writeFileSync(join(repo, "agents/workspace/docs/guia-operacional.md"), "# Guia\n\nSessões e evidências são independentes por worktree.\n");
  writeFileSync(join(repo, "agents/workspace/docs/ws-001.md"), "# Auditoria antiga\n\nEstado histórico.\n");
  const chunks = indexRepo(repo);
  const guide = chunks.find((c) => c.path.endsWith("guia-operacional.md"));
  assert.ok(guide);
  assert.equal(authorityWeight(guide, canonicalPaths(repo)), 1);
  assert.ok(!chunks.some((c) => c.path.endsWith("ws-001.md")));
  assert.match(retrieveFull(repo, { path: guide.path })[0].text, /independentes por worktree/);
});
