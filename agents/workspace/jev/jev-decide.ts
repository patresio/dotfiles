// CLI do JEV. Chamado pelo orquestrador num checkpoint de entrega; nada o chama automaticamente.
import { readFileSync } from "node:fs";
import { basename } from "node:path";

import { defaultDiff } from "./changes.ts";
import { append as registrar, summary as registro } from "./registro.ts";
import { cacheDir, evaluate, type Input } from "./judge.ts";

const HELP = `jev-decide — veredito de um checkpoint de execução: ACCEPT, CONTINUE ou ESCALATE

Uso: jev-decide evaluate --request <texto|@arquivo> --report <texto|@arquivo> [opções]

  --doc ARQUIVO            documentação relevante (repetível)
  --check "COMANDO=SAÍDA"  verificação executada e seu código de saída (repetível)
  --tests <texto|@arquivo> saída dos testes
  --review <texto|@arquivo> achados da revisão
  --accept "a;b"           critérios de aceite a conferir um a um
  --diff <texto|@arquivo>  a mudança; padrão: o que difere do HEAD no diretório atual
  --base REF               com o padrão, julga da origem da branch até a árvore atual (commitado + não commitado);
                           quem criou a worktree informa a base (herdr-delegate --base)

Envia à TypeSafe o conteúdo acima, com segredos e dados pessoais redigidos (TYPESAFE_API_KEY).
A mesma entrada não é avaliada de novo.
Saída: JSON. Código: 0 ACCEPT · 1 CONTINUE · 2 ESCALATE · 64 uso.`;

const EXIT = { ACCEPT: 0, CONTINUE: 1, ESCALATE: 2 };

export function parse(argv: string[]): Input {
  const input: Required<Input> = { request: "", report: "", docs: [], checks: [], testOutput: "", review: "", criteria: [], diff: "" };
  const text = (v: string) => (v.startsWith("@") ? readFileSync(v.slice(1), "utf8") : v);
  for (let i = 0; i < argv.length; i += 2) {
    const [flag, value] = [argv[i], argv[i + 1]];
    if (value === undefined) throw new Error(`falta valor para ${flag}`);
    if (flag === "--request") input.request = text(value);
    else if (flag === "--report") input.report = text(value);
    else if (flag === "--tests") input.testOutput = text(value);
    else if (flag === "--review") input.review = text(value);
    else if (flag === "--diff") input.diff = text(value);
    else if (flag === "--doc") input.docs.push({ name: basename(value), text: readFileSync(value, "utf8") });
    else if (flag === "--accept") input.criteria = value.split(";").map((x) => x.trim()).filter(Boolean);
    else if (flag === "--check") {
      const m = /^([\s\S]+)=(\d+)$/.exec(value);
      if (!m) throw new Error('--check espera "COMANDO=CÓDIGO"');
      input.checks.push({ command: m[1], exit: Number(m[2]) });
    } else throw new Error(`argumento inválido: ${flag}`);
  }
  return input;
}

async function main(): Promise<number> {
  const [cmd, ...rest] = process.argv.slice(2);
  // Compatibilidade: configurações já instaladas ainda chamam `jev-decide hook`. Não faz nada e não bloqueia.
  if (cmd === "hook") return 0;
  if (!cmd || cmd === "help" || argvHasHelp(process.argv)) { console.log(HELP); return 0; }
  if (cmd !== "evaluate") { console.error(`jev-decide: comando desconhecido: ${cmd}\n\n${HELP}`); return 64; }
  let input: Input, base: string | undefined;
  try {
    const i = rest.indexOf("--base");
    if (i !== -1) { base = rest[i + 1]; if (!base) throw new Error("falta valor para --base"); rest.splice(i, 2); }
    input = parse(rest);
    if (base && input.diff) throw new Error("use --diff ou --base, não os dois");
    if (!input.diff) input.diff = defaultDiff(process.cwd(), base);
  } catch (e) { console.error(`jev-decide evaluate: ${(e as Error).message}`); return 64; }
  const emptyDiff = !input.diff.trim() && !base;
  input.history = registro(process.cwd()) ?? undefined;
  const decision = await evaluate(input, { cache: cacheDir() });
  registrar(process.cwd(), { kind: "jev", source: "jev-decide", verdict: decision.verdict, reason: decision.reason });
  // Trabalho já commitado não aparece contra o HEAD: diga isso em vez de deixar o Jev julgar só o relato.
  if (emptyDiff) decision.findings = [...decision.findings, "diff vazio contra o HEAD: se o trabalho já foi commitado, rode de novo com --base <ref de origem da branch>"];
  console.log(JSON.stringify(decision, null, 2));
  return EXIT[decision.verdict];
}

const argvHasHelp = (argv: string[]) => argv[3] === "--help" || argv[3] === "-h" || argv[2] === "--help" || argv[2] === "-h";

process.exitCode = await main();
