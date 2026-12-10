import { createRequire } from "node:module";
// Peças comuns ao jev-consult e à camada de decisão (decision-layer.ts):
// catálogo de skills do Claude Code, registro do classificador JEV e prazo.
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

// Catálogo = skills que o Claude Code realmente carrega (~/.claude/skills).
export function discoverSkills(dirs: string[], max: number): Skill[] {
  const skills: Skill[] = [];
  const names = new Set<string>();
  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    for (const entry of readdirSync(dir).sort()) {
      const file = join(dir, entry, "SKILL.md");
      try {
        if (!statSync(realpathSync(file)).isFile()) continue;
        const skill = readSkill(file);
        if (skill?.modelInvocable && skill.name !== "jev" && !names.has(skill.name)) {
          names.add(skill.name);
          skills.push({ name: skill.name, description: skill.description });
        }
      } catch {
        // skill quebrada ou link pendente: fica fora do catálogo
      }
    }
  }
  return skills.slice(0, max);
}

// Mesmos arquivos do Pi: ~/.pi/agent/{auth.json,models.json,models-store.json}.
// JEV_CONSULT_MOCK_RESULT existe só para testes locais (resposta lida de arquivo).
export async function loadModelRegistry(): Promise<any> {
  const mock = process.env.JEV_CONSULT_MOCK_RESULT;
  if (mock) {
    const result = JSON.parse(readFileSync(mock, "utf8"));
    return {
      findOfType: () => ({ id: "jev-latest", provider: "typesafe" }),
      classify: async (model: any, context: unknown) => {
        if (process.env.JEV_CONSULT_MOCK_CAPTURE) {
          writeFileSync(process.env.JEV_CONSULT_MOCK_CAPTURE, JSON.stringify(context));
        }
        return { ...result, model: model.id };
      },
    };
  }
  const pkg =
    process.env.JEV_PI_PKG ??
    join(homedir(), ".local/lib/node_modules/@earendil-works/pi-coding-agent");
  const pi = await import(pathToFileURL(join(pkg, "dist/index.js")).href);
  const runtime = await pi.ModelRuntime.create({ refreshOnCreate: false });
  return new pi.ModelRegistry(runtime);
}

// Resolve com null no prazo, mesmo que o provedor ignore o AbortSignal.
export async function withDeadline<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
