// Agentes do ciclo: o Pi headless implementa (isolado em bubblewrap, só com leitura e edição dentro do repositório) e o
// team-delegate revisa. Aqui não há julgamento: isso é do Jev.
import { spawn } from "node:child_process";
import { chmodSync, closeSync, cpSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const WORKSPACE_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PI_BIN = process.env.JEV_RUN_PI_BIN ?? "pi";
const TIMEOUT_MS = 600_000;
const MAX_TURNS = 25;

export type Proc = { code: number | null; stdout: string; stderr: string; timedOut: boolean };

// Grupo próprio de processos: prazo e cancelamento matam também os filhos.
export function spawnGroup(cmd: string, args: string[], o: { cwd?: string; env?: NodeJS.ProcessEnv; passFds?: number[]; timeoutMs: number; input?: string; signal?: AbortSignal; onStdout?: (chunk: string) => boolean }): Promise<Proc> {
  return new Promise((done) => {
    if (o.signal?.aborted) return done({ code: null, stdout: "", stderr: "cancelado", timedOut: false });
    const stdio: Array<"pipe" | "ignore" | number> = [o.input !== undefined ? "pipe" : "ignore", "pipe", "pipe", ...(o.passFds ?? [])];
    const child = spawn(cmd, args, { cwd: o.cwd, env: o.env ?? process.env, detached: true, stdio });
    let out = "", err = "", timedOut = false;
    const cap = (s: string, d: Buffer) => (s.length < 4_000_000 ? s + d.toString("utf8") : s);
    const kill = () => { try { process.kill(-child.pid!, "SIGKILL"); } catch { /* já terminou */ } };
    child.stdout!.on("data", (d) => { out = cap(out, d); if (o.onStdout?.(d.toString("utf8"))) kill(); });
    child.stderr!.on("data", (d) => (err = cap(err, d)));
    if (o.input !== undefined) child.stdin!.end(o.input);
    const timer = setTimeout(() => { timedOut = true; kill(); }, o.timeoutMs);
    o.signal?.addEventListener("abort", kill, { once: true });
    const finish = (code: number | null, extra = "") => { clearTimeout(timer); o.signal?.removeEventListener("abort", kill); done({ code, stdout: out, stderr: err + extra, timedOut }); };
    child.on("error", (e) => finish(127, e.message));
    child.on("close", (code) => finish(code));
  });
}

function addDestinationDirs(args: string[], path: string, created: Set<string>) {
  const parents: string[] = [resolve(path)];
  for (let current = dirname(parents[0]); current !== "/"; current = dirname(current)) parents.push(current);
  for (const dir of parents.reverse()) if (!created.has(dir)) { args.push("--dir", dir); created.add(dir); }
}

function executablePath(command: string): string {
  if (command.includes(sep)) return realpathSync(command);
  for (const dir of (process.env.PATH ?? "").split(":")) {
    const candidate = join(dir, command);
    if (existsSync(candidate)) return realpathSync(candidate);
  }
  throw new Error(`Executável não encontrado para o sandbox Pi: ${command}`);
}

function packageRoot(file: string): string {
  for (let current = dirname(file); current !== "/"; current = dirname(current)) {
    const manifest = join(current, "package.json");
    if (existsSync(manifest) && JSON.parse(readFileSync(manifest, "utf8")).name === "@earendil-works/pi-coding-agent") return current;
  }
  throw new Error("Não foi possível localizar o pacote Pi para o sandbox.");
}

function confinedPiCommand(repoPath: string, sourceAgentDir: string, argsForPi: string[]) {
  if (process.platform !== "linux") throw new Error("Executor Pi headless requer bubblewrap em Linux; execução recusada sem isolamento.");
  const bwrap = process.env.JEV_RUN_BWRAP_BIN ?? "bwrap";
  const repo = realpathSync(repoPath);
  const node = realpathSync(process.execPath);
  const piCli = executablePath(PI_BIN);
  const piPackage = packageRoot(piCli);
  const nodeInstall = dirname(dirname(node));
  const sandboxHome = resolve(homedir());
  const sandboxAgent = join(sandboxHome, ".pi", "agent");
  const tmpAgent = mkdtempSync(join("/dev/shm", "jev-pi-agent-"));
  let configFd: number | undefined;
  const cleanup = () => { if (configFd !== undefined) closeSync(configFd); rmSync(tmpAgent, { recursive: true, force: true }); };
  try {
    const routerSource = join(sourceAgentDir, "npm", "node_modules", "pi-9router-ext");
    const routerConfig = join(sourceAgentDir, "9router-config.json");
    if (!existsSync(routerSource) || !existsSync(routerConfig)) throw new Error("Configuração do 9Router indisponível para o executor isolado.");
    const privateConfig = JSON.parse(readFileSync(routerConfig, "utf8"));
    if (typeof privateConfig.baseUrl !== "string") throw new Error("Configuração do 9Router inválida para o executor isolado.");
    mkdirSync(join(tmpAgent, "npm", "node_modules"), { recursive: true });
    cpSync(routerSource, join(tmpAgent, "npm", "node_modules", "pi-9router-ext"), { recursive: true, dereference: true });
    const privateConfigPath = join(tmpAgent, ".9router-config.json");
    writeFileSync(privateConfigPath, JSON.stringify({
      baseUrl: privateConfig.baseUrl,
      ...(typeof privateConfig.apiKey === "string" ? { apiKey: privateConfig.apiKey } : {}),
      enableReasoning: privateConfig.enableReasoning === true,
    }), { mode: 0o600 });
    chmodSync(privateConfigPath, 0o600);
    configFd = openSync(privateConfigPath, "r");
    unlinkSync(privateConfigPath);
    const modelsStore = join(sourceAgentDir, "models-store.json");
    if (existsSync(modelsStore)) cpSync(modelsStore, join(tmpAgent, "models-store.json"));
    writeFileSync(join(tmpAgent, "settings.json"), JSON.stringify({
      defaultProvider: "9router", defaultModel: "DEV", defaultThinkingLevel: "low",
      enabledModels: ["9router/FAST", "9router/DEV", "9router/REASON", "9router/REVIEW", "9router/pi-memory"],
      packages: [join(sandboxAgent, "npm", "node_modules", "pi-9router-ext")], extensions: [], defaultTools: [],
    }));

    const args = ["--die-with-parent", "--new-session", "--unshare-pid", "--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc"];
    const hidden = ["/tmp", "/var", "/home", "/data", "/backup", "/mnt", "/media", "/opt", "/srv", "/run"].filter(existsSync);
    for (const path of hidden) args.push("--tmpfs", path);
    const created = new Set(hidden);
    for (const path of [sandboxHome, nodeInstall, piPackage, WORKSPACE_ROOT, repo, sandboxAgent]) addDestinationDirs(args, path, created);
    // Sela as raízes ocultas antes dos dois únicos pontos graváveis (repositório e estado privado do agente).
    for (const path of hidden) args.push("--remount-ro", path);
    args.push("--ro-bind", nodeInstall, nodeInstall, "--ro-bind", piPackage, piPackage, "--bind", tmpAgent, sandboxAgent);
    if (resolve(WORKSPACE_ROOT) !== repo) args.push("--ro-bind", WORKSPACE_ROOT, WORKSPACE_ROOT);
    args.push("--perms", "0400", "--file", "3", join(sandboxAgent, "9router-config.json"), "--bind", repo, repo);
    args.push("--chdir", repo, "--", node, piCli, ...argsForPi);
    const env = { PATH: `${dirname(node)}:/usr/bin:/bin`, HOME: sandboxHome, TMPDIR: "/tmp", LANG: process.env.LANG ?? "C.UTF-8", PI_CODING_AGENT_DIR: sandboxAgent, JEV_ORCHESTRATED: "1" };
    return { bwrap, args, env, configFd, cleanup };
  } catch (error) {
    cleanup();
    throw error;
  }
}

export type Work = { ok: boolean; report: string };

export async function implement(repo: string, prompt: string, signal?: AbortSignal): Promise<Work> {
  const agentDir = process.env.JEV_RUN_PI_AGENT_DIR ?? join(homedir(), ".pi", "agent");
  const sandbox = confinedPiCommand(repo, agentDir, ["--print", "--mode", "json", "--no-session", "--agent-dir", join(homedir(), ".pi", "agent"), "--thinking", "low", "--tools", "read,write,edit,grep,find,ls", "--no-mcp", "--extension", join(WORKSPACE_ROOT, "pi", "extensions", "orchestrator-guard.ts")]);
  const events: any[] = [];
  let buffer = "", turns = 0;
  let p: Proc;
  try {
    p = await spawnGroup(sandbox.bwrap, sandbox.args, {
      cwd: repo, env: sandbox.env, passFds: [sandbox.configFd!], timeoutMs: TIMEOUT_MS, input: prompt, signal,
      onStdout(chunk) {
        const lines = (buffer + chunk).split("\n"); buffer = lines.pop() ?? "";
        for (const line of lines) {
          try { const event = JSON.parse(line); events.push(event); if (event.type === "turn_end") turns++; if (event.type === "turn_start" && turns >= MAX_TURNS) return true; }
          catch { /* linha que não é evento */ }
        }
        return false;
      },
    });
  } finally { sandbox.cleanup(); }
  const last = events.filter((e) => e.type === "message_end" && e.message?.role === "assistant").at(-1)?.message;
  const text = Array.isArray(last?.content) ? last.content.filter((c: any) => c.type === "text").map((c: any) => c.text).join("\n") : String(last?.content ?? "");
  const ok = !p.timedOut && p.code === 0 && !!last && last.stopReason !== "error";
  return { ok, report: text || (p.timedOut ? "executor excedeu o prazo" : p.stderr.slice(-500) || `executor saiu ${p.code}`) };
}

export async function review(repo: string, agent: "codex" | "grok", signal?: AbortSignal): Promise<string> {
  const task = "Revise o diff por bugs reais, regressões e riscos de segurança/autorização. No máximo 10 linhas. Termine com uma linha exata REVIEW_RESULT: PASS se não houver achados bloqueantes, ou REVIEW_RESULT: FAIL se houver.";
  const p = await spawnGroup(join(WORKSPACE_ROOT, "bin", "team-delegate"), [agent, "review", "--uncommitted", "--cwd", repo, "--task", task], { cwd: repo, timeoutMs: 540_000, signal });
  return p.code === 0 ? p.stdout.slice(-8_000) : "";
}
