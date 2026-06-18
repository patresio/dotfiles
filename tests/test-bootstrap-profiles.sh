#!/usr/bin/env bash
# Teste: bootstrap/profiles.sh — validação e resolução de perfis
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"

source "$REPO_DIR/bootstrap/detect.sh"
detect_load > /dev/null 2>&1
source "$REPO_DIR/bootstrap/profiles.sh"
profiles_load "$REPO_DIR"

# --- Test 1: profiles_load popula PROFILES_MAP ---
(
  if [[ ${#PROFILES_MAP[@]} -ge 2 ]]; then
    echo "OK: profiles_load popula PROFILES_MAP (${#PROFILES_MAP[@]} perfis)"
  else
    echo "FALHA: PROFILES_MAP com menos de 2 perfis"
    exit 1
  fi
)

# --- Test 2: Perfis obrigatórios existem ---
(
  errors=0
  for p in desktop server wsl minimal; do
    if [[ -z "${PROFILES_MAP[$p]:-}" ]]; then
      echo "FALHA: perfil obrigatório '$p' não encontrado"
      errors=$((errors+1))
    fi
  done
  [[ "$errors" -eq 0 ]] && echo "OK: perfis obrigatórios existem (desktop, server, wsl, minimal)"
  exit "$errors"
)

# --- Test 3: workstation é alias para desktop ---
(
  # workstation não deve existir
  if [[ -n "${PROFILES_MAP[workstation]:-}" ]]; then
    echo "FALHA: perfil 'workstation' ainda existe (deve ser alias)"
    exit 1
  fi
  # desktop deve existir
  if [[ -n "${PROFILES_MAP[desktop]:-}" ]]; then
    echo "OK: workstation é alias para desktop"
  else
    echo "FALHA: desktop não encontrado após alias"
    exit 1
  fi
)

# --- Test 4: profiles_list retorna algo ---
(
  output=$(profiles_list 2>&1)
  if [[ -n "$output" ]]; then
    echo "OK: profiles_list retorna saída"
  else
    echo "FALHA: profiles_list vazia"
    exit 1
  fi
)

# --- Test 5: profiles_resolve com perfil válido ---
(
  if profiles_resolve "desktop" > /dev/null 2>&1; then
    if [[ "$PROFILE_NAME" == "desktop" && ${#PROFILE_COMPONENTS[@]} -ge 5 ]]; then
      echo "OK: profiles_resolve('desktop') funciona (${#PROFILE_COMPONENTS[@]} componentes)"
    else
      echo "FALHA: profiles_resolve retorna dados incorretos"
      exit 1
    fi
  else
    echo "FALHA: profiles_resolve('desktop') falhou"
    exit 1
  fi
)

# --- Test 6: profiles_resolve rejeita perfil inexistente ---
(
  if profiles_resolve "perfil_fake_xyz" > /dev/null 2>&1; then
    echo "FALHA: profiles_resolve aceitou perfil inexistente"
    exit 1
  else
    echo "OK: profiles_resolve rejeita perfil inexistente"
  fi
)

# --- Test 7: workstation como alias ---
(
  if profiles_resolve "workstation" 2>/dev/null; then
    if [[ "$PROFILE_NAME" == "desktop" ]]; then
      echo "OK: workstation redireciona para desktop"
    else
      echo "FALHA: workstation não redirecionou para desktop"
      exit 1
    fi
  else
    echo "FALHA: workstation alias não funcionou"
    exit 1
  fi
)

# --- Test 8: profiles_count ---
(
  profiles_resolve "server" > /dev/null 2>&1
  count=$(profiles_count)
  if [[ "$count" -ge 3 ]]; then
    echo "OK: profiles_count retorna $count para server"
  else
    echo "FALHA: profiles_count=$count para server (esperado >=3)"
    exit 1
  fi
)

echo "OK: todos os testes de profiles.sh passaram"
exit 0
