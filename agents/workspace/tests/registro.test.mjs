// Registro da demanda: por branch, só acréscimo, fora do Git, tolerante a linha corrompida.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { append, describe, read, summary } from "../jev/registro.ts";

const bin = fileURLToPath(new URL("../bin/jev-registro", import.meta.url));
function repo() {
  const dir = mkdtempSync(join(tmpdir(), "reg-")), git = (...a) => execFileSync("git", ["-C", dir, ...a], { stdio: "ignore" });
  git("init", "-q"); writeFileSync(join(dir, "a"), "1"); git("add", "."); git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "b"); git("branch", "-M", "main");
  return { dir, git };
}

test("decisão fica na branch atual, fora do Git, e aparece no resumo", () => {
  const { dir, git } = repo();
  const r = spawnSync(bin, ["decisao", "pacote @patrese/x, versão 0.1.0, público"], { cwd: dir, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(execFileSync("git", ["-C", dir, "status", "--porcelain"], { encoding: "utf8" }), "", ".jev/ não aparece no git status");
  assert.match(readFileSync(join(dir, ".git/info/exclude"), "utf8"), /^\.jev\/$/m);
  assert.match(spawnSync(bin, ["ver"], { cwd: dir, encoding: "utf8" }).stdout, /Registro da branch main[\s\S]*decisão .*pacote @patrese\/x/);
  git("checkout", "-qb", "feat");
  assert.equal(summary(dir), null, "outra branch começa vazia");
  append(dir, { kind: "jev", source: "pipeline", verdict: "CONTINUE", reason: "falta parte do pedido", met: 0.1 });
  assert.equal(read(dir).length, 1);
});

test("linha corrompida é ignorada; resumo limita a quantidade e o tamanho", () => {
  const { dir } = repo();
  for (let i = 0; i < 9; i++) append(dir, { kind: "decision", text: `decisão ${i} ` + "x".repeat(400) });
  appendFileSync(join(dir, ".jev/registro.jsonl"), "{quebrado\n");
  append(dir, { kind: "council", mode: "review", verdict: "FAIL", members: [{ agent: "claude", status: "ok", verdict: "FAIL", summary: "y".repeat(300) }], dir: ".jev/council/x" });
  const s = summary(dir);
  assert.equal(s.decisions.length, 5);
  assert.match(s.decisions[0].text, /^decisão 4/);
  assert.ok(s.decisions.every((d) => d.text.length <= 300));
  assert.ok(s.council[0].members[0].summary.length <= 160);
  assert.match(describe(s), /conselho .*\(review\): FAIL · claude FAIL/);
  assert.equal(spawnSync(bin, ["decisao"], { cwd: dir }).status, 64);
  assert.equal(spawnSync(bin, ["decisao", "x"], { cwd: tmpdir() }).status, 1, "fora do Git");
});
