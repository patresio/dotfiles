# ==============================================================================
# DOCKER / COMPOSE — operações do dia a dia com segurança e FZF quando útil
# ==============================================================================
# Nota: _require() já está definido em zsh_functions.zsh (carregado antes).

# --- Start containers parados (multi) -----------------------------------------
dstartch() {
  _require fzf || return 1
  local rows; rows=$(docker ps -a --filter "status=exited" --format "{{.ID}}\t{{.Names}}\t{{.Image}}")
  [[ -z "$rows" ]] && { echo "✅ Nenhum contêiner parado."; return 0; }
  echo -e "$rows" | fzf -m --height=40% --border=rounded --header="TAB multi" \
    --preview="docker inspect {1}" | awk '{print $1}' | xargs -r -I {} docker start {}
}

# --- Remover imagens (multi) --------------------------------------------------
drmimg() {
  _require fzf || return 1
  local rows; rows=$(docker images --format "{{.ID}}\t{{.Repository}}\t{{.Tag}}\t{{.Size}}")
  [[ -z "$rows" ]] && { echo "✅ Nenhuma imagem."; return 0; }
  local ids; ids=$(echo -e "$rows" | fzf -m --height=50% --border=rounded --header="Imagens para remover" \
    --preview="docker history {1}") || return 1
  echo; read -r -p "Remover PERMANENTEMENTE as selecionadas? [s/N]: " ok
  [[ "$ok" =~ ^[sS]$ ]] && echo "$ids" | awk '{print $1}' | xargs -r docker rmi
}

# --- Stats por seleção --------------------------------------------------------
dtopc() {
  if [[ $# -gt 0 ]]; then docker stats "$@"; return; fi
  if ! command -v fzf >/dev/null 2>&1; then echo "fzf ausente; mostrando todos."; docker stats; return; fi
  local rows; rows=$(docker ps --format "{{.ID}}\t{{.Names}}")
  [[ -z "$rows" ]] && { echo "✅ Nenhum contêiner rodando."; return 0; }
  local ids; ids=$(echo -e "$rows" | fzf -m --header="Selecione para stats (TAB multi)" | awk '{print $1}')
  [[ -n "$ids" ]] && docker stats $ids
}

# --- Exec dentro do container -------------------------------------------------
dexin() {
  [[ -z "$1" ]] && { echo "Uso: dexin <id|nome> [comando…]"; docker ps; return 1; }
  local tgt="$1"; shift
  local sh="/bin/bash"; docker exec -i "$tgt" test -x /bin/bash >/dev/null 2>&1 || sh="/bin/sh"
  [[ $# -gt 0 ]] && docker exec -it "$tgt" "$@" || docker exec -it "$tgt" "$sh"
}

dlf()    { [[ -z "$1" ]] && { docker ps; return 1; }; docker logs -f "$1"; }
dport()  { [[ -z "$1" ]] && { docker ps; return 1; }; docker port "$1"; }
dip()    { [[ -z "$1" ]] && { docker ps; return 1; }; docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}' "$1"; }
dinspect(){
  [[ -z "$1" ]] && { echo "Uso: dinspect <id|nome>"; return 1; }
  if command -v jq >/dev/null 2>&1; then docker inspect "$1" | jq '.'; else docker inspect "$1"; fi
}

# --- Limpezas perigosas (com confirmação explícita) ---------------------------
dcleanall() {
  echo "☢️  REMOVE tudo (containers, redes, imagens, cache, VOLUMES NÃO USADOS)."
  read -r -p "Digite 'sim, limpar tudo' para confirmar: " x
  [[ "$x" == "sim, limpar tudo" ]] && docker system prune -af --volumes
}

drmalli() {
  [[ -z "$(docker ps -aq)" ]] && { echo "✅ Nenhum contêiner."; return 0; }
  docker ps -a
  read -r -p "Digite 'sim, remover todos' para FORÇAR remoção de TODOS: " x
  [[ "$x" == "sim, remover todos" ]] && docker rm -f $(docker ps -aq)
}

# --- Compose helpers (D1) -----------------------------------------------------
_dc_has_file() { [[ -f "docker-compose.yml" || -f "compose.yml" ]]; }
dcbuild()  { _dc_has_file || { echo "Compose não encontrado."; return 1; }; docker compose build "$@"; }
dcrestart(){ _dc_has_file || { echo "Compose não encontrado."; return 1; }; docker compose restart "$@"; }
