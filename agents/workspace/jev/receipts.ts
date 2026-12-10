// Recibo de revisão independente: emitido por `team-delegate <codex|grok> review` (via `jev-decide receipt`) ao terminar
// com sucesso, e consultado por evaluateDelivery. Substitui a autodeclaração: o agente que implementa não consegue
// "registrar" uma revisão, só executar a delegação real.
//
// O recibo amarra: agente revisor, repositório, base, hash do diff (o mesmo do gate de entrega), código de saída,
// hash do resultado e do comando gravados nos artefatos da execução, tudo assinado com HMAC (chave 0600 no stateDir).
// Limite honesto: protege contra autodeclaração, erro e reuso em outro diff; NÃO contra um agente que, com o mesmo
// usuário do sistema, forje artefatos e assinatura de propósito.
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export type Receipt = {
  v: 1; id: string; ts: string; agent: "codex" | "grok"; mode: "review"; repo: string; base: string; scope: string;
  diffHash: string; rc: number; runDir: string; resultSha: string; commandSha: string; mac: string;
};

const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
const dir = (stateDir: string) => join(stateDir, "receipts");

function key(stateDir: string): Buffer {
  const f = join(stateDir, "receipt.key");
  if (!existsSync(f)) {
    mkdirSync(stateDir, { recursive: true, mode: 0o700 });
    writeFileSync(f, randomBytes(32).toString("hex"), { mode: 0o600, flag: "wx" });
    chmodSync(f, 0o600);
  }
  return Buffer.from(readFileSync(f, "utf8").trim());
}

const payload = (r: Omit<Receipt, "mac">) => JSON.stringify([r.v, r.id, r.ts, r.agent, r.mode, r.repo, r.base, r.scope, r.diffHash, r.rc, r.runDir, r.resultSha, r.commandSha]);
const mac = (stateDir: string, r: Omit<Receipt, "mac">) => createHmac("sha256", key(stateDir)).update(payload(r)).digest("hex");

const reviewPassed = (s: string) => s.trim().split(/\r?\n/).at(-1)?.trim() === "REVIEW_RESULT: PASS" && !/^REVIEW_RESULT:\s*FAIL\s*$/m.test(s);

/** Assinatura HMAC de um texto com a mesma chave 0600 dos recibos (fatos remotos assinados pelo verify-remote). */
export const signText = (stateDir: string, text: string) => createHmac("sha256", key(stateDir)).update(text).digest("hex");

const read = (f: string) => { try { return readFileSync(f); } catch { return null; } };

// Emite o recibo só se a execução foi uma revisão bem-sucedida e deixou artefatos coerentes.
export function issueReceipt(stateDir: string, o: { agent: string; repo: string; base: string; scope: string; diffHash: string; rc: number; runDir: string }): { ok: true; receipt: Receipt } | { ok: false; reason: string } {
  if (o.agent !== "codex" && o.agent !== "grok") return { ok: false, reason: "agente inválido" };
  if (o.rc !== 0) return { ok: false, reason: `revisão não concluída com sucesso (rc=${o.rc})` };
  if (o.scope !== "uncommitted" && o.scope !== "base") return { ok: false, reason: `escopo ${o.scope || "(nenhum)"} não identifica o diff do gate` };
  const result = read(join(o.runDir, "result.md"));
  const command = read(join(o.runDir, "command.txt"));
  if (result && command?.toString().includes(o.agent) && /^REVIEW_RESULT:\s*FAIL\s*$/m.test(result.toString())) {
    // A later blocking review must not leave an older approval usable for this exact diff.
    // Preserve archived artifacts; revoke only matching approval records.
    for (const prior of findReceipts(stateDir, o)) {
      unlinkSync(join(dir(stateDir), `${prior.id}.json`));
    }
    return { ok: false, reason: "revisão encontrou achados bloqueantes; aprovações anteriores deste diff revogadas" };
  }
  if (!result || result.toString().trim().length < 20) return { ok: false, reason: "resultado da revisão ausente ou vazio" };
  if (!reviewPassed(result.toString())) return { ok: false, reason: "revisão inconclusiva: resultado PASS explícito ausente" };
  if (!command || !command.toString().includes(o.agent)) return { ok: false, reason: "command.txt não corresponde ao agente" };
  const body: Omit<Receipt, "mac"> = { v: 1, id: randomBytes(6).toString("hex"), ts: new Date().toISOString(), agent: o.agent, mode: "review", repo: o.repo, base: o.base, scope: o.scope, diffHash: o.diffHash, rc: 0, runDir: o.runDir, resultSha: sha(result), commandSha: sha(command) };
  const receipt: Receipt = { ...body, mac: mac(stateDir, body) };
  // Keep the signed evidence inside the backed-up state; /tmp artifacts may disappear after recovery.
  const archive = join(stateDir, "review-artifacts", receipt.id);
  mkdirSync(archive, { recursive: true, mode: 0o700 });
  writeFileSync(join(archive, "result.md"), result, { mode: 0o600 });
  writeFileSync(join(archive, "command.txt"), command, { mode: 0o600 });
  mkdirSync(dir(stateDir), { recursive: true, mode: 0o700 });
  writeFileSync(join(dir(stateDir), `${receipt.id}.json`), JSON.stringify(receipt, null, 1), { mode: 0o600 });
  return { ok: true, receipt };
}

export function verifyReceipt(stateDir: string, r: Receipt): boolean {
  try {
    const { mac: m, ...body } = r;
    const want = Buffer.from(mac(stateDir, body));
    const got = Buffer.from(String(m));
    if (want.length !== got.length || !timingSafeEqual(want, got)) return false;
    if (r.rc !== 0 || r.mode !== "review") return false;
    let result = read(join(r.runDir, "result.md"));
    let command = read(join(r.runDir, "command.txt"));
    // Missing origin after a restore is supported; an existing but altered origin still fails closed.
    if (!existsSync(r.runDir)) {
      result = read(join(stateDir, "review-artifacts", r.id, "result.md"));
      command = read(join(stateDir, "review-artifacts", r.id, "command.txt"));
    }
    return !!result && reviewPassed(result.toString()) && !!command && sha(result) === r.resultSha && sha(command) === r.commandSha;
  } catch {
    return false;
  }
}

// Recibos válidos que cobrem exatamente este diff, neste repositório e nesta base.
export function findReceipts(stateDir: string, o: { repo: string; base: string; diffHash: string }): Receipt[] {
  try {
    return readdirSync(dir(stateDir)).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(join(dir(stateDir), f), "utf8")) as Receipt)
      .filter((r) => r.repo === o.repo && r.base === o.base && r.diffHash === o.diffHash && verifyReceipt(stateDir, r));
  } catch {
    return [];
  }
}

export function allReceipts(stateDir: string, repo: string): Array<Receipt & { valid: boolean }> {
  try {
    return readdirSync(dir(stateDir)).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(join(dir(stateDir), f), "utf8")) as Receipt)
      .filter((r) => r.repo === repo).map((r) => ({ ...r, valid: verifyReceipt(stateDir, r) }));
  } catch {
    return [];
  }
}
