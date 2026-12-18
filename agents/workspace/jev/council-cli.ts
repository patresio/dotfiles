// team-council <review|investigate> [--cwd DIR] [--task T] [--uncommitted|--base REF|--commit SHA] [--members a,b,c] [--quorum N] [--timeout S]
// Saída: 0 PASS/OK · 1 FAIL · 2 uso · 3 recursão · 7 sem quórum.
import { resolve } from "node:path";
import { council, MEMBERS } from "./council.ts";

const argv = process.argv.slice(2);
const usage = (why: string) => { console.error(`team-council: ${why}\nuso: team-council <review|investigate> [--cwd DIR] [--task T] [--uncommitted|--base REF|--commit SHA] [--members ${MEMBERS.join(",")}] [--quorum 2] [--timeout 1200]`); process.exit(2); };
if (process.env.TEAM_DELEGATE_ACTIVE) { console.error(`team-council: recusado dentro de uma delegação (${process.env.TEAM_DELEGATE_ACTIVE})`); process.exit(3); }
const mode = argv[0];
if (mode !== "review" && mode !== "investigate") usage("modo inválido");
let cwd = process.cwd(), task: string | undefined, members = MEMBERS, quorum = 2, timeout = 1200;
const scope: string[] = [];
for (let i = 1; i < argv.length; i++) {
  const a = argv[i], v = argv[i + 1];
  if (a === "--cwd" && v) { cwd = resolve(v); i++; }
  else if (a === "--task" && v !== undefined) { task = v; i++; }
  else if (a === "--uncommitted") scope.push(a);
  else if ((a === "--base" || a === "--commit") && v) { scope.push(a, v); i++; }
  else if (a === "--members" && v) { members = v.split(",").map((m) => m.trim()).filter(Boolean); i++; }
  else if (a === "--quorum" && v) { quorum = Number(v); i++; }
  else if (a === "--timeout" && v) { timeout = Number(v); i++; }
  else usage(`opção desconhecida: ${a}`);
}
if (members.some((m) => !MEMBERS.includes(m))) usage(`membro inválido (aceitos: ${MEMBERS.join(", ")})`);
if (!Number.isInteger(quorum) || quorum < 1 || quorum > members.length) usage("--quorum entre 1 e o número de membros");
if (!Number.isInteger(timeout) || timeout < 1) usage("--timeout inválido");
if (mode === "review" && !scope.length && !task) usage("review precisa de --uncommitted, --base, --commit ou --task");
if (mode === "investigate" && !task) usage("investigate precisa de --task");
const r = await council({ mode, cwd, task, scope, members, quorum, timeout });
console.log(r.text);
process.exitCode = r.verdict === "PASS" || r.verdict === "OK" ? 0 : r.verdict === "FAIL" ? 1 : 7;
