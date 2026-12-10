import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { parseSpec, compare, plan } from "../jev/router-drift.ts";

const spec = parseSpec("# c\nDEV: a/1 > b/2 > c/3\nFAST: a/1 > c/3\n");
test("sem deriva quando spec e servidor coincidem", () => {
  assert.deepEqual(compare(spec, [{ name: "DEV", models: ["a/1", "b/2", "c/3"] }, { name: "FAST", models: ["a/1", "c/3"] }]), []);
});
test("detecta modelo extra, faltante, ordem, combo ausente e legado", () => {
  const live = [{ name: "DEV", models: ["a/1", "x/9", "b/2", "c/3"] }, { name: "FAST", models: ["c/3", "a/1"] }, { name: "OLD", models: ["a/1"] }];
  const kinds = compare(spec, live).map((d) => `${d.combo}:${d.kind}`);
  assert.deepEqual(kinds.sort(), ["DEV:extra_model", "FAST:order", "OLD:extra_live"].sort());
  assert.ok(compare(spec, []).every((d) => d.kind === "missing_live"));
});
test("modelo fora do catálogo é apontado; plano é só texto (dry-run)", () => {
  const live = [{ name: "DEV", models: ["a/1", "b/2", "c/3"] }, { name: "FAST", models: ["a/1", "c/3"] }];
  const d = compare(spec, live, new Set(["a/1", "b/2"]));
  assert.ok(d.some((x) => x.kind === "unknown_model" && x.detail.startsWith("c/3")));
  assert.deepEqual(plan(spec, d), []);
  const p = plan(spec, compare(spec, [{ name: "DEV", models: ["a/1"] }, { name: "FAST", models: ["a/1", "c/3"] }]));
  assert.equal(p.length, 1); assert.match(p[0], /UPDATE combos .*DEV/);
});
test("spec inválida falha explicitamente", () => { assert.throws(() => parseSpec("sem dois pontos")); assert.throws(() => parseSpec("X:")); });
test("CLI: código 1 com deriva, 0 sem, 2 em erro de uso", () => {
  const d = mkdtempSync(join(tmpdir(), "rd-"));
  writeFileSync(join(d, "s"), "DEV: a/1 > b/2\n"); writeFileSync(join(d, "l"), JSON.stringify([{ name: "DEV", models: ["a/1"] }]));
  const bin = new URL("../bin/router-drift", import.meta.url).pathname;
  assert.equal(spawnSync("node", [bin, "--spec", join(d, "s"), "--live", join(d, "l")]).status, 1);
  writeFileSync(join(d, "l"), JSON.stringify([{ name: "DEV", models: ["a/1", "b/2"] }]));
  assert.equal(spawnSync("node", [bin, "--spec", join(d, "s"), "--live", join(d, "l")]).status, 0);
  assert.equal(spawnSync("node", [bin]).status, 2);
});

test("CLI: combo legado declarado não conta como deriva; não declarado conta", () => {
  const d = mkdtempSync(join(tmpdir(), "rd-"));
  writeFileSync(join(d, "s"), "DEV: a/1\n"); writeFileSync(join(d, "l"), JSON.stringify([{ name: "DEV", models: ["a/1"] }, { name: "OLD", models: ["a/1"] }]));
  writeFileSync(join(d, "leg"), "# c\nOLD  # legado\n");
  const bin = new URL("../bin/router-drift", import.meta.url).pathname;
  assert.equal(spawnSync("node", [bin, "--spec", join(d, "s"), "--live", join(d, "l"), "--legacy", join(d, "leg")]).status, 0);
  writeFileSync(join(d, "leg"), "# vazio\n");
  assert.equal(spawnSync("node", [bin, "--spec", join(d, "s"), "--live", join(d, "l"), "--legacy", join(d, "leg")]).status, 1);
});

test("CLI: host ssh iniciado por hífen é recusado (injeção de opção)", () => {
  const bin = new URL("../bin/router-drift", import.meta.url).pathname;
  const r = spawnSync("node", [bin, "--ssh=-oProxyCommand=touch /tmp/x"], { encoding: "utf8" });
  assert.equal(r.status, 2); assert.match(r.stderr, /host inválido/);
});

test("plano escapa aspas simples nos literais SQL", () => {
  const sp = parseSpec("X'; DROP TABLE combos;--: a/1 > b/'2\n");
  const p = plan(sp, compare(sp, []));
  assert.equal(p.length, 1);
  assert.match(p[0], /WHERE name='X''; DROP TABLE combos;--'/);
  assert.match(p[0], /b\/''2/);
});
