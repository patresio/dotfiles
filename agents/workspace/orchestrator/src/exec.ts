// Execução de processos das ferramentas de documentos: sem shell e com prazo.
import { execFile, execFileSync } from "node:child_process";

export function gitTop(dir: string): string {
  try {
    return execFileSync("git", ["-C", dir, "rev-parse", "--show-toplevel"], { encoding: "utf8", timeout: 3000, stdio: ["ignore", "pipe", "ignore"] }).trim() || dir;
  } catch {
    return dir;
  }
}

export const run = (cmd: string, args: string[], o: { cwd?: string; timeoutMs: number }) =>
  new Promise<{ code: number | null; stdout: string; stderr: string }>((done) => {
    execFile(cmd, args, { cwd: o.cwd, timeout: o.timeoutMs, maxBuffer: 8_000_000 }, (error, stdout, stderr) =>
      done({ code: error ? (typeof error.code === "number" ? error.code : null) : 0, stdout, stderr }));
  });
