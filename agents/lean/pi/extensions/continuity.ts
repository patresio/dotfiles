import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, openSync, closeSync, fsyncSync, renameSync, unlinkSync, writeFileSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

export type ContinuityState = "RUNNING" | "CHECKPOINTING" | "COMPACTING" | "RESUMING" | "RECOVERING" | "WAITING_INPUT" | "BLOCKED" | "ACCEPTED" | "STOPPED";

export type ContinuityCheckpoint = {
  version: 1;
  taskId: string;
  repository: string;
  worktree: string;
  branch: string;
  headBase: string;
  goal: string;
  acceptance: string[];
  executionState: ContinuityState;
  acceptedDiffHash?: string;
  acceptedStateVersion?: string;
  progress: { editSeq: number; evidenceSeq: number; evidenceCount: number };
  lastCompactionProgress: { editSeq: number; evidenceSeq: number; evidenceCount: number };
  relevantFiles: string[];
  readFiles: string[];
  lastReadPath?: string;
  lastAction: string;
  nextAction: string;
  blockers: string[];
  evidence: Array<{ command: string; ok: boolean; seq: number; diffHash?: string }>;
  restrictions: string[];
  previousSessionId: string;
  autoContinueCount: number;
  noProgressCount: number;
  compactionsWithoutProgress: number;
  lastProgressKey: string;
  stoppedByUser: boolean;
};

export function checkpointPath(stateDir: string, taskId: string, worktree: string) {
  const key = createHash("sha256").update(`${taskId}\0${resolve(worktree)}`).digest("hex");
  return join(stateDir, "continuity", `${key}.json`);
}

export function readCheckpoint(stateDir: string, taskId: string, worktree: string): ContinuityCheckpoint | undefined {
  try {
    const value = JSON.parse(readFileSync(checkpointPath(stateDir, taskId, worktree), "utf8"));
    if (value?.version !== 1 || value.taskId !== taskId || resolve(value.worktree) !== resolve(worktree) || !Array.isArray(value.acceptance)
      || !Number.isSafeInteger(value.progress?.editSeq) || !Number.isSafeInteger(value.progress?.evidenceSeq)
      || !Number.isSafeInteger(value.progress?.evidenceCount)) return undefined;
    value.lastCompactionProgress ??= { ...value.progress };
    value.readFiles ??= [];
    value.compactionsWithoutProgress ??= 0;
    return value as ContinuityCheckpoint;
  } catch { return undefined; }
}

export function writeCheckpoint(stateDir: string, checkpoint: ContinuityCheckpoint) {
  const path = checkpointPath(stateDir, checkpoint.taskId, checkpoint.worktree);
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const temp = `${path}.${process.pid}.${createHash("sha256").update(String(Date.now())).digest("hex").slice(0, 10)}.tmp`;
  try {
    writeFileSync(temp, `${JSON.stringify(checkpoint, null, 2)}\n`, { mode: 0o600, flag: "wx" });
    chmodSync(temp, 0o600);
    const tempFd = openSync(temp, "r");
    try { fsyncSync(tempFd); } finally { closeSync(tempFd); }
    renameSync(temp, path);
    const dirFd = openSync(dirname(path), "r");
    try { fsyncSync(dirFd); }
    finally { closeSync(dirFd); }
  } catch (error) {
    try { unlinkSync(temp); } catch { /* no temporary file was created */ }
    throw error;
  }
  return path;
}

export function nextProgress(previous: ContinuityCheckpoint | undefined, editSeq: number, evidenceSeq: number, evidenceCount: number) {
  const key = `${editSeq}:${evidenceSeq}:${evidenceCount}`;
  const advanced = !previous || previous.lastProgressKey !== key;
  return {
    key,
    advanced,
    autoContinueCount: (previous?.autoContinueCount ?? 0) + 1,
    noProgressCount: advanced ? 0 : (previous?.noProgressCount ?? 0) + 1,
  };
}

export function explicitStop(text: string) {
  return /^\s*(?:stop|pare|parar|pause|pausa|cancel|cancele|interrompa)\s*[.!]?\s*$/i.test(text);
}

export function officialJevAcceptance(command: string, result: any, isError: boolean, taskId: string, taskEnvironment: string | undefined, diffHash: string) {
  if (isError || result?.isError || !diffHash) return false;
  const match = command.match(/^\s*(?:(?:[A-Za-z_][A-Za-z0-9_]*=(?:"[^"]*"|'[^']*'|[^\s;&|]+))\s+)*(?:[^\s;&|]*\/)?jev-decide\s+deliver(?:\s+[^;&|]*)?\s*$/);
  if (!match) return false;
  const explicitTask = command.match(/(?:^|\s)PI_WORKSPACE_TASK_ID=(?:"([^"]+)"|'([^']+)'|([^\s;&|]+))/)?.slice(1).find(Boolean);
  const explicitSession = command.match(/(?:^|\s)--session(?:=|\s+)(?:"([^"]+)"|'([^']+)'|([^\s;&|]+))/)?.slice(1).find(Boolean);
  if (explicitTask && explicitTask !== taskId) return false;
  if (explicitSession && explicitSession !== taskId) return false;
  if (!explicitTask && !explicitSession && taskEnvironment !== taskId) return false;

  const texts = typeof result === "string" ? [result]
    : Array.isArray(result?.content) ? result.content.filter((part: any) => part?.type === "text").map((part: any) => String(part.text ?? ""))
      : typeof result?.stdout === "string" ? [result.stdout] : [];
  for (const text of texts) {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start < 0 || end <= start) continue;
    try {
      const report = JSON.parse(text.slice(start, end + 1));
      if (report.verdict === "accept" && report.exitCode === 0 && report.changes?.diffHash === diffHash) return true;
    } catch { /* tool output was not a JEV delivery report */ }
  }
  return false;
}
