// Descoberta de modelos do pi-9router-ext com o patch versionado, em HOME/cache descartáveis e servidor falso.
import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";

const root = new URL("../../..", import.meta.url).pathname;
const pkg = join(root, "agents/workspace/pi/npm/node_modules/pi-9router-ext");
const hasPi = spawnSync("pi", ["--version"]).status === 0;
const skip = !hasPi || !existsSync(pkg) ? "pi ou pi-9router-ext não instalados neste checkout" : false;

function sandbox() {
  const dir = mkdtempSync(join(tmpdir(), "disc-"));
  const ext = join(dir, "ext");
  cpSync(realpathSync(pkg), ext, { recursive: true });
  const applied = readFileSync(join(ext, "src/index.ts"), "utf8").includes("WORKSPACE_PATCH");
  if (!applied) assert.equal(spawnSync("patch", ["-p1", "-d", ext, "-s", "--forward"], { input: readFileSync(join(root, "agents/workspace/pi/patches/pi-9router-ext+0.2.4.patch")) }).status, 0);
  const home = join(dir, "home"); mkdirSync(join(home, ".pi/agent"), { recursive: true });
  writeFileSync(join(home, ".pi/agent/settings.json"), "{}");
  return { dir, ext, home, cache: join(dir, "cache") };
}
async function server(delay) {
  const s = createServer((q, r) => setTimeout(() => { r.setHeader("content-type", "application/json"); r.end(JSON.stringify({ data: [{ id: "FAST", object: "model" }, { id: "DEV", object: "model" }] })); }, delay));
  s.listen(0, "127.0.0.1"); await once(s, "listening");
  return { s, url: `http://127.0.0.1:${s.address().port}` };
}
function list(sb, url, extra = {}) {
  writeFileSync(join(sb.home, ".pi/agent/9router-config.json"), JSON.stringify({ baseUrl: url, apiKey: "test", enableReasoning: false }));
  const env = { ...process.env, ...extra, HOME: sb.home, XDG_CACHE_HOME: sb.cache };
  delete env.NINE_ROUTER_BASE_URL; delete env.NINE_ROUTER_API_KEY;
  return new Promise((resolve) => { const c = spawn("pi", ["-ne", "-e", join(sb.ext, "src/index.ts"), "--list-models"], { env }); let out = ""; c.stdout.on("data", (d) => (out += d)); c.stderr.on("data", (d) => (out += d)); c.on("close", () => resolve(out)); });
}
const has9 = (out) => /^9router\s+FAST/m.test(out);

test("cache vazio e servidor lento (7 s, acima do limite antigo de 5 s): descoberta fria funciona", { skip }, async () => {
  const sb = sandbox(), { s, url } = await server(7000);
  try { const out = await list(sb, url); assert.ok(has9(out), out.slice(0, 400)); assert.ok(existsSync(join(sb.cache, "pi/9router-discovery-cache.json")), "cache gravado"); } finally { s.close(); }
});
test("cache válido e servidor indisponível: modelos vêm do cache e a falha é explícita", { skip }, async () => {
  const sb = sandbox(), { s, url } = await server(0);
  await list(sb, url); s.close();
  const out = await list(sb, url);
  assert.ok(has9(out)); assert.match(out, /discovery attempt 1 failed/);
});
test("cache expirado (48 h) e servidor indisponível: aviso explícito de cache velho", { skip }, async () => {
  const sb = sandbox(), { s, url } = await server(0);
  await list(sb, url); s.close();
  const f = join(sb.cache, "pi/9router-discovery-cache.json"); const c = JSON.parse(readFileSync(f, "utf8")); c.ts = Date.now() - 48 * 3600_000; writeFileSync(f, JSON.stringify(c));
  const out = await list(sb, url);
  assert.ok(has9(out)); assert.match(out, /cached catalog aged 48h/);
});
test("cache vazio e servidor indisponível: falha rastreável, sem provider 9router inventado", { skip }, async () => {
  const sb = sandbox(), { s, url } = await server(0); s.close();
  const out = await list(sb, url);
  assert.ok(!has9(out)); assert.match(out, /startup model discovery skipped/);
});
test("timeout de startup configurável e limitado: 3 s com servidor de 7 s falha explicitamente", { skip }, async () => {
  const sb = sandbox(), { s, url } = await server(7000);
  try { const out = await list(sb, url, { PI_9ROUTER_STARTUP_TIMEOUT_MS: "3000" }); assert.ok(!has9(out)); assert.match(out, /startup model discovery skipped/); } finally { s.close(); }
});

test("cache válido e servidor saudável: sessão headless termina sem aviso de descoberta", { skip }, async () => {
  const sb = sandbox(), { s, url } = await server(0);
  try { await list(sb, url); const out = await list(sb, url); assert.ok(has9(out)); assert.doesNotMatch(out, /discovery skipped|ctx is stale/); } finally { s.close(); }
});
