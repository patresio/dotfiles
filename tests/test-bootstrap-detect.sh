#!/usr/bin/env bash
# Teste: bootstrap/detect.sh — detecção de plataforma
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"

# --- Test 1: detect_load popula variáveis ---
(
  set +e
  unset DETECT_LOADED
  source "$REPO_DIR/bootstrap/detect.sh"
  detect_load > /dev/null 2>&1

  errors=0
  [[ -z "${DETECT_PLATFORM:-}" ]] && { echo "FALHA: DETECT_PLATFORM vazio"; errors=$((errors+1)); }
  [[ -z "${DETECT_VARIANT:-}" ]]  && { echo "FALHA: DETECT_VARIANT vazio"; errors=$((errors+1)); }
  [[ -z "${DETECT_ARCH:-}" ]]     && { echo "FALHA: DETECT_ARCH vazio"; errors=$((errors+1)); }
  [[ -z "${DETECT_WSL:-}" ]]      && { echo "FALHA: DETECT_WSL vazio"; errors=$((errors+1)); }
  [[ -z "${DETECT_GUI:-}" ]]      && { echo "FALHA: DETECT_GUI vazio"; errors=$((errors+1)); }
  [[ -z "${DETECT_PKG_MANAGER:-}" ]] && { echo "FALHA: DETECT_PKG_MANAGER vazio"; errors=$((errors+1)); }
  [[ -z "${DETECT_COLOR:-}" ]]    && { echo "FALHA: DETECT_COLOR vazio"; errors=$((errors+1)); }

  [[ "$errors" -eq 0 ]] && echo "OK: detect_load popula todas as variáveis"
  exit "$errors"
)

# --- Test 2: Idempotente ---
(
  set +e
  unset DETECT_LOADED
  source "$REPO_DIR/bootstrap/detect.sh"
  detect_load > /dev/null 2>&1
  first_platform="$DETECT_PLATFORM"
  detect_load > /dev/null 2>&1
  if [[ "$DETECT_PLATFORM" == "$first_platform" ]]; then
    echo "OK: detect_load é idempotente"
  else
    echo "FALHA: detect_load não é idempotente"
    exit 1
  fi
)

# --- Test 3: Platforma é valor válido ---
(
  set +e
  unset DETECT_LOADED
  source "$REPO_DIR/bootstrap/detect.sh"
  detect_load > /dev/null 2>&1

  valid_platforms="arch debian fedora suse unknown"
  found=false
  for p in $valid_platforms; do
    [[ "$DETECT_PLATFORM" == "$p" ]] && found=true && break
  done
  if [[ "$found" == true ]]; then
    echo "OK: DETECT_PLATFORM='$DETECT_PLATFORM' é válido"
  else
    echo "FALHA: DETECT_PLATFORM='$DETECT_PLATFORM' não é válido"
    exit 1
  fi
)

# --- Test 4: Execução direta (bash detect.sh) ---
(
  output=$(bash "$REPO_DIR/bootstrap/detect.sh" 2>&1)
  if echo "$output" | grep -q "^platform="; then
    echo "OK: execução direta produz saída válida"
  else
    echo "FALHA: execução direta não produz saída esperada"
    exit 1
  fi
)

echo "OK: todos os testes de detect.sh passaram"
exit 0
