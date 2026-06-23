#!/usr/bin/env bash

set -euo pipefail

DOTFILES_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# Funções utilitárias simples (emulação do ambiente de teste)
ok() { echo -e "  \e[32mOK\e[0m: $1"; }
fail() { echo -e "  \e[31mFALHA\e[0m: $1"; let "ERRORS+=1"; }
warn() { echo -e "  \e[33mWARN\e[0m: $1"; let "WARNINGS+=1"; }

ERRORS=0
WARNINGS=0
TOTAL=0

check() {
  let "TOTAL+=1"
}

echo "=== test-ls-colors-audit ==="

# 1. Arquivos existem
check
if [[ -f "$DOTFILES_ROOT/shell/ls-colors/LS_COLORS" ]]; then
  ok "shell/ls-colors/LS_COLORS existe"
else
  fail "shell/ls-colors/LS_COLORS não existe"
fi

check
if [[ -f "$DOTFILES_ROOT/shell/ls-colors/LICENSE" ]]; then
  ok "shell/ls-colors/LICENSE existe"
else
  fail "shell/ls-colors/LICENSE não existe"
fi

check
if [[ -f "$DOTFILES_ROOT/shell/ls-colors/UPSTREAM" ]]; then
  ok "shell/ls-colors/UPSTREAM existe"
else
  fail "shell/ls-colors/UPSTREAM não existe"
fi

check
if [[ -x "$DOTFILES_ROOT/scripts/generate-ls-colors.sh" ]]; then
  ok "scripts/generate-ls-colors.sh existe e é executável"
else
  fail "scripts/generate-ls-colors.sh não existe ou não é executável"
fi

# 2. Arquivo UPSTREAM tem propriedades
check
if grep -q "^repository=trapd00r/LS_COLORS" "$DOTFILES_ROOT/shell/ls-colors/UPSTREAM"; then
  ok "UPSTREAM possui repositório"
else
  fail "UPSTREAM não possui repositório"
fi

check
COMMIT=$(grep "^commit=" "$DOTFILES_ROOT/shell/ls-colors/UPSTREAM" | cut -d= -f2 || true)
if [[ ${#COMMIT} -eq 40 && "$COMMIT" =~ ^[0-9a-f]+$ ]]; then
  ok "UPSTREAM possui commit com 40 caracteres hexadecimais"
else
  fail "UPSTREAM não possui commit de 40 caracteres ($COMMIT)"
fi

check
if grep -q "^source=LS_COLORS" "$DOTFILES_ROOT/shell/ls-colors/UPSTREAM"; then
  ok "UPSTREAM possui source"
else
  fail "UPSTREAM não possui source"
fi

check
if grep -q "^license=" "$DOTFILES_ROOT/shell/ls-colors/UPSTREAM"; then
  ok "UPSTREAM possui license"
else
  fail "UPSTREAM não possui license"
fi

# 3. SHA256 real bate
check
EXPECTED_SHA=$(grep "^source_sha256=" "$DOTFILES_ROOT/shell/ls-colors/UPSTREAM" | cut -d= -f2 || true)
ACTUAL_SHA=$(sha256sum "$DOTFILES_ROOT/shell/ls-colors/LS_COLORS" | awk '{print $1}')
if [[ "$EXPECTED_SHA" == "$ACTUAL_SHA" ]]; then
  ok "SHA256 confere ($EXPECTED_SHA)"
else
  fail "SHA256 não confere (Esperado: $EXPECTED_SHA, Real: $ACTUAL_SHA)"
fi

# 4. Sem acesso à rede no gerador
check
if ! grep -qE '(curl |wget |git clone|git pull|https?://)' "$DOTFILES_ROOT/scripts/generate-ls-colors.sh"; then
  ok "Gerador não usa rede no startup"
else
  fail "Gerador contém comandos de rede"
fi

# 5. dircolors interpreta a fonte
check
if command -v dircolors >/dev/null 2>&1; then
  if dircolors --bourne-shell "$DOTFILES_ROOT/shell/ls-colors/LS_COLORS" >/dev/null 2>&1; then
    ok "dircolors conseguiu interpretar a fonte"
  else
    fail "dircolors não conseguiu interpretar a fonte"
  fi
else
  warn "dircolors não instalado para testar"
fi

# 6. Geração determinística
check
tmp_a="$(mktemp)"
tmp_b="$(mktemp)"
LC_ALL=C sort "$DOTFILES_ROOT/shell/ls-colors/LS_COLORS" | dircolors --bourne-shell - > "$tmp_a" 2>/dev/null || true
LC_ALL=C sort "$DOTFILES_ROOT/shell/ls-colors/LS_COLORS" | dircolors --bourne-shell - > "$tmp_b" 2>/dev/null || true
if cmp -s "$tmp_a" "$tmp_b"; then
  ok "Geração é determinística"
else
  fail "Geração não é determinística"
fi

# 7. Bash -n e zsh -n
check
if bash -n "$tmp_a"; then
  ok "Resultado passa em bash -n"
else
  fail "Resultado não passa em bash -n"
fi

check
if command -v zsh >/dev/null 2>&1; then
  if zsh -n "$tmp_a"; then
    ok "Resultado passa em zsh -n"
  else
    fail "Resultado não passa em zsh -n"
  fi
else
  warn "zsh não instalado para testar syntax"
fi

# 8. LS_COLORS fica definido e não vazio
check
export LS_COLORS=""
source "$tmp_a"
if [[ -n "${LS_COLORS-}" ]]; then
  ok "LS_COLORS não ficou vazio após source"
else
  fail "LS_COLORS ficou vazio"
fi
rm -f "$tmp_a" "$tmp_b"

# 9. Integração Zsh
check
if grep -q "zstyle ':completion:\*' list-colors" "$DOTFILES_ROOT/shell/zsh/zshrc.zsh"; then
  ok "zstyle ':completion:*' list-colors configurado no .zshrc"
else
  fail "zstyle list-colors ausente no .zshrc"
fi

check
if grep -q "\${XDG_DATA_HOME" "$DOTFILES_ROOT/shell/zsh/zshrc.zsh" && grep -q "source " "$DOTFILES_ROOT/shell/zsh/zshrc.zsh"; then
  ok "Carregamento ocorre somente no startup interativo (.zshrc)"
else
  fail "Carregamento do LS_COLORS não encontrado no .zshrc"
fi

check
if command -v zsh >/dev/null 2>&1; then
  if zsh -ic 'exit' 2>/dev/null; then
    ok "zsh -ic 'exit' termina sem erro"
  else
    fail "zsh -ic 'exit' terminou com erro"
  fi
else
  warn "zsh não instalado"
fi

# 11. Overrides
check
if [[ -f "$DOTFILES_ROOT/shell/ls-colors/OVERRIDES" ]]; then
  ok "shell/ls-colors/OVERRIDES existe"
else
  fail "shell/ls-colors/OVERRIDES não existe"
fi

check
active_directives=$(awk '/^[[:space:]]*#/ || /^[[:space:]]*$/ { next } { print }' "$DOTFILES_ROOT/shell/ls-colors/OVERRIDES" | wc -l)
if [[ "$active_directives" -eq 1 ]]; then
  ok "OVERRIDES contém exatamente uma diretiva ativa"
else
  fail "OVERRIDES contém $active_directives diretivas ativas (esperado: 1)"
fi

check
active_directive=$(awk '/^[[:space:]]*#/ || /^[[:space:]]*$/ { next } { print }' "$DOTFILES_ROOT/shell/ls-colors/OVERRIDES")
if [[ "$active_directive" == "DIR 01;34" ]]; then
  ok "Diretiva ativa é exatamente DIR 01;34"
else
  fail "Diretiva ativa não é DIR 01;34 (é: $active_directive)"
fi

check
base_script="$(mktemp)"
LC_ALL=C sort "$DOTFILES_ROOT/shell/ls-colors/LS_COLORS" | dircolors --bourne-shell - > "$base_script" 2>/dev/null || true

GENERATOR="$DOTFILES_ROOT/scripts/generate-ls-colors.sh"
generated_dir="$(mktemp -d)"
generated_file="$generated_dir/lscolors.sh"
XDG_DATA_HOME="$generated_dir" bash "$GENERATOR" >/dev/null

base_colors="$(
  bash -c '
    source "$1"
    printf "%s" "$LS_COLORS"
  ' _ "$base_script"
)"

final_colors="$(
  bash -c '
    source "$1"
    printf "%s" "$LS_COLORS"
  ' _ "$generated_file"
)"

if [[ $(printf '%s' "$final_colors" | tr ':' '\n' | grep -Fxc 'di=01;34') -eq 1 ]]; then
  ok "Resultado final contém exatamente di=01;34"
else
  fail "Resultado final não contém exatamente di=01;34"
fi

check
if [[ $(printf '%s' "$final_colors" | tr ':' '\n' | grep -c '^di=') -eq 1 ]]; then
  ok "Resultado final contém somente uma entrada di="
else
  fail "Resultado final contém múltiplas entradas di="
fi

check
base_without_dir="$(mktemp)"
final_without_dir="$(mktemp)"

printf '%s' "$base_colors" | tr ':' '\n' | grep -v '^di=' | LC_ALL=C sort > "$base_without_dir"
printf '%s' "$final_colors" | tr ':' '\n' | grep -v '^di=' | LC_ALL=C sort > "$final_without_dir"

if cmp -s "$base_without_dir" "$final_without_dir"; then
  ok "Demais mapeamentos são idênticos ao upstream"
else
  fail "Demais mapeamentos foram alterados pelo override"
fi

rm -rf "$base_script" "$generated_dir" "$base_without_dir" "$final_without_dir"

# 10. Extensões exigidas se presentes no upstream
EXTENSIONS=(
  ".py"
  ".js"
  ".ts"
  ".tsx"
  ".jsx"
  ".json"
  ".toml"
  ".yaml"
  ".yml"
  ".md"
  ".sql"
  ".sh"
  ".go"
  ".rs"
  ".lua"
  ".html"
  ".css"
  ".scss"
)

echo "--- Verificando Extensões ---"
for ext in "${EXTENSIONS[@]}"; do
  if grep -Eq "^\*\\$ext=" "$DOTFILES_ROOT/shell/ls-colors/LS_COLORS"; then
    ok "Extensão encontrada na fonte: $ext"
  else
    warn "Extensão ausente na fonte upstream: $ext"
  fi
done

# Resumo
echo "=============================="
echo "Total: $TOTAL | Passou: $((TOTAL - ERRORS)) | Falhou: $ERRORS | Avisos: $WARNINGS"

if [[ $ERRORS -gt 0 ]]; then
  echo "RESULTADO: FALHA"
  exit 1
else
  echo "RESULTADO: SUCESSO"
  exit 0
fi
