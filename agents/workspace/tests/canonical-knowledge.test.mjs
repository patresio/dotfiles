import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readSkill } from "../jev/shared.ts";

test("frontmatter multilinha e invocação explícita seguem o parser YAML existente", () => {
  const path = join(mkdtempSync(join(tmpdir(), "ws002-skill-")), "SKILL.md");
  writeFileSync(path, "---\nname: fixture\ndescription: >\n  Use when reading\n  canonical knowledge.\ndisable-model-invocation: true\n---\n");
  const skill = readSkill(path);
  assert.match(skill.description, /Use when reading canonical knowledge/);
  assert.equal(skill.modelInvocable, false);
});
