#!/usr/bin/env node
// Local aggregates only; never reads prompt or tool content from session histories.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export function summarize(records, taskId) {
  const groups = new Map();
  for (const row of records) {
    if (!row.taskId || (taskId && row.taskId !== taskId)) continue;
    const key = `${row.worktree}\0${row.taskId}`;
    let group = groups.get(key);
    if (!group) {
      group = { taskId: row.taskId, worktree: row.worktree, sessions: new Set(), models: new Set(),
        requests: 0, tools: 0, toolFailures: 0, failedResponses: 0, compactions: 0, maxContextTokens: 0,
        input: 0, output: 0, cacheRead: 0, cacheWrite: 0, missingUsage: 0, verdict: "pending", accepted: false };
      groups.set(key, group);
    }
    group.sessions.add(row.piSessionId);
    if (row.event === "request") {
      group.requests++;
      group.models.add(`${row.provider}/${row.model}`);
      if (row.failed) group.failedResponses++;
      for (const field of ["input", "output", "cacheRead", "cacheWrite"]) {
        if (typeof row[field] === "number") group[field] += row[field];
        else group.missingUsage++;
      }
    }
    if (row.event === "tool") { group.tools++; if (row.failed) group.toolFailures++; }
    if (row.event === "compaction") group.compactions++;
    if (row.event === "context") group.maxContextTokens = Math.max(group.maxContextTokens, row.tokens ?? 0);
    if (row.event === "delivery") { group.verdict = row.verdict; group.accepted = row.verdict === "accept"; group.diffHash = row.diffHash; }
  }
  return [...groups.values()].map((group) => ({ ...group, sessions: [...group.sessions], models: [...group.models] }));
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const file = join(process.env.XDG_STATE_HOME ?? join(homedir(), ".local/state"), "pi/demands.jsonl");
  let records = [];
  try {
    for (const line of readFileSync(file, "utf8").split("\n")) {
      try { records.push(JSON.parse(line)); } catch { /* interrupted append: ignore partial record */ }
    }
  } catch (error) { if (error.code !== "ENOENT") throw error; }
  console.log(JSON.stringify(summarize(records, process.argv[2]), null, 2));
}
