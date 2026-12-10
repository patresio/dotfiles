#!/usr/bin/env bash
# scripts/herdr-delegate em sessão herdr nomeada e própria, com repo git
# temporário. Cobre criação/reuso de worktree, reserva de pane e recusa de
# duplicados. Não inicia agentes reais: o agente "vivo" é simulado com
# `pane report-agent` só dentro da sessão de teste.
set -uo pipefail

PASS=0; FAIL=0
ok()   { echo "  OK: $1"; PASS=$((PASS + 1)); }
fail() { echo "  FALHA: $1"; FAIL=$((FAIL + 1)); }

echo "=== test-herdr-delegate ==="
if ! command -v herdr >/dev/null 2>&1 || ! command -v jq >/dev/null 2>&1; then
  echo "  herdr ou jq ausente — teste ignorado."; exit 0
fi

DELEGATE="$(cd "$(dirname "$0")/.." && pwd)/scripts/herdr-delegate"
SESSION="dotfiles-delegate-test-$$"
INHERITED_HERDR_SOCKET="${HERDR_SOCKET_PATH:-}"
export HERDR_SESSION="$SESSION"
# Inherited socket context takes precedence over HERDR_SESSION in the installed CLI.
# Every call, including the child delegate script, must target the isolated server explicitly.
herdr() { command herdr --session "$SESSION" "$@"; }
export SESSION
export -f herdr
unset HERDR_SOCKET_PATH HERDR_PANE_ID HERDR_TAB_ID HERDR_WORKSPACE_ID

TMPD="$(mktemp -d)"
export HERDR_DELEGATE_ROOT="$TMPD/wt"
# A integração testa worktrees/panes, sem carregar plugins, segredos ou rede do shell pessoal.
cat > "$TMPD/test-shell" <<'EOF'
#!/bin/sh
exec /bin/bash --noprofile --norc -i
EOF
chmod +x "$TMPD/test-shell"
export HERDR_CONFIG_PATH="$TMPD/herdr.toml"
cat > "$HERDR_CONFIG_PATH" <<EOF
[terminal]
default_shell = "$TMPD/test-shell"
shell_mode = "non_login"
EOF
cleanup() {
  herdr session stop "$SESSION" >/dev/null 2>&1 || true
  herdr session delete "$SESSION" >/dev/null 2>&1 || true
  rm -rf "$TMPD"
}
trap cleanup EXIT

REPO="$TMPD/demo"
git init -q -b main "$REPO"
git -C "$REPO" -c user.name=t -c user.email=t@t commit -q --allow-empty -m init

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

home_ws=$(herdr workspace create --cwd "$REPO" --label demo --focus | jq -r '.result.workspace.workspace_id')

# 1. Sem --create, branch inexistente é recusada
"$DELEGATE" --repo "$REPO" --branch feat/x --prepare-only >/dev/null 2>&1
[[ $? -eq 3 ]] && ok "sem --create não cria worktree" || fail "deveria sair com 3"
[[ ! -d "$HERDR_DELEGATE_ROOT/demo/feat/x" ]] && ok "nada criado no disco" || fail "worktree criada sem autorização"

# 2. Com --create: worktree no caminho padrão, pane raiz na worktree
out=$("$DELEGATE" --repo "$REPO" --branch feat/x --create --prepare-only 2>&1)
ws=$(jq -r '.workspace_id' <<<"$out"); pane=$(jq -r '.pane_id' <<<"$out")
[[ "$(jq -r '.worktree' <<<"$out")" == created ]] && ok "worktree criada" || fail "criação: $out"
[[ -d "$HERDR_DELEGATE_ROOT/demo/feat/x" ]] && ok "worktree em \$HERDR_DELEGATE_ROOT/<repo>/<branch>" || fail "caminho da worktree"
cwd=$(herdr pane get "$pane" | jq -r '.result.pane.cwd')
[[ "$cwd" == "$HERDR_DELEGATE_ROOT/demo/feat/x" ]] && ok "pane $pane no diretório da worktree" || fail "cwd: $cwd"
focused=$(herdr workspace list | jq -r '.result.workspaces[]|select(.focused)|.workspace_id')
[[ "$focused" == "$home_ws" ]] && ok "foco ficou no coordenador ($home_ws)" || fail "foco foi para $focused"

# 3. Reuso: mesmo workspace, nenhuma worktree/workspace novo, aba nova
n_ws=$(herdr workspace list | jq '.result.workspaces|length')
out2=$("$DELEGATE" --repo "$REPO" --branch feat/x --name pi-segundo --prepare-only 2>&1)
[[ "$(jq -r '.worktree' <<<"$out2")" == reused ]] && ok "worktree reutilizada" || fail "reuso: $out2"
[[ "$(jq -r '.workspace_id' <<<"$out2")" == "$ws" ]] && ok "mesmo workspace ($ws)" || fail "workspace mudou"
[[ "$(herdr workspace list | jq '.result.workspaces|length')" == "$n_ws" ]] && ok "nenhum workspace extra" || fail "workspace duplicado"
pane2=$(jq -r '.pane_id' <<<"$out2")
[[ "$pane2" != "$pane" ]] && ok "workspace aberto ganha pane própria ($pane2)" || fail "reusou pane $pane"
labels=$(herdr tab list --workspace "$ws" | jq -r '[.result.tabs[].label]|join(",")')
[[ "$labels" == *pi-segundo* ]] && ok "aba nomeada pelo worker" || fail "abas: $labels"

# 4. Worker com nome já vivo é recusado, sem tocar na pane dele
herdr pane report-agent "$pane" --source test --agent pi --state working >/dev/null
herdr agent rename "$pane" pi-x >/dev/null
"$DELEGATE" --repo "$REPO" --branch feat/x --name pi-x --task "oi" >/dev/null 2>&1
[[ $? -eq 3 ]] && ok "nome vivo recusado (sem duplicado)" || fail "duplicado não recusado"
[[ "$(herdr agent get pi-x | jq -r '.result.agent.pane_id')" == "$pane" ]] && ok "agente original intacto" || fail "agente original mudou"

# 5b. Lock de escritor por worktree (agents/workspace/bin/worktree-lock é a fonte única)
LOCK="$(cd "$(dirname "$0")/.." && pwd)/agents/workspace/bin/worktree-lock"
if command -v node >/dev/null 2>&1 && [[ -x "$LOCK" ]]; then
  export WORKSPACE_LOCK_DIR="$TMPD/locks"
  export WORKSPACE_LOCK_AGENTS='{"result":{"agents":[{"name":"dono","cwd":"x","agent_status":"working"}]}}'
  WT="$HERDR_DELEGATE_ROOT/demo/feat/x"
  "$LOCK" acquire --worktree "$WT" --owner dono --kind pi >/dev/null
  before=$(herdr agent list | jq '.result.agents|length')
  msg=$("$DELEGATE" --repo "$REPO" --branch feat/x --name pi-intruso --task "oi" 2>&1); rc=$?
  [[ $rc -eq 3 && "$msg" == *"worktree ocupada por outro escritor (dono)"* ]] && ok "segundo escritor na mesma worktree recusado (3)" || fail "lock não recusou: rc=$rc $msg"
  [[ "$(herdr agent list | jq '.result.agents|length')" == "$before" ]] && ok "recusa não cria agente" || fail "agente criado apesar do lock"
  "$DELEGATE" --repo "$REPO" --branch feat/x --name pi-leitor --read-only --prepare-only >/dev/null 2>&1 \
    && ok "--prepare-only/--read-only não travam" || fail "prepare-only bloqueado"
  "$LOCK" release --worktree "$WT" --owner dono >/dev/null
  "$DELEGATE" --repo "$REPO" --branch feat/falha --create --base ref-que-nao-existe --name pi-falha --task "oi" >/dev/null 2>&1
  [[ $? -ne 0 && "$("$LOCK" list)" == "[]" ]] && ok "falha de delegação libera o lock" || fail "lock residual após falha: $("$LOCK" list)"
  unset WORKSPACE_LOCK_DIR WORKSPACE_LOCK_AGENTS
else
  echo "  node ou worktree-lock ausente — casos de lock ignorados."
fi

# 5. Nada foi fechado
herdr pane get "$pane" >/dev/null 2>&1 && herdr pane get "$pane2" >/dev/null 2>&1 \
  && ok "panes preservadas" || fail "pane fechada"
git -C "$REPO" worktree list | grep -q "feat/x" && ok "worktree preservada" || fail "worktree removida"

echo "Total: $((PASS + FAIL)) | Passou: $PASS | Falhou: $FAIL"
[[ $FAIL -eq 0 ]] && echo "RESULTADO: SUCESSO" || { echo "RESULTADO: FALHA"; exit 1; }
