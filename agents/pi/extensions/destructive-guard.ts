import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

import { homedir, tmpdir } from "node:os";
import { isAbsolute, relative, resolve } from "node:path";

// Trava de comandos destrutivos que vale mesmo em modo yolo (o pi-nolo em
// "full" aprova qualquer bash). Em 2026-11-26 um agente pi-fast "limpando
// worktrees" rodou `git push origin --delete develop` e
// `sudo rm -rf /backup/workingtrees`, apagando as worktrees de todos os
// projetos. Com UI, estes comandos pedem confirmação explícita; sem UI
// (subagentes, `pi -p`), são bloqueados e o agente precisa pedir ao dono.
//
// Desligar numa sessão: PI_DESTRUCTIVE_GUARD=off.

const SAFE_ROOTS = [tmpdir(), "/tmp", "/var/tmp"];

// Divide em comandos simples, respeitando aspas, para que `ls; rm -rf /x`
// não passe escondido atrás de um comando inofensivo.
export function splitCommands(command: string): string[][] {
  const commands: string[][] = [];
  let words: string[] = [];
  let word = "";
  let quote: string | null = null;
  let hasWord = false;

  const endWord = () => {
    if (hasWord) words.push(word);
    word = "";
    hasWord = false;
  };
  const endCommand = () => {
    endWord();
    if (words.length) commands.push(words);
    words = [];
  };

  for (let i = 0; i < command.length; i++) {
    const c = command[i];
    if (quote) {
      if (c === quote) quote = null;
      else if (c === "\\" && quote === '"' && i + 1 < command.length) word += command[++i];
      else word += c;
      continue;
    }
    if (c === "'" || c === '"') {
      quote = c;
      hasWord = true;
    } else if (c === "\\" && i + 1 < command.length) {
      word += command[++i];
      hasWord = true;
    } else if (c === ";" || c === "&" || c === "|" || c === "\n" || c === "(" || c === ")" || c === "`") {
      endCommand();
    } else if (c === " " || c === "\t") {
      endWord();
    } else {
      word += c;
      hasWord = true;
    }
  }
  endCommand();
  return commands;
}

function expandHome(path: string): string {
  if (path === "~" || path.startsWith("~/")) return homedir() + path.slice(1);
  return path.replace(/^\$(HOME|\{HOME\})(?=\/|$)/, homedir());
}

function inside(path: string, root: string): boolean {
  const rel = relative(root, path);
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
}

// rm recursivo só passa sem confirmação dentro da pasta da sessão (sem ser
// ela mesma) ou de uma pasta temporária. `dir` segue os `cd` do comando só
// para resolver caminhos relativos: `cd /outra && rm -rf x` não vira seguro.
function riskyRmTarget(args: string[], dir: string, sessionCwd: string): string | null {
  let recursive = false;
  const targets: string[] = [];
  let endOfOptions = false;
  for (const arg of args) {
    if (!endOfOptions && arg === "--") {
      endOfOptions = true;
    } else if (!endOfOptions && /^--recursive$/.test(arg)) {
      recursive = true;
    } else if (!endOfOptions && /^-[a-zA-Z]+$/.test(arg)) {
      if (/[rR]/.test(arg)) recursive = true;
    } else if (endOfOptions || !arg.startsWith("-")) {
      targets.push(arg);
    }
  }
  if (!recursive) return null;
  for (const raw of targets) {
    if (/[*?]/.test(raw) && !raw.includes("/")) {
      return `rm recursivo com curinga (${raw})`;
    }
    const path = resolve(dir, expandHome(raw));
    if (SAFE_ROOTS.some((root) => inside(path, root))) continue;
    if (!inside(path, sessionCwd)) return `rm recursivo fora da pasta do projeto (${raw})`;
  }
  return null;
}

function riskyGit(args: string[]): string | null {
  // Pula opções globais (-C dir, -c k=v, --git-dir=...) até o subcomando.
  let i = 0;
  while (i < args.length && args[i].startsWith("-")) {
    i += args[i] === "-C" || args[i] === "-c" ? 2 : 1;
  }
  const sub = args[i];
  const rest = args.slice(i + 1);
  const has = (...flags: string[]) => rest.some((a) => flags.includes(a));

  if (sub === "push") {
    if (has("--delete", "-d") || rest.some((a) => /^:[^/]/.test(a) || /^\+/.test(a))) {
      return "git push que apaga branch remota";
    }
    if (has("--force", "-f", "--mirror", "--prune") || rest.some((a) => a.startsWith("--force-with-lease"))) {
      return "git push forçado";
    }
  }
  if (sub === "branch" && (has("-D") || (has("--delete", "-d") && has("--force", "-f")))) {
    return "git branch -D (apaga sem conferir se foi incorporada)";
  }
  if (sub === "reset" && has("--hard")) return "git reset --hard";
  if (sub === "clean" && rest.some((a) => /^-[a-zA-Z]*f/.test(a) || a === "--force")) {
    return "git clean -f";
  }
  if (sub === "worktree" && rest[0] === "remove" && has("--force", "-f")) {
    return "git worktree remove --force (descarta alterações não commitadas)";
  }
  return null;
}

// Devolve o motivo da confirmação, ou null se o comando pode seguir.
export function destructiveReason(command: string, cwd: string): string | null {
  let dir = cwd;
  for (const words of splitCommands(command)) {
    // Ignora atribuições de ambiente na frente do comando.
    let k = 0;
    while (k < words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[k])) k++;
    const [name, ...args] = words.slice(k);
    if (!name) continue;

    if (name === "cd" && args[0] && !args[0].startsWith("-")) {
      dir = resolve(dir, expandHome(args[0]));
      continue;
    }
    if (name === "sudo" || name === "doas" || name === "pkexec") {
      return `${name} (executa como root)`;
    }
    if (name === "rm") {
      const reason = riskyRmTarget(args, dir, cwd);
      if (reason) return reason;
    }
    if (name === "git") {
      const reason = riskyGit(args);
      if (reason) return reason;
    }
    if (name === "gh" && ["repo", "release"].includes(args[0]) && args[1] === "delete") {
      return `gh ${args[0]} delete`;
    }
    if (name === "docker" && ((args[0] === "system" && args[1] === "prune") || (args[0] === "volume" && ["rm", "prune"].includes(args[1])))) {
      return `docker ${args[0]} ${args[1]}`;
    }
  }
  return null;
}

export default function destructiveGuard(pi: ExtensionAPI) {
  pi.on("tool_call", async (event, ctx) => {
    if (process.env.PI_DESTRUCTIVE_GUARD === "off") return undefined;
    if (!/^bash/.test(event.toolName)) return undefined;
    const command = (event.input as { command?: unknown })?.command;
    if (typeof command !== "string") return undefined;

    const reason = destructiveReason(command, ctx.cwd ?? process.cwd());
    if (!reason) return undefined;

    if (!ctx.hasUI) {
      return {
        block: true,
        reason: `Blocked by destructive-guard: ${reason}. Do not retry or work around it; ask the owner to run it or approve it.`,
      };
    }
    const ok = await ctx.ui.confirm(
      `⚠ Comando destrutivo: ${reason}`,
      `${command}\n\nO modo yolo não cobre este comando. Executar mesmo assim?`,
    );
    return ok
      ? undefined
      : { block: true, reason: `Blocked by the user (destructive-guard: ${reason}). Do not retry or work around it.` };
  });
}
