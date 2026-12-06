// Baseline de consumo a partir dos registros que existem no disco.
// Fontes: transcrições do Claude Code (~/.claude/projects/**/*.jsonl) e o
// events.jsonl da camada de decisão. Tudo que não dá para medir é listado em
// `unavailable`, sem estimativa.
import { createReadStream, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

import { buildReport, readEvents } from "./decision-layer.ts";

type Tot = { messages: number; input: number; output: number; cacheCreate: number; cacheRead: number };
const zero = (): Tot => ({ messages: 0, input: 0, output: 0, cacheCreate: 0, cacheRead: 0 });

function* jsonlFiles(dir: string): Generator<string> {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* jsonlFiles(p);
    else if (e.name.endsWith(".jsonl")) yield p;
  }
}

export async function baseline(opts: { projectsDir?: string; stateDir: string; sinceDays?: number }) {
  const root = opts.projectsDir ?? join(homedir(), ".claude/projects");
  const since = opts.sinceDays ? Date.now() - opts.sinceDays * 86400_000 : 0;
  const main = zero();
  const aux = zero(); // sidechain = subagentes
  const byModel: Record<string, Tot> = {};
  let files = 0;
  let jevSkillCalls = 0;
  let jevConsultBash = 0;
  let teamDelegateBash = 0;
  let firstTs = "";
  let lastTs = "";
  const seen = new Set<string>();

  for (const file of jsonlFiles(root)) {
    if (since && statSync(file).mtimeMs < since) continue;
    files += 1;
    const rl = createInterface({ input: createReadStream(file, "utf8"), crlfDelay: Infinity });
    for await (const line of rl) {
      if (!line.includes('"assistant"')) continue;
      let d: any;
      try {
        d = JSON.parse(line);
      } catch {
        continue;
      }
      if (d.type !== "assistant" || !d.message) continue;
      const ts: string = d.timestamp ?? "";
      if (since && ts && Date.parse(ts) < since) continue;
      for (const part of Array.isArray(d.message.content) ? d.message.content : []) {
        if (part?.type !== "tool_use") continue;
        if (part.name === "Skill" && part.input?.skill === "jev") jevSkillCalls += 1;
        const cmd = String(part.input?.command ?? "");
        if (part.name === "Bash" && /(^|\s|\/)jev-consult(\s|$)/.test(cmd)) jevConsultBash += 1;
        if (part.name === "Bash" && /(^|\s|\/)team-delegate(\s|$)/.test(cmd)) teamDelegateBash += 1;
      }
      const u = d.message.usage;
      if (!u) continue;
      // O mesmo message.id aparece em várias linhas (streaming): conta uma vez.
      const id = d.message.id ? `${d.message.id}:${d.requestId ?? ""}` : "";
      if (id) {
        if (seen.has(id)) continue;
        seen.add(id);
      }
      if (ts) {
        if (!firstTs || ts < firstTs) firstTs = ts;
        if (ts > lastTs) lastTs = ts;
      }
      const t = d.isSidechain ? aux : main;
      const m = (byModel[d.message.model ?? "?"] ??= zero());
      for (const x of [t, m]) {
        x.messages += 1;
        x.input += u.input_tokens ?? 0;
        x.output += u.output_tokens ?? 0;
        x.cacheCreate += u.cache_creation_input_tokens ?? 0;
        x.cacheRead += u.cache_read_input_tokens ?? 0;
      }
    }
  }

  const events = readEvents(opts.stateDir);
  const decisions = buildReport(events);
  return {
    source: { transcriptFiles: files, uniqueAssistantMessages: seen.size, from: firstTs || null, to: lastTs || null, sinceDays: opts.sinceDays ?? null },
    tokens: {
      main,
      auxiliarSubagentes: aux,
      byModel,
      note: "tokens por mensagem única do assistente; sidechain = chamadas auxiliares (subagentes)",
    },
    jevUsage: {
      skillJevInvocations: jevSkillCalls,
      jevConsultBashCalls: jevConsultBash,
      teamDelegateBashCalls: teamDelegateBash,
      note: "consultas feitas pelo modelo nas transcrições; não provam que a resposta alterou o fluxo",
    },
    jevDecisions: decisions,
    unavailable: [
      "tokens/custo consumidos pelo próprio classificador JEV (o `usage` do JEV só entra na telemetria se o provedor devolver; ver jevDecisions.byPoint[*].tokens.known)",
      "retrabalho: não há marcador nas transcrições; só 'outcome' manual (jev-decide outcome) ou futuro",
      "economia atribuível ao JEV: não há grupo de controle; baseline = consumo sem decisões aplicadas",
      "telemetria histórica do Mongo pi_routing (routing_decisions): não consultada (credenciais não lidas)",
      "latência do turno com e sem hook: o hook não está instalado em settings.json",
    ],
  };
}
