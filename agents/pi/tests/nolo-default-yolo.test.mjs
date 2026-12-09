// Run: node --test agents/pi/tests/nolo-default-yolo.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { default: noloDefaultYolo, defaultYoloMode } = await import(
  "../packages/nolo-default-yolo.ts"
);

function dirs({ project, global } = {}) {
  const root = mkdtempSync(join(tmpdir(), "nolo-default-yolo-"));
  const cwd = join(root, "project");
  const home = join(root, "home");
  mkdirSync(join(cwd, ".pi"), { recursive: true });
  mkdirSync(join(home, ".pi", "agent"), { recursive: true });
  if (project) writeFileSync(join(cwd, ".pi", "nolo.json"), JSON.stringify(project));
  if (global) writeFileSync(join(home, ".pi", "agent", "nolo.json"), JSON.stringify(global));
  return { cwd, home };
}

function startSession(entries, cwd) {
  let onStart;
  const appended = [];
  noloDefaultYolo({
    on: (name, fn) => { if (name === "session_start") onStart = fn; },
    appendEntry: (customType, data) => appended.push({ customType, data }),
  });
  return onStart({}, { cwd, sessionManager: { getEntries: () => entries } }).then(() => appended);
}

test("defaults to off without project nolo.json, even when the global file says full", () => {
  const { cwd, home } = dirs({ global: { defaultYoloMode: "full" } });
  assert.equal(defaultYoloMode(cwd, home), "off");
});

test("defaults to off without any nolo.json", () => {
  const { cwd, home } = dirs();
  assert.equal(defaultYoloMode(cwd, home), "off");
});

test("an explicit project nolo.json selects the project mode", () => {
  const { cwd, home } = dirs({ project: { defaultYoloMode: "writes" }, global: { defaultYoloMode: "off" } });
  assert.equal(defaultYoloMode(cwd, home), "writes");
});

test("invalid values fall back to the next source", () => {
  const { cwd, home } = dirs({ project: { defaultYoloMode: "always" }, global: { defaultYoloMode: "off" } });
  assert.equal(defaultYoloMode(cwd, home), "off");
});

test("new session gets the nolo yolo entry", async () => {
  const { cwd } = dirs({ project: { defaultYoloMode: "full" } });
  assert.deepEqual(await startSession([], cwd), [{ customType: "nolo:yolo-mode", data: { mode: "full" } }]);
});

test("resumed session keeps the mode the user chose with /yolo", async () => {
  const { cwd } = dirs({ project: { defaultYoloMode: "full" } });
  const entries = [{ type: "custom", customType: "nolo:yolo-mode", data: { mode: "off" } }];
  assert.deepEqual(await startSession(entries, cwd), []);
});

test("defaultYoloMode off writes nothing", async () => {
  const { cwd } = dirs({ project: { defaultYoloMode: "off" } });
  assert.deepEqual(await startSession([], cwd), []);
});
