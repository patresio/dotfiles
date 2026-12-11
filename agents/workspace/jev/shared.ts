import { createRequire } from "node:module";
// Peças comuns: leitura de skills (SKILL.md) e argumentos de CLI.
import { existsSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const { parse: parseYaml } = createRequire(new URL("../../pi/extensions/package.json", import.meta.url))("yaml");

export type Skill = { name: string; description: string };

export function arg(name: string, argv: string[] = process.argv): string | undefined {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

// Frontmatter mínimo: só name, description e disable-model-invocation.
export function readSkill(file: string): (Skill & { modelInvocable: boolean }) | null {
  const text = readFileSync(file, "utf8");
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!match) return null;
  const fields = parseYaml(match[1]);
  if (!fields || typeof fields !== "object") return null;
  if (typeof fields.name !== "string" || typeof fields.description !== "string" || !fields.name || !fields.description) return null;
  return {
    name: fields.name,
    description: fields.description,
    modelInvocable: fields["disable-model-invocation"] !== true && fields["disable-model-invocation"] !== "true",
  };
}
