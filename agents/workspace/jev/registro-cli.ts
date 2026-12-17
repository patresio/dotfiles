// CLI do registro: jev-registro decisao "texto" | jev-registro ver [--json]
import { append, describe, summary } from "./registro.ts";

const [cmd, ...rest] = process.argv.slice(2);
const cwd = process.cwd();
if (cmd === "decisao" && rest.join(" ").trim()) {
  const item = append(cwd, { kind: "decision", text: rest.join(" ").trim() });
  if (!item) { console.error("jev-registro: fora de um repositório Git (ou sem permissão de escrita)"); process.exitCode = 1; }
  else console.log(JSON.stringify(item));
} else if (cmd === "ver") {
  const s = summary(cwd);
  console.log(rest.includes("--json") ? JSON.stringify(s, null, 2) : describe(s));
} else {
  console.error('uso: jev-registro decisao "texto da decisão do responsável" | jev-registro ver [--json]');
  process.exitCode = 64;
}
