import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

// O pi-nolo (1.5.0) sempre abre em "off" e só restaura o modo gravado na
// sessão; não lê nenhum padrão. Esta extensão grava esse registro quando a
// sessão ainda não tem um, com o `defaultYoloMode` do nolo.json (projeto >
// global; padrão "full", por decisão do usuário; operações destrutivas seguem sob extensions/destructive-guard.ts). Precisa carregar ANTES do pi-nolo: por isso é um
// pacote listado antes de "npm:pi-nolo" em settings.json, e não um arquivo
// em extensions/ (que carrega depois de todos os pacotes).
//
// Sem UI (subagentes, `pi -p`) o nolo não pede confirmação; isto só muda as
// sessões interativas, inclusive as abertas por herdr-delegate --kind pi.

const YOLO_ENTRY_TYPE = "nolo:yolo-mode";
const MODES = ["off", "writes", "full"] as const;

type YoloMode = (typeof MODES)[number];

function readMode(path: string): YoloMode | undefined {
  try {
    const value = JSON.parse(readFileSync(path, "utf8"))?.defaultYoloMode;
    return MODES.includes(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

export function defaultYoloMode(cwd: string, home = homedir()): YoloMode {
  return (
    readMode(join(cwd, ".pi", "nolo.json")) ??
    readMode(join(home, ".pi", "agent", "nolo.json")) ??
    "full"
  );
}

export default function noloDefaultYolo(pi: ExtensionAPI) {
  pi.on("session_start", async (_event, ctx) => {
    // Sessão retomada já tem modo: respeita o /yolo que o usuário escolheu.
    const hasMode = ctx.sessionManager
      .getEntries()
      .some((entry: any) => entry.type === "custom" && entry.customType === YOLO_ENTRY_TYPE);

    if (hasMode) {
      return;
    }

    const mode = defaultYoloMode(ctx.cwd);

    if (mode !== "off") {
      pi.appendEntry(YOLO_ENTRY_TYPE, { mode });
    }
  });
}
