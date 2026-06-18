#!/usr/bin/env bash
# Teste: ask(), explain(), review() — 9Router backend, sem Ollama.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
AI="$REPO_DIR/shell/zsh/functions/ai.zsh"

FAIL=0

# 1. Nenhuma referência a Ollama
if grep -qi 'ollama\|OLLAMA' "$AI"; then
  echo "FALHA: $AI contém referência a Ollama."
  FAIL=1
else
  echo "OK: Sem referência a Ollama."
fi

# 2. ask() usa _ai_9router_request
if grep -A 50 "^ask()" "$AI" | grep -q '_ai_9router_request'; then
  echo "OK: ask() usa _ai_9router_request."
else
  echo "FALHA: ask() não usa _ai_9router_request."
  FAIL=1
fi

# 3. ask() não contém eval da saída da IA
if grep -A 50 "^ask()" "$AI" | grep -q 'eval.*\$cmd\|eval.*"\$'; then
  echo "FALHA: ask() contém eval da saída da IA."
  FAIL=1
else
  echo "OK: ask() não contém eval."
fi

# 4. ask() tem confirmação antes de executar
if grep -A 50 "^ask()" "$AI" | grep -q "read -r"; then
  echo "OK: ask() tem confirmação."
else
  echo "FALHA: ask() NÃO tem confirmação."
  FAIL=1
fi

# 5. ask() verifica ambiente interativo
if grep -A 50 "^ask()" "$AI" | grep -q '\[\[ ! -t 0 || ! -t 1 \]\]'; then
  echo "OK: ask() verifica ambiente interativo."
else
  echo "FALHA: ask() NÃO verifica ambiente interativo."
  FAIL=1
fi

# 6. explain() usa _ai_9router_request
if grep -A 20 "^explain()" "$AI" | grep -q '_ai_9router_request'; then
  echo "OK: explain() usa _ai_9router_request."
else
  echo "FALHA: explain() não usa _ai_9router_request."
  FAIL=1
fi

# 7. review() usa _ai_9router_request
if sed -n '/^review()/,/^}/p' "$AI" | grep -q '_ai_9router_request'; then
  echo "OK: review() usa _ai_9router_request."
else
  echo "FALHA: review() não usa _ai_9router_request."
  FAIL=1
fi

# 8. review() usa _ai_is_sensitive
if sed -n '/^review()/,/^}/p' "$AI" | grep -q '_ai_is_sensitive'; then
  echo "OK: review() usa _ai_is_sensitive."
else
  echo "FALHA: review() não usa _ai_is_sensitive."
  FAIL=1
fi

# 9. review() suporta --cached
if sed -n '/^review()/,/^}/p' "$AI" | grep -q '\-\-cached'; then
  echo "OK: review() suporta --cached."
else
  echo "FALHA: review() não suporta --cached."
  FAIL=1
fi

# 10. Nenhuma chamada direta a ollama run
if grep -q 'ollama run' "$AI"; then
  echo "FALHA: $AI contém 'ollama run'."
  FAIL=1
else
  echo "OK: Sem 'ollama run'."
fi

# 11. Funções existem
if grep -q "^ask()" "$AI" && grep -q "^explain()" "$AI" && grep -q "^review()" "$AI"; then
  echo "OK: ask, explain, review preservados."
else
  echo "FALHA: Função AI ausente."
  FAIL=1
fi

exit "$FAIL"
