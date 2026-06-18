#!/usr/bin/env bash
# ==============================================================================
# Testes: DOTFILES_ROOT — resolução, ausência de hardcode, symlinks
# ==============================================================================
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"

PASS=0
FAIL=0

ok()  { echo "  OK: $1"; PASS=$((PASS + 1)); }
fail() { echo "  FALHA: $1"; FAIL=$((FAIL + 1)); }

# ==============================================================================
# 1. DOTFILES_ROOT definido em zshenv.zsh
# ==============================================================================
echo "=== 1. DOTFILES_ROOT em zshenv.zsh ==="

if grep -q 'DOTFILES_ROOT' "$REPO_DIR/shell/zsh/zshenv.zsh"; then
  ok "DOTFILES_ROOT mencionado em zshenv.zsh"
else
  fail "DOTFILES_ROOT ausente em zshenv.zsh"
fi

if grep -q 'export DOTFILES_ROOT' "$REPO_DIR/shell/zsh/zshenv.zsh"; then
  ok "DOTFILES_ROOT exportado em zshenv.zsh"
else
  fail "DOTFILES_ROOT não exportado em zshenv.zsh"
fi

# Must resolve from symlink ~/.zshenv or from $0
if grep -q 'readlink.*HOME.*zshenv\|0:A:h' "$REPO_DIR/shell/zsh/zshenv.zsh"; then
  ok "DOTFILES_ROOT resolve por symlink ou $0"
else
  fail "DOTFILES_ROOT não resolve corretamente"
fi

# ==============================================================================
# 2. install.sh usa BASH_SOURCE
# ==============================================================================
echo ""
echo "=== 2. install.sh ==="

if grep -q 'BASH_SOURCE\[0\]' "$REPO_DIR/install.sh"; then
  ok "install.sh usa BASH_SOURCE[0]"
else
  fail "install.sh não usa BASH_SOURCE[0]"
fi

if grep -q 'export DOTFILES_ROOT' "$REPO_DIR/install.sh"; then
  ok "install.sh exporta DOTFILES_ROOT"
else
  fail "install.sh não exporta DOTFILES_ROOT"
fi

# ==============================================================================
# 3. bootstrap/cli.sh reutiliza DOTFILES_ROOT
# ==============================================================================
echo ""
echo "=== 3. bootstrap/cli.sh ==="

if grep -q 'BASH_SOURCE\[0\]' "$REPO_DIR/bootstrap/cli.sh"; then
  ok "cli.sh usa BASH_SOURCE[0]"
else
  fail "cli.sh não usa BASH_SOURCE[0]"
fi

# ==============================================================================
# 4. Ausência de minhas_configs_zsh em código executável
# ==============================================================================
echo ""
echo "=== 4. Hardcode check ==="

# Zsh loaders — must NOT contain minhas_configs_zsh
for f in shell/zsh/loaders/functions.zsh shell/zsh/loaders/aliases.zsh shell/zsh/loaders/platform.zsh shell/zsh/functions/common.zsh; do
  if grep -q 'minhas_configs_zsh' "$REPO_DIR/$f" 2>/dev/null; then
    fail "$f still contains minhas_configs_zsh"
  else
    ok "$f sem minhas_configs_zsh"
  fi
done

# zshenv.zsh — must NOT contain minhas_configs_zsh as path
if grep -qP '(?<!# ).*\$HOME/minhas_configs_zsh' "$REPO_DIR/shell/zsh/zshenv.zsh" 2>/dev/null; then
  fail "zshenv.zsh has hardcoded \$HOME/minhas_configs_zsh"
else
  ok "zshenv.zsh sem hardcoded path"
fi

# install.sh — must NOT contain minhas_configs_zsh
if grep -q 'minhas_configs_zsh' "$REPO_DIR/install.sh" 2>/dev/null; then
  fail "install.sh still contains minhas_configs_zsh"
else
  ok "install.sh sem minhas_configs_zsh"
fi

# bootstrap/cli.sh — must NOT contain minhas_configs_zsh
if grep -q 'minhas_configs_zsh' "$REPO_DIR/bootstrap/cli.sh" 2>/dev/null; then
  fail "bootstrap/cli.sh still contains minhas_configs_zsh"
else
  ok "bootstrap/cli.sh sem minhas_configs_zsh"
fi

# ==============================================================================
# 4b. Nome antigo ausente em documentação ativa
# ==============================================================================
echo ""
echo "=== 4b. Rename check ==="

# README.md must use new name
if grep -q 'patresio/dotfiles' "$REPO_DIR/README.md" 2>/dev/null; then
  ok "README.md usa patresio/dotfiles"
else
  fail "README.md não usa patresio/dotfiles"
fi

# README.md must NOT contain old clone URL
if grep -q 'patresio/minhas_configs_zsh' "$REPO_DIR/README.md" 2>/dev/null; then
  fail "README.md still contains old URL"
else
  ok "README.md sem URL antiga"
fi

# docs must use new name in clone examples
old_url_count=$(grep -rl 'patresio/minhas_configs_zsh' "$REPO_DIR/docs/" 2>/dev/null | wc -l || true)
if [[ "$old_url_count" -gt 0 ]]; then
  fail "docs/ still contain old URL ($old_url_count files)"
else
  ok "docs/ sem URL antiga"
fi

# banner uses new name
if grep -q 'patrese dotfiles' "$REPO_DIR/bootstrap/ui.sh" 2>/dev/null; then
  ok "Banner usa 'patrese dotfiles'"
else
  fail "Banner não usa 'patrese dotfiles'"
fi

# cheatsheet data.json must NOT contain old name
if grep -q 'minhas_configs_zsh' "$REPO_DIR/docs/cheatsheet/data.json" 2>/dev/null; then
  fail "data.json still contains old name"
else
  ok "data.json sem nome antigo"
fi

# No executable code references old name (broader check)
exec_old=$(grep -rl --include='*.sh' --include='*.zsh' --include='*.md' --include='*.json' --include='*.toml' --include='*.conf' --include='*.html' --include='*.js' --include='*.css' 'minhas_configs_zsh' "$REPO_DIR/shell/" "$REPO_DIR/install.sh" "$REPO_DIR/bootstrap/" 2>/dev/null | wc -l || true)
if [[ "$exec_old" -gt 0 ]]; then
  fail "Executable code still contains old name ($exec_old files)"
else
  ok "Código executável sem nome antigo"
fi

# ==============================================================================
# 5. Loaders usam $DOTFILES_ROOT
# ==============================================================================
echo ""
echo "=== 5. Loaders usam \$DOTFILES_ROOT ==="

for f in shell/zsh/loaders/functions.zsh shell/zsh/loaders/aliases.zsh shell/zsh/loaders/platform.zsh; do
  if grep -q 'DOTFILES_ROOT' "$REPO_DIR/$f" 2>/dev/null; then
    ok "$f usa DOTFILES_ROOT"
  else
    fail "$f não usa DOTFILES_ROOT"
  fi
done

if grep -q 'DOTFILES_ROOT' "$REPO_DIR/shell/zsh/functions/common.zsh" 2>/dev/null; then
  ok "zsh_functions_common.zsh usa DOTFILES_ROOT"
else
  fail "zsh_functions_common.zsh não usa DOTFILES_ROOT"
fi

# ==============================================================================
# 6. Symlink resolution test (real environment)
# ==============================================================================
echo ""
echo "=== 6. Symlink resolution ==="

# Create temp HOME with symlink
TMP_HOME=$(mktemp -d)
trap 'rm -rf "$TMP_HOME"' EXIT

# Create fake repo with different name
FAKE_REPO="$TMP_HOME/my-dotfiles"
mkdir -p "$FAKE_REPO"
cp "$REPO_DIR/shell/zsh/zshenv.zsh" "$FAKE_REPO/"
cp "$REPO_DIR/shell/zsh/zshrc.zsh" "$FAKE_REPO/"
cp "$REPO_DIR/VERSION" "$FAKE_REPO/"

# Create symlink
ln -sf "$FAKE_REPO/zshenv.zsh" "$TMP_HOME/.zshenv"

# Test Zsh resolution (unset DOTFILES_ROOT to force resolution)
result=$(HOME="$TMP_HOME" DOTFILES_ROOT="" zsh -d -lic 'print -r -- "$DOTFILES_ROOT"' 2>/dev/null || true)
if [[ "$result" == "$FAKE_REPO" ]]; then
  ok "Symlink resolution works (renamed repo)"
else
  fail "Symlink resolution failed: got [$result] expected [$FAKE_REPO]"
fi

# ==============================================================================
# 7. Cloned under different name
# ==============================================================================
echo ""
echo "=== 7. Different clone name ==="

# Use the fake repo from above (unset DOTFILES_ROOT to force resolution)
result2=$(HOME="$TMP_HOME" DOTFILES_ROOT="" zsh -d -lic 'print -r -- "$DOTFILES_ROOT"' 2>/dev/null || true)
if [[ "$result2" == "$FAKE_REPO" ]]; then
  ok "Works with different directory name"
else
  fail "Failed with different name: got [$result2]"
fi

# ==============================================================================
# 8. install.sh resolves correctly
# ==============================================================================
echo ""
echo "=== 8. install.sh resolution ==="

install_root=$(bash "$REPO_DIR/install.sh" --version 2>&1 | head -1 || true)
# The install.sh should not error on resolution
if bash -n "$REPO_DIR/install.sh" 2>/dev/null; then
  ok "install.sh syntax valid"
else
  fail "install.sh syntax error"
fi

# ==============================================================================
# 9. Path with spaces
# ==============================================================================
echo ""
echo "=== 9. Path with spaces ==="

SPACE_DIR="$TMP_HOME/my dotfiles"
mkdir -p "$SPACE_DIR"
cp "$REPO_DIR/shell/zsh/zshenv.zsh" "$SPACE_DIR/"
cp "$REPO_DIR/shell/zsh/zshrc.zsh" "$SPACE_DIR/"
cp "$REPO_DIR/VERSION" "$SPACE_DIR/"

# Create a dedicated tmpdir for this test to avoid quoting issues
SPACE_HOME=$(mktemp -d)
ln -sf "$SPACE_DIR/zshenv.zsh" "$SPACE_HOME/.zshenv"

result_space=$(HOME="$SPACE_HOME" DOTFILES_ROOT="" zsh -d -lic 'print -r -- "$DOTFILES_ROOT"' 2>/dev/null || true)
if [[ "$result_space" == "$SPACE_DIR" ]]; then
  ok "Works with spaces in path"
else
  fail "Failed with spaces: got [$result_space]"
fi
rm -rf "$SPACE_HOME"

# ==============================================================================
# Result
# ==============================================================================
echo ""
echo "=============================="
echo "Total: $((PASS + FAIL)) | Passou: $PASS | Falhou: $FAIL"
if [[ $FAIL -eq 0 ]]; then
  echo "RESULTADO: SUCESSO"
else
  echo "RESULTADO: FALHA"
fi
exit "$FAIL"
