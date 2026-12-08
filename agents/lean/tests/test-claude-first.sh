#!/usr/bin/env bash
# Testes locais da integração Claude-first. Sem chamadas a modelos: Codex e Grok
# são executáveis simulados, o JEV usa resposta simulada.
#   bash ~/dotfiles/agents/lean/tests/test-claude-first.sh
set -uo pipefail
L="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TD="$L/bin/team-delegate"
mkdir -p "$HOME/.cache"
W="$(mktemp -d "$HOME/.cache/claude-first-test.XXXXXX")"   # fora de /tmp: o sandbox do Grok libera /tmp
pass=0 fail=0
ok() { pass=$((pass+1)); printf '  ok   %s\n' "$1"; }
ko() { fail=$((fail+1)); printf '  FAIL %s\n' "$1"; [ -n "${2:-}" ] && printf '       %s\n' "$2"; }
check() { if eval "$2"; then ok "$1"; else ko "$1" "${3:-}"; fi; }

# ---------- mocks ----------
mkdir -p "$W/bin" "$W/grokhome"
cat > "$W/bin/codex" <<'EOF'
#!/usr/bin/env bash
if [ "${1:-}" = login ] && [ "${2:-}" = status ]; then
  [ -n "${MOCK_NOAUTH:-}" ] && { echo "Not logged in" >&2; exit 1; }
  echo "Logged in using ChatGPT"; exit 0
fi
printf '%s\n' "$@" > "$MOCK_LOG/codex.args"
env | grep -E '^(TEAM_DELEGATE_ACTIVE|OPENAI_API_KEY|OPENAI_BASE_URL)=' > "$MOCK_LOG/codex.env" || true
cat > "$MOCK_LOG/codex.stdin"
pwd > "$MOCK_LOG/codex.pwd"
echo "aviso do codex no stderr" >&2
case "${MOCK_BEHAVIOR:-}" in
  sleep) sleep 30;;
  fail) echo "erro interno simulado" >&2; exit 7;;
  unauthorized) echo "401 Unauthorized" >&2; exit 1;;
  gitadd) git add -A >/dev/null 2>&1;;
  recurse) "$TD_PATH" grok investigate --cwd . --task "x" >/dev/null 2>"$MOCK_LOG/recurse.err"; echo $? > "$MOCK_LOG/recurse.rc";;
esac
out=""; prev=""
for a in "$@"; do [ "$prev" = "-o" ] && out="$a"; prev="$a"; done
[ -n "$out" ] && printf 'RESULTADO CODEX\nREVIEW_RESULT: PASS\n' > "$out" || printf 'RESULTADO CODEX\nREVIEW_RESULT: PASS\n'
EOF
cat > "$W/bin/grok" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$@" > "$MOCK_LOG/grok.args"
env | grep -E '^(TEAM_DELEGATE_ACTIVE|XAI_API_KEY)=' > "$MOCK_LOG/grok.env" || true
case "${MOCK_BEHAVIOR:-}" in
  touch) echo x >> tracked.txt;;
esac
printf 'RESULTADO GROK\nREVIEW_RESULT: PASS\n'
EOF
chmod +x "$W/bin/codex" "$W/bin/grok"
echo '{}' > "$W/grokhome/auth.json"
export TEAM_CODEX_BIN="$W/bin/codex" TEAM_GROK_BIN="$W/bin/grok" GROK_HOME="$W/grokhome"
export MOCK_LOG="$W/log" TD_PATH="$TD"
mkdir -p "$MOCK_LOG"

newrepo() {
  local r; r="$(mktemp -d "$W/repo.XXXX")"
  git -C "$r" init -q
  echo base > "$r/tracked.txt"
  git -C "$r" add tracked.txt
  git -C "$r" -c user.email=t@t -c user.name=t commit -qm base
  echo mudanca >> "$r/tracked.txt"
  echo novo > "$r/novo.txt"
  printf '%s' "$r"
}
idx() { sha256sum "$1/.git/index" | cut -d' ' -f1; }

echo "== team-delegate: uso e compatibilidade de comandos"
R="$(newrepo)"; before="$(idx "$R")"
ln -s "$W/bin" "$R/untracked-directory-link"
untracked_before="$(git -C "$R" status --porcelain | wc -l)"
out="$("$TD" codex review --cwd "$R" --uncommitted 2>&1)"; rc=$?
check "codex review: exit 0" '[ $rc = 0 ]' "$out"
check "codex: config oficial (sem -p), flags globais antes do subcomando" '! grep -qx -- "-p" "$MOCK_LOG/codex.args" && [ "$(sed -n 1p "$MOCK_LOG/codex.args")" = "--disable" ]'
check "codex review: sandbox read-only" 'grep -A1 -x -- "-s" "$MOCK_LOG/codex.args" | grep -qx read-only'
check "codex review: exec permite contrato estruturado com diff e prompt" 'grep -qx exec "$MOCK_LOG/codex.args" && grep -q "changes.diff" "$MOCK_LOG/codex.stdin" && grep -q "REVIEW_RESULT" "$MOCK_LOG/codex.stdin"'
"$TD" codex review --cwd "$R" --uncommitted --task "foco em segurança" >/dev/null 2>&1
check "codex review com instruções: exec read-only sobre o diff" 'grep -qx exec "$MOCK_LOG/codex.args" && grep -A1 -x -- "-s" "$MOCK_LOG/codex.args" | grep -qx read-only && grep -q "changes.diff" "$MOCK_LOG/codex.stdin"'
check "codex: conectores apps e multi_agent desligados" 'grep -qx apps "$MOCK_LOG/codex.args" && grep -qx multi_agent "$MOCK_LOG/codex.args"'
check "codex: cwd do processo é o repo" '[ "$(cat "$MOCK_LOG/codex.pwd")" = "$(cd "$R" && pwd -P)" ]'
check "codex: contrato no stdin (regras fixas)" 'grep -q "Não delegue a outros agentes" "$MOCK_LOG/codex.stdin"'
RT="$(mktemp -d /tmp/claude-first-tmprepo.XXXXXX)"; git -C "$RT" init -q
"$TD" grok review --cwd "$RT" --task "qualquer revisão aqui" >/dev/null 2>&1; rc=$?
check "grok em modo leitura recusado em /tmp (sandbox do Grok libera /tmp): exit 6" '[ $rc = 6 ]'
check "codex: guarda de recursão exportada ao filho" 'grep -q "^TEAM_DELEGATE_ACTIVE=codex/review" "$MOCK_LOG/codex.env"'
check "codex: OPENAI_API_KEY não repassada (sem fallback pago)" '! OPENAI_API_KEY=sk-x "$TD" codex investigate --cwd "$R" --task "pesquisa ampla aqui" >/dev/null 2>&1 || ! grep -q OPENAI_API_KEY "$MOCK_LOG/codex.env"'
check "índice do Git inalterado após review" '[ "$(idx "$R")" = "$before" ]'
check "resultado impresso com estado do índice" 'printf "%s" "$out" | grep -q "índice Git: inalterado" && printf "%s" "$out" | grep -q "RESULTADO CODEX"'

"$TD" codex investigate --cwd "$R" --task "investigue o módulo de pagamentos" >/dev/null 2>&1
check "codex investigate: exec -s read-only -C" 'grep -qx exec "$MOCK_LOG/codex.args" && grep -A1 -x -- "-s" "$MOCK_LOG/codex.args" | grep -qx read-only && grep -qx -- "-C" "$MOCK_LOG/codex.args"'
"$TD" codex implement --cwd "$R" --task "implemente o endpoint de saúde" >/dev/null 2>&1
check "codex implement: -s workspace-write" 'grep -A1 -x -- "-s" "$MOCK_LOG/codex.args" | grep -qx workspace-write'
"$TD" codex review --cwd "$R" --base main >/dev/null 2>&1
check "codex review --base: diff gerado no prompt" 'grep -qx exec "$MOCK_LOG/codex.args" && grep -q "changes.diff" "$MOCK_LOG/codex.stdin"'

"$TD" grok review --cwd "$R" --uncommitted >/dev/null 2>&1
check "grok review: --sandbox team-review, sem sub-agentes, prompt-file" 'grep -A1 -x -- "--sandbox" "$MOCK_LOG/grok.args" | grep -qx team-review && grep -qx -- "--no-subagents" "$MOCK_LOG/grok.args" && grep -qx -- "--prompt-file" "$MOCK_LOG/grok.args"'
pf="$(grep -A1 -x -- "--prompt-file" "$MOCK_LOG/grok.args" | tail -1)"
check "grok review: diff gerado fora do repo e citado no prompt" 'grep -q "changes.diff" "$pf" && [ -s "$(dirname "$pf")/changes.diff" ] && case "$pf" in "$R"/*) false;; *) true;; esac'
check "grok review: índice inalterado (diff sem locks)" '[ "$(idx "$R")" = "$before" ]'
"$TD" grok implement --cwd "$R" --task "corrija o teste quebrado do parser" >/dev/null 2>&1
check "grok implement: team-write e deny de git commit/push" 'grep -A1 -x -- "--sandbox" "$MOCK_LOG/grok.args" | grep -qx team-write && grep -qx "Bash(git commit:\*)" "$MOCK_LOG/grok.args" && grep -qx "Bash(git push:\*)" "$MOCK_LOG/grok.args"'
check "grok: XAI_API_KEY não repassada" '! XAI_API_KEY=x "$TD" grok investigate --cwd "$R" --task "pesquisa ampla aqui" >/dev/null 2>&1 || ! grep -q XAI_API_KEY "$MOCK_LOG/grok.env"'

echo "== team-delegate: erros, timeout, auth, recursão, isolamento"
"$TD" codex review >/dev/null 2>&1; check "uso inválido: exit 2" '[ $? = 2 ]'
"$TD" codex investigate --cwd "$W/nao-existe" --task x >/dev/null 2>&1; check "cwd inexistente: exit 2" '[ $? = 2 ]'
"$TD" codex investigate --cwd "$R" --uncommitted --task x >/dev/null 2>&1; check "--uncommitted fora de review: exit 2" '[ $? = 2 ]'
MOCK_NOAUTH=1 "$TD" codex review --cwd "$R" --uncommitted >/dev/null 2>&1; check "codex sem login: exit 4" '[ $? = 4 ]'
GROK_HOME="$W/vazio" "$TD" grok investigate --cwd "$R" --task "investigar algo útil" >/dev/null 2>&1; check "grok sem login: exit 4" '[ $? = 4 ]'
TEAM_CODEX_BIN="$W/nao-existe" "$TD" codex review --cwd "$R" --uncommitted >/dev/null 2>&1; check "CLI ausente: exit 5" '[ $? = 5 ]'
TEAM_DELEGATE_ACTIVE=codex/implement "$TD" grok investigate --cwd "$R" --task "qualquer coisa aqui" >/dev/null 2>&1; check "recursão direta recusada: exit 3" '[ $? = 3 ]'
MOCK_BEHAVIOR=recurse "$TD" codex investigate --cwd "$R" --task "tarefa que tenta delegar" >/dev/null 2>&1
check "especialista tentando delegar é recusado (exit 3)" '[ "$(cat "$MOCK_LOG/recurse.rc")" = 3 ]'
t0=$(date +%s); out="$(MOCK_BEHAVIOR=sleep "$TD" codex investigate --cwd "$R" --task "tarefa lenta demais" --timeout 2 2>&1)"; rc=$?; t1=$(date +%s)
check "timeout: exit 124 em ~2s" '[ $rc = 124 ] && [ $((t1-t0)) -lt 15 ]' "rc=$rc $out"
out="$(MOCK_BEHAVIOR=fail "$TD" codex investigate --cwd "$R" --task "tarefa que falha" 2>&1)"; rc=$?
check "falha do CLI: exit propagado e stderr preservado" '[ $rc = 7 ] && printf "%s" "$out" | grep -q "erro interno simulado"'
out="$(MOCK_BEHAVIOR=unauthorized "$TD" codex investigate --cwd "$R" --task "tarefa sem auth" 2>&1)"
check "401 do CLI vira diagnóstico de login" 'printf "%s" "$out" | grep -q "falta de autenticação"'
R2="$(newrepo)"; MOCK_BEHAVIOR=gitadd "$TD" codex review --cwd "$R2" --uncommitted >/dev/null 2>&1; rc=$?
check "índice alterado pelo especialista é detectado: exit 6" '[ $rc = 6 ]'
R3="$(newrepo)"; MOCK_BEHAVIOR=touch "$TD" grok review --cwd "$R3" --uncommitted >/dev/null 2>&1; rc=$?
check "escrita em modo leitura é detectada: exit 6" '[ $rc = 6 ]'
R4="$(newrepo)"; ( MOCK_BEHAVIOR=sleep "$TD" codex investigate --cwd "$R4" --task "tarefa a cancelar" --timeout 60 >/dev/null 2>&1; echo $? > "$W/cancel.rc" ) &
sp=$!; for _ in $(seq 1 50); do [ -s "$MOCK_LOG/codex.pwd" ] && pgrep -f "$W/bin/codex" >/dev/null && break; sleep 0.1; done
pkill -TERM -f "bash $TD codex investigate --cwd $R4" 2>/dev/null || pkill -TERM -f "team-delegate codex investigate --cwd $R4"
wait $sp 2>/dev/null
check "cancelamento: exit 130" '[ "$(cat "$W/cancel.rc" 2>/dev/null)" = 130 ]'
check "temporários fora do repo (nenhum arquivo novo no repo)" '[ "$(git -C "$R" status --porcelain | wc -l)" = "$untracked_before" ]'

echo "== JEV: testes originais e paridade"
( cd "$L/../.." && node --test agents/pi/tests/jev-skill-router.test.mjs >"$W/jev-orig.log" 2>&1 ); rc=$?
check "testes originais do JEV (15) passam" '[ $rc = 0 ] && grep -q "^ℹ pass 15" "$W/jev-orig.log"'
( cd "$L/../.." && node --test agents/lean/tests/jev-consult-parity.test.mjs >"$W/jev-parity.log" 2>&1 ); rc=$?
check "paridade Pi × jev-consult e mapeamento" '[ $rc = 0 ]' "$(grep -E "✖|not ok" "$W/jev-parity.log" | head -5)"
( cd "$L/../.." && node --test agents/lean/tests/decision-layer.test.mjs agents/lean/tests/contracts-guards.test.mjs >"$W/jev-layer.log" 2>&1 ); rc=$?
check "camada de decisão JEV (OFF/SHADOW/ACTIVE, timeout, fallback, kill switch)" '[ $rc = 0 ]' "$(grep -E "✖|not ok" "$W/jev-layer.log" | head -5)"

echo "== Configuração consolidada e conflitos"
SK="$L/claude/skills"
check "template enxuto de settings do Claude existe" '[ -f "$L/claude/settings.json" ]'
check "hooks do Claude: somente herdr-agent-state e jev-decide" 'jq -e "[.hooks[][].hooks[].command]|all(test(\"herdr-agent-state.sh|jev-decide\"))" "$L/claude/settings.json" >/dev/null'
check "hooks do Claude: JEV em todos os eventos de decisão" '[ "$(jq -r "[.hooks|to_entries[]|select(.value[].hooks[].command|test(\"jev-decide.*hook\"))|.key]|sort|join(\",\")" "$L/claude/settings.json")" = "PostToolUse,PostToolUseFailure,PreToolUse,SessionStart,Stop,UserPromptSubmit" ]'
check "skills: fonte única válida (skills-check) e links nos três runtimes" 'skills-check >/dev/null'
check "Codex: hooks do JEV com trust persistido (hooks.state)" '[ "$(grep -c "trusted_hash" "$HOME/.codex/config.toml")" -ge 5 ] && grep -q "jev-decide.*hook" "$HOME/.codex/hooks.json"'
check "sem skip-permissions como padrão; conectores claude.ai desligados" '! jq -e ".permissions.defaultMode==\"bypassPermissions\"" "$L/claude/settings.json" >/dev/null && jq -e ".env.ENABLE_CLAUDEAI_MCP_SERVERS==\"false\"" "$L/claude/settings.json" >/dev/null'
check "catálogo de skills = ~/.claude/skills (exceto synced)" '[ "$(ls "$HOME/.claude/skills" | grep -v "^synced$" | sort | tr "\n" " ")" = "animate codex diagnosing-bugs emil-design-eng graph-investigation grok impeccable jev open-code-review-delegate playwright-cli sdd tdd team " ]'
check "skills válidas (claude plugin validate)" 'claude plugin validate "$SK" >/dev/null 2>&1'
names="$(for f in "$SK"/*/SKILL.md; do sed -n "s/^name: *//p" "$f" | head -1; done)"
check "nomes de skills exclusivos únicos e = diretório" '[ "$(printf "%s\n" "$names" | sort | uniq -d | wc -l)" = 0 ] && for s in team codex grok jev; do grep -qx "name: $s" "$SK/$s/SKILL.md" || exit 1; done'
check "skill Open Code Review Delegate está na fonte compartilhada" 'grep -qx "name: open-code-review-delegate" "$L/../skills/open-code-review-delegate/SKILL.md"'
check "binários sem conflito de nome no PATH; sem lançadores -lean" '[ "$(type -a team-delegate 2>/dev/null | wc -l)" -le 1 ] && [ "$(type -a jev-consult 2>/dev/null | wc -l)" -le 1 ] && ! command -v claude-lean codex-lean pi-lean >/dev/null 2>&1'
check "Codex oficial enxuto (sem perfil paralelo, sem MCP)" '"$HOME/.local/bin/codex" debug prompt-input x 2>/dev/null | grep -q "sandbox_mode\` is \`workspace-write" && [ ! -e "$HOME/.codex/lean.config.toml" ]'
check "Pi padrão = agent-lean; histórico compartilhado" 'zsh -c "[ \"\$PI_CODING_AGENT_DIR\" = \"$HOME/.pi/agent-lean\" ]" && [ "$(readlink "$HOME/.pi/agent-lean/sessions")" = "$HOME/.pi/agent/sessions" ]'
check "JEV: mesmo núcleo e config do Pi" 'grep -q "from \"../../pi/extensions/jev-skill-router.shadow.ts\"" "$L/jev/jev-consult.ts" && grep -q "PI_CODING_AGENT_DIR=\"\$HOME/.pi/agent\"" "$L/bin/jev-consult" && [ -f "$HOME/.pi/agent/extensions/jev-skill-router.config.json" ]'
check "herdr-projects removido dos plugins e config; herdr-delegate disponível" '! herdr plugin list 2>/dev/null | grep -q "herdr-projects" && ! grep -q "herdr-projects" "$HOME/dotfiles/terminal/herdr/config.toml" && ! grep -q "herdr-projects" "$HOME/dotfiles/terminal/herdr/plugins.sh" && herdr-delegate --help >/dev/null 2>&1'

printf '\n%d ok, %d falhas. Artefatos: %s\n' "$pass" "$fail" "$W"
[ "$fail" = 0 ]
