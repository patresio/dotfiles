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
