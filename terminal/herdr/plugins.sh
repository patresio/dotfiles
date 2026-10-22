#!/usr/bin/env bash
# =============================================================================
# terminal/herdr/plugins.sh — Reinstala os plugins do herdr deste setup
# =============================================================================
# Plugins são de terceiros e o herdr guarda o código em ~/.config/herdr/plugins
# (fora do repo). Aqui fica só a lista, com o commit fixado que está em uso,
# para restaurar numa máquina nova. Idempotente: pula o que já está instalado.
#
# Uso: terminal/herdr/plugins.sh            # instala versões fixadas
#      terminal/herdr/plugins.sh --latest   # instala a última versão de cada
# Atualizar a lista: herdr plugin list
# =============================================================================
set -euo pipefail

command -v herdr >/dev/null 2>&1 || { echo "herdr não encontrado" >&2; exit 1; }

latest=false
[[ "${1:-}" == "--latest" ]] && latest=true

# id-do-plugin  repo-github  commit
github_plugins=(
  "agent-tree            Algorant/herdr-agent-tree            47cf27d516943df81aa10d7a0e1c27564261f4aa"
  "herdr-file-viewer     smarzban/herdr-file-viewer           11de5a123d0efd718e7237de0796de634842b768"
  "herdr-projects        eliasstravik/herdr-projects          4e4548c3c43888e6be1c96906215998f07dc63f0"
  "persiyanov.reviewr    persiyanov/herdr-reviewr             859dd5b11a5280fe282de56b52378b20a54fa10a"
  "vim-herdr-navigation  paulbkim-dev/vim-herdr-navigation    742db891e7d1f9a550b16c01dc8a6763f2b1493a"
)

installed="$(herdr plugin list 2>/dev/null || true)"

for entry in "${github_plugins[@]}"; do
  read -r id repo ref <<<"$entry"
  if grep -q -- "- $id " <<<"$installed"; then
    echo "✔ $id já instalado"
    continue
  fi
  if [[ "$latest" == true ]]; then
    herdr plugin install "$repo" --yes
  else
    herdr plugin install "$repo" --ref "$ref" --yes
  fi
done

# pi-workflows vem do pacote npm do pi (settings.json → packages), não do GitHub.
pi_workflows="$HOME/.pi/agent/npm/node_modules/@osolmaz/pi-workflows"
if grep -q -- "- osolmaz.pi-workflows " <<<"$installed"; then
  echo "✔ osolmaz.pi-workflows já instalado"
elif [[ -d "$pi_workflows" ]]; then
  herdr plugin link "$pi_workflows"
else
  echo "⚠ pi-workflows ausente: rode 'pi update --extensions' antes" >&2
fi
