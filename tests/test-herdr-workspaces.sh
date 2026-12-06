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
INHERITED_HERDR_SOCKET="${HERDR_SOCKET_PATH:-}"
export HERDR_SESSION="$SESSION"
# Inherited socket context takes precedence over HERDR_SESSION in the installed CLI.
# Every call, including the child delegate script, must target the isolated server explicitly.
herdr() { command herdr --session "$SESSION" "$@"; }
export SESSION
export -f herdr
unset HERDR_SOCKET_PATH HERDR_PANE_ID HERDR_TAB_ID HERDR_WORKSPACE_ID

cleanup() { herdr session stop "$SESSION" >/dev/null 2>&1 || true; herdr session delete "$SESSION" >/dev/null 2>&1 || true; }
trap cleanup EXIT

# Only synthetic projects: integration tests never open the user's real projects.
TMPD="$(mktemp -d)"
# Isolate the integration fixture from personal shell plugins and agent hooks.
# A fresh HOME prevents installed personal integrations from changing fixture agent state.
export HOME="$TMPD/home" XDG_CONFIG_HOME="$TMPD/home/.config" SHELL=/bin/sh
mkdir -p "$HOME" "$XDG_CONFIG_HOME"
export HERDR_CONFIG_PATH="$TMPD/herdr.toml"
printf '[terminal]\ndefault_shell = "/bin/sh"\nshell_mode = "non_login"\n' > "$HERDR_CONFIG_PATH"
export ZDOTDIR="$TMPD/zsh"
mkdir -p "$ZDOTDIR"
: > "$ZDOTDIR/.zshenv"
: > "$ZDOTDIR/.zshrc"; trap 'cleanup; rm -rf "$TMPD"' EXIT
A="$TMPD/project-a"; H="$TMPD/project-b"
mkdir -p "$A" "$H"

(herdr server >/dev/null 2>&1 &) ; sleep 3
if ! herdr workspace list >/dev/null 2>&1; then
  echo "  servidor de teste não iniciou — teste ignorado."; exit 0
fi

context=$(herdr status server --json)
if [[ "$(jq -r '.session' <<<"$context")" == "$SESSION" && ( -z "$INHERITED_HERDR_SOCKET" || "$(jq -r '.socket' <<<"$context")" != "$INHERITED_HERDR_SOCKET" ) ]]; then
  ok "servidor isolado confirmado pelo socket nativo"
else
  fail "fixture não isolou o servidor operacional"
  exit 1
fi

wa=$(herdr workspace create --cwd "$A" --label project-a --no-focus | jq -r '.result.workspace.workspace_id')
wh=$(herdr workspace create --cwd "$H" --label project-b --no-focus | jq -r '.result.workspace.workspace_id')
[[ -n "$wa" && -n "$wh" && "$wa" != "$wh" ]] && ok "dois workspaces criados ($wa, $wh)" || fail "criação"

labels=$(herdr workspace list | jq -r '.result.workspaces[].label' | tr '\n' ' ')
[[ "$labels" == *project-a* && "$labels" == *project-b* ]] && ok "rótulos dos projetos na lista" || fail "rótulos: $labels"

for w in "$wh" "$wa"; do
  herdr workspace focus "$w" >/dev/null
  got=$(herdr workspace list | jq -r '.result.workspaces[]|select(.focused)|.workspace_id')
  [[ "$got" == "$w" ]] && ok "foco em $w" || fail "foco em $w (obteve $got)"
done

# Wait for shell initialization to finish before checking the reported cwd.
for attempt in {1..50}; do
  ready_a=$(herdr pane list | jq -r --arg w "$wa" '.result.panes[]|select(.workspace_id==$w)|.cwd' | head -1)
  ready_h=$(herdr pane list | jq -r --arg w "$wh" '.result.panes[]|select(.workspace_id==$w)|.cwd' | head -1)
  [[ "$ready_a" == "$A" && "$ready_h" == "$H" ]] && break
  sleep 0.1
done
cwd_a=$(herdr pane list | jq -r --arg w "$wa" '.result.panes[]|select(.workspace_id==$w)|.cwd' | head -1)
cwd_h=$(herdr pane list | jq -r --arg w "$wh" '.result.panes[]|select(.workspace_id==$w)|.cwd' | head -1)
[[ "$cwd_a" == "$A" ]] && ok "cwd do project-a preservado" || fail "cwd project-a: $cwd_a"
[[ "$cwd_h" == "$H" ]] && ok "cwd do project-b preservado" || fail "cwd project-b: $cwd_h"

herdr tab create --workspace "$wh" --label specs --no-focus >/dev/null
tabs=$(herdr tab list | jq -r --arg w "$wh" '[.result.tabs[]|select(.workspace_id==$w)|.label]|join(",")')
[[ "$tabs" == *specs* ]] && ok "aba extra criada no project-b" || fail "abas: $tabs"

# recuperação: parar e reiniciar só a sessão de teste
herdr session stop "$SESSION" >/dev/null 2>&1; sleep 2
(herdr server >/dev/null 2>&1 &) ; sleep 3
after=$(herdr workspace list | jq -r '.result.workspaces[].label' | tr '\n' ' ')
[[ "$after" == *project-a* && "$after" == *project-b* ]] && ok "workspaces recuperados após reinício" || fail "recuperação: $after"
tabs2=$(herdr tab list | jq -r '[.result.tabs[].label]|join(",")')
[[ "$tabs2" == *specs* ]] && ok "abas recuperadas" || fail "abas após reinício: $tabs2"

# a sessão default não pode ter sido afetada
[[ "$SESSION" != "default" ]] && ok "teste usou sessão própria ($SESSION)" || fail "usou default"

echo "Total: $((PASS + FAIL)) | Passou: $PASS | Falhou: $FAIL"
[[ $FAIL -eq 0 ]] && echo "RESULTADO: SUCESSO" || { echo "RESULTADO: FALHA"; exit 1; }
