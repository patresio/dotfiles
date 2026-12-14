// Política de projeto: vem do overlay PRIVADO (~/.config/jev/projects.json ou ao lado da config isolada), nunca do repositório público.
// Usado só para saber quais são as branches oficiais do projeto (docs-integrate).
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

export type PublishPolicy = { base: string; protectedBranches?: string[] };
export type Project = { id: string; paths: string[]; publish?: PublishPolicy };

export function projectsFile(): string {
  if (process.env.JEV_PROJECTS_FILE) return process.env.JEV_PROJECTS_FILE;
  if (process.env.JEV_DECISIONS_CONFIG) return join(dirname(process.env.JEV_DECISIONS_CONFIG), "projects.local.json");
  const current = join(homedir(), ".config/jev/projects.json");
  // Compatibilidade temporária: overlay privado criado antes da renomeação (~/.config/lean). Remover após a migração do host.
  const legacy = join(homedir(), ".config/lean/projects.json");
  return !existsSync(current) && existsSync(legacy) ? legacy : current;
}

export function loadProject(repo: string): Project | null {
  let all: Record<string, any> = {};
  try {
    all = JSON.parse(readFileSync(projectsFile(), "utf8")).projects ?? {};
  } catch {
    return null;
  }
  for (const [id, p] of Object.entries<any>(all)) {
    if ((p.paths ?? []).some((x: string) => repo === x || repo.startsWith(x + "/"))) return { id, ...p, paths: p.paths ?? [] };
  }
  return null;
}

export const DEFAULT_PROTECTED = ["main", "master", "develop", "staging", "production", "release"];
export const protectedBranches = (p: PublishPolicy) => [...new Set([...DEFAULT_PROTECTED, p.base, ...(p.protectedBranches ?? [])])];
