import { realpathSync } from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

function resolveVisiblePath(cwd: string, value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0) return null;
  const target = resolve(cwd, value);
  let current = target;
  const suffix: string[] = [];
  while (true) {
    try {
      return resolve(realpathSync(current), ...suffix.reverse());
    } catch {
      const parent = dirname(current);
      if (parent === current) return null;
      suffix.push(current.slice(parent.length + (parent.endsWith(sep) ? 0 : 1)));
      current = parent;
    }
  }
}

export default function (pi: ExtensionAPI) {
  if (process.env.JEV_ORCHESTRATED !== "1") return;
  const root = resolveVisiblePath(process.cwd(), ".");
  const allowed = new Set(["read", "write", "edit", "grep", "find", "ls"]);

  pi.on("tool_call", async (event) => {
    if (!root || !allowed.has(event.toolName)) {
      return { block: true, reason: "Executor headless: ferramenta indisponível por política de isolamento." };
    }

    const input = event.input as Record<string, unknown>;
    const path = resolveVisiblePath(root, input.path ?? ".");
    const fromRoot = path ? relative(root, path) : "..";
    if (!path || fromRoot === ".." || fromRoot.startsWith(`..${sep}`)) {
      return { block: true, reason: "Executor headless: acesso limitado ao repositório da tarefa." };
    }
    return undefined;
  });
}
