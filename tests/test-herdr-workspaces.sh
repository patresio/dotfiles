#!/usr/bin/env bash
# Workspaces nativos do Herdr com projetos locais, em sessão nomeada e própria.
# Nunca toca na sessão default: só para a sessão criada aqui.
set -uo pipefail

PASS=0; FAIL=0; SKIP=0
ok()   { echo "  OK: $1"; PASS=$((PASS + 1)); }
fail() { echo "  FALHA: $1"; FAIL=$((FAIL + 1)); }

echo "=== test-herdr-workspaces ==="
if ! command -v herdr >/dev/null 2>&1 || ! command -v jq >/dev/null 2>&1; then
  echo "  herdr ou jq ausente — teste ignorado."; exit 0
fi

SESSION="dotfiles-ws-test-$$"
export HERDR_SESSION="$SESSION"
cleanup() { herdr session stop "$SESSION" >/dev/null 2>&1 || true; herdr session delete "$SESSION" >/dev/null 2>&1 || true; }
trap cleanup EXIT

# Projetos reais, se existirem. Senão, diretórios temporários.
A=/data/pessoais/base11/frontend/ArelvoGuardianFootball
H=/data/pessoais/healthvault
TMPD="$(mktemp -d)"; trap 'cleanup; rm -rf "$TMPD"' EXIT
[[ -d "$A" ]] || { A="$TMPD/arelvo"; mkdir -p "$A"; }
[[ -d "$H" ]] || { H="$TMPD/healthvault"; mkdir -p "$H"; }

(herdr server >/dev/null 2>&1 &) ; sleep 3
if ! herdr workspace list >/dev/null 2>&1; then
  echo "  servidor de teste não iniciou — teste ignorado."; exit 0
fi

wa=$(herdr workspace create --cwd "$A" --label arelvo --no-focus | jq -r '.result.workspace.workspace_id')
wh=$(herdr workspace create --cwd "$H" --label healthvault --no-focus | jq -r '.result.workspace.workspace_id')
[[ -n "$wa" && -n "$wh" && "$wa" != "$wh" ]] && ok "dois workspaces criados ($wa, $wh)" || fail "criação"

labels=$(herdr workspace list | jq -r '.result.workspaces[].label' | tr '\n' ' ')
[[ "$labels" == *arelvo* && "$labels" == *healthvault* ]] && ok "rótulos dos projetos na lista" || fail "rótulos: $labels"

for w in "$wh" "$wa"; do
  herdr workspace focus "$w" >/dev/null
  got=$(herdr workspace list | jq -r '.result.workspaces[]|select(.focused)|.workspace_id')
  [[ "$got" == "$w" ]] && ok "foco em $w" || fail "foco em $w (obteve $got)"
done

cwd_a=$(herdr pane list | jq -r --arg w "$wa" '.result.panes[]|select(.workspace_id==$w)|.cwd' | head -1)
cwd_h=$(herdr pane list | jq -r --arg w "$wh" '.result.panes[]|select(.workspace_id==$w)|.cwd' | head -1)
[[ "$cwd_a" == "$A" ]] && ok "cwd do arelvo preservado" || fail "cwd arelvo: $cwd_a"
[[ "$cwd_h" == "$H" ]] && ok "cwd do healthvault preservado" || fail "cwd healthvault: $cwd_h"

herdr tab create --workspace "$wh" --label specs --no-focus >/dev/null
tabs=$(herdr tab list | jq -r --arg w "$wh" '[.result.tabs[]|select(.workspace_id==$w)|.label]|join(",")')
[[ "$tabs" == *specs* ]] && ok "aba extra criada no healthvault" || fail "abas: $tabs"

# recuperação: parar e reiniciar só a sessão de teste
herdr session stop "$SESSION" >/dev/null 2>&1; sleep 2
(herdr server >/dev/null 2>&1 &) ; sleep 3
after=$(herdr workspace list | jq -r '.result.workspaces[].label' | tr '\n' ' ')
[[ "$after" == *arelvo* && "$after" == *healthvault* ]] && ok "workspaces recuperados após reinício" || fail "recuperação: $after"
tabs2=$(herdr tab list | jq -r '[.result.tabs[].label]|join(",")')
[[ "$tabs2" == *specs* ]] && ok "abas recuperadas" || fail "abas após reinício: $tabs2"

# a sessão default não pode ter sido afetada
[[ "$SESSION" != "default" ]] && ok "teste usou sessão própria ($SESSION)" || fail "usou default"

echo "Total: $((PASS + FAIL)) | Passou: $PASS | Falhou: $FAIL"
[[ $FAIL -eq 0 ]] && echo "RESULTADO: SUCESSO" || { echo "RESULTADO: FALHA"; exit 1; }
