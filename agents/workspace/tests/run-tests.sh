#!/usr/bin/env bash
# Roda a suíte do perfil enxuto em qualquer checkout, inclusive worktrees limpas.
# O núcleo do JEV (agents/pi/extensions/jev-skill-router.shadow.ts) importa `mongodb`, que vem de
# agents/pi/extensions/node_modules (ignorado pelo git). Sem ele, os testes que chamam o núcleo quebram com
# erros de módulo; aqui a dependência é ligada ao checkout principal (symlink ignorado pelo git) ou o erro é explícito.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
ext="$root/agents/pi/extensions"
if [ ! -e "$ext/node_modules/mongodb" ]; then
  main="$(git -C "$root" worktree list --porcelain | awk '/^worktree /{print $2; exit}')"
  if [ -n "$main" ] && [ "$main" != "$root" ] && [ -e "$main/agents/pi/extensions/node_modules/mongodb" ]; then
    ln -sfn "$main/agents/pi/extensions/node_modules" "$ext/node_modules"
    echo "run-tests: node_modules ligado a $main (worktree)" >&2
  else
    echo "run-tests: falta agents/pi/extensions/node_modules (mongodb). Rode: npm ci --prefix agents/pi/extensions" >&2
    exit 3
  fi
fi
# Orquestrador (LangGraph): mesmo tratamento do node_modules em worktrees limpas.
orc="$root/agents/workspace/orchestrator"
if [ ! -d "$orc/node_modules/@langchain/langgraph" ]; then
  main="$(git -C "$root" worktree list --porcelain | awk '/^worktree /{print $2; exit}')"
  if [ -n "$main" ] && [ "$main" != "$root" ] && [ -d "$main/agents/workspace/orchestrator/node_modules/@langchain/langgraph" ]; then
    ln -sfn "$main/agents/workspace/orchestrator/node_modules" "$orc/node_modules"
  else
    echo "run-tests: falta agents/workspace/orchestrator/node_modules. Rode: npm ci --prefix agents/workspace/orchestrator" >&2
    exit 3
  fi
fi
node --test "$root"/agents/workspace/tests/*.test.mjs "$@"
