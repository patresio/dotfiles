#!/usr/bin/env bash
# test-architecture-portability.sh — enforces desktop-independent dotfiles
set -euo pipefail

PASS=0
FAIL=0

ok()  { echo "  OK: $1"; PASS=$((PASS + 1)); }
fail(){ echo "  FALHA: $1"; FAIL=$((FAIL + 1)); }

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd -P)"

echo "=== test-architecture-portability ==="

# ──────────────────────────────────────────────────────────────
# 1. No bootstrap step runs gsettings
# ──────────────────────────────────────────────────────────────
if grep -rq 'gsettings' "$REPO_DIR/bootstrap/" "$REPO_DIR/install.sh" 2>/dev/null; then
  fail "bootstrap/install runs gsettings"
else
  ok "no bootstrap step runs gsettings"
fi

# ──────────────────────────────────────────────────────────────
# 2. No bootstrap step runs kwriteconfig
# ──────────────────────────────────────────────────────────────
if grep -rq 'kwriteconfig' "$REPO_DIR/bootstrap/" "$REPO_DIR/install.sh" 2>/dev/null; then
  fail "bootstrap/install runs kwriteconfig"
else
  ok "no bootstrap step runs kwriteconfig"
fi

# ──────────────────────────────────────────────────────────────
# 3. Manifests don't require GNOME Shell
# ──────────────────────────────────────────────────────────────
if grep -qi 'gnome-shell\|gnome.*extension\|blur-my-shell\|user-theme' "$REPO_DIR/manifests/"*.conf 2>/dev/null; then
  fail "manifests reference GNOME Shell components"
else
  ok "manifests don't require GNOME Shell"
fi

# ──────────────────────────────────────────────────────────────
# 4. Manifests don't require KDE Plasma
# ──────────────────────────────────────────────────────────────
if grep -qi 'kde.*plasma\|kwriteconfig\|plasma-desktop\|kwin' "$REPO_DIR/manifests/"*.conf 2>/dev/null; then
  fail "manifests reference KDE Plasma components"
else
  ok "manifests don't require KDE Plasma"
fi

# ──────────────────────────────────────────────────────────────
# 5. Desktop profile has no DE/WM-specific components
# ──────────────────────────────────────────────────────────────
desktop_line=$(grep "^desktop|" "$REPO_DIR/manifests/profiles.conf" 2>/dev/null || true)
desktop_components=$(echo "$desktop_line" | cut -d'|' -f2)
de_violation=$(echo "$desktop_components" | tr ',' '\n' | grep -iE 'gnome|kde|hypr|sway|waybar|blur|compositor|extension|user-theme' || true)
if [[ -n "$de_violation" ]]; then
  fail "desktop profile contains DE/WM components: $de_violation"
else
  ok "desktop profile is DE-independent"
fi

# ──────────────────────────────────────────────────────────────
# 6. Bootstrap doesn't depend on XDG_CURRENT_DESKTOP
# ──────────────────────────────────────────────────────────────
if grep -rq 'XDG_CURRENT_DESKTOP' "$REPO_DIR/bootstrap/" "$REPO_DIR/install.sh" 2>/dev/null; then
  fail "bootstrap depends on XDG_CURRENT_DESKTOP"
else
  ok "bootstrap doesn't depend on XDG_CURRENT_DESKTOP"
fi

# ──────────────────────────────────────────────────────────────
# 7. OpenCode install precedes OpenStrut
# ──────────────────────────────────────────────────────────────
opencode_line=$(grep -n "npm install -g opencode-ai" "$REPO_DIR/install.sh" 2>/dev/null | head -1 | cut -d: -f1)
openstrut_line=$(grep -n "openstrut install --force" "$REPO_DIR/install.sh" 2>/dev/null | head -1 | cut -d: -f1)
if [[ -n "$opencode_line" && -n "$openstrut_line" && "$opencode_line" -lt "$openstrut_line" ]]; then
  ok "OpenCode install ($opencode_line) precedes OpenStrut ($openstrut_line)"
else
  fail "OpenCode/OpenStrut install order incorrect"
fi

# ──────────────────────────────────────────────────────────────
# 8. OpenStrut install exists
# ──────────────────────────────────────────────────────────────
if grep -q 'npx github:patresio/openstrut install --force' "$REPO_DIR/install.sh" 2>/dev/null; then
  ok "OpenStrut install command exists"
else
  fail "OpenStrut install command missing"
fi

# ──────────────────────────────────────────────────────────────
# 9. Dotfiles don't manage ~/.config/opencode post-install
# ──────────────────────────────────────────────────────────────
if grep -rqE '~/.config/opencode/|opencode\.json|write.*opencode|cp.*opencode|mkdir.*opencode' "$REPO_DIR/install.sh" "$REPO_DIR/bootstrap/" 2>/dev/null; then
  fail "dotfiles manage ~/.config/opencode after installation"
else
  ok "dotfiles don't manage ~/.config/opencode post-install"
fi

# ──────────────────────────────────────────────────────────────
# 10. Terminal/editor configs remain DE-independent
# ──────────────────────────────────────────────────────────────
de_in_terminal=$(grep -rlE 'gsettings|kwriteconfig|gnome|kde|plasma' "$REPO_DIR/terminal/" "$REPO_DIR/editors/" 2>/dev/null \
  | grep -v '\.md$\|\.txt$\|README' || true)
violations=""
for f in $de_in_terminal; do
  # Only check non-comment lines
  if grep -vE '^[[:space:]]*#' "$f" | grep -qiE 'gsettings|kwriteconfig|gnome|kde|plasma'; then
    violations="$violations $(basename $f)"
  fi
done
if [[ -n "$violations" ]]; then
  fail "terminal/editor configs reference DE in code:$violations"
else
  ok "terminal/editor configs are DE-independent (comments excluded)"
fi

# ──────────────────────────────────────────────────────────────
# Result
# ──────────────────────────────────────────────────────────────
echo ""
echo "=============================="
TOTAL=$((PASS + FAIL))
echo "Total: $TOTAL | Passou: $PASS | Falhou: $FAIL"
if [[ $FAIL -eq 0 ]]; then
  echo "RESULTADO: SUCESSO"
else
  echo "RESULTADO: FALHA"
fi

exit "$FAIL"
