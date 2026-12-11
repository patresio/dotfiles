// Política de projeto: vem do overlay PRIVADO (~/.config/jev/projects.json ou ao lado da config isolada), nunca do repositório público.
// Sem bloco `publish`, o projeto não tem nenhuma autorização de publicação; o merge automático só existe se o overlay o declarar.
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

export type PublishPolicy = {
  /** identidade esperada do remoto de push (owner/nome) */
  repo: string;
  remote?: string;
  /** remoto que hospeda a branch base (ex.: upstream num fork); padrão: remote */
  baseRemote?: string;
  /** onde o PR é aberto (padrão: repo); ex.: fork -> upstream */
  prRepo?: string;
  /** branch alvo do PR */
  base: string;
  protectedBranches?: string[];
  branchPrefixes?: string[];
  /** nomes de checks que precisam existir e passar (além de todos os existentes passarem) */
  requiredChecks?: string[];
  merge?: { auto?: boolean; targets?: string[]; method?: "squash" | "merge" | "rebase"; deleteBranch?: boolean };
  /** alvos que só integram após `jev-run approve` (staging, main, produção) */
  approvalTargets?: string[];
  ci?: { waitSec?: number; pollSec?: number; maxFixRuns?: number };
};
export type Project = { id: string; name?: string; profile?: string; paths: string[]; publish?: PublishPolicy; secondBrain?: { dir?: string; handoff?: string; auto?: boolean };
  /** logins que podem aprovar documentos (docs-approve). Só no overlay privado; sem lista, ninguém aprova pelo CLI. `approvalKey` (segredo, só no overlay): quando existe, a aprovação precisa de assinatura HMAC e aprovação forjada no conteúdo do repositório vale como DRAFT. */
  docflow?: { owners?: string[]; approvalKey?: string } };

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
export const ciPolicy = (p: PublishPolicy) => ({ waitSec: p.ci?.waitSec ?? 600, pollSec: p.ci?.pollSec ?? 15, maxFixRuns: p.ci?.maxFixRuns ?? 2 });
