// Run: node --test agents/pi/tests/context-manager-cap.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

const { cappedUsage } = await import("../extensions/context-manager.ts");

test("a window larger than the cap is measured against the cap", () => {
  const u = cappedUsage({ tokens: 119000, contextWindow: 500000, percent: 23.8 }, 140000);
  assert.equal(u.contextWindow, 140000);
  assert.ok(Math.abs(u.percent - 85) < 0.01);
});

test("a window smaller than the cap is left alone", () => {
  const usage = { tokens: 100000, contextWindow: 128000, percent: 78.1 };
  assert.equal(cappedUsage(usage, 140000), usage);
});

test("cap 0, missing usage or unknown tokens keep the original numbers", () => {
  const usage = { tokens: 200000, contextWindow: 272000, percent: 73.5 };
  assert.equal(cappedUsage(usage, 0), usage);
  assert.equal(cappedUsage(undefined, 140000), undefined);
  assert.equal(cappedUsage({ tokens: null, contextWindow: 272000, percent: null }, 140000).percent, null);
});
