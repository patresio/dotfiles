#!/usr/bin/env bash
# ==============================================================================
# test-config-schema-drift.sh — Detecta configs ignoradas silenciosamente
# ==============================================================================
# A classe de bug mais perigosa deste repo nao e a config ERRADA — e a config
# IGNORADA. O upstream renomeia uma secao, a ferramenta passa a nao reconhecer
# mais aquele bloco, e simplesmente NAO RECLAMA. O arquivo continua no lugar,
# com sintaxe valida, e cada linha dele virou decoracao.
#
# Casos reais encontrados neste repo:
#
#   1. yazi.toml usava [manager]; o Yazi renomeou para [mgr]. O arquivo inteiro
#      (show_hidden, sort_by, linemode, ratio) era descartado sem uma linha de
#      aviso. Provado injetando `ratio = [1]` (invalido) em cada secao:
#        [mgr]     -> "TOML parse error: invalid length 1, expected 3"
#        [manager] -> silencio absoluto
#
#   2. starship.toml usava [os.symbols] OpenSUSE; a chave correta e openSUSE.
#      Uma unica chave invalida faz o Rust descartar a TABELA INTEIRA — por isso
#      o icone do sistema operacional nunca aparecia no prompt.
#
# A tecnica deste teste: injetar deliberadamente um valor INVALIDO na secao que
# nos importa e exigir que a ferramenta RECLAME. Se ela ficar em silencio, e
# porque nao esta lendo aquela secao — ou seja, nossa config e no-op.
# ==============================================================================
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

PASS=0
FAIL=0
SKIP=0

ok()   { echo "  OK: $1"; PASS=$((PASS + 1)); }
fail() { echo "  FALHA: $1"; FAIL=$((FAIL + 1)); }
skip() { echo "  IGNORADO: $1"; SKIP=$((SKIP + 1)); }

TMPROOT=$(mktemp -d)
trap 'rm -rf "$TMPROOT"' EXIT

# ==============================================================================
echo "=== 1. Yazi — a secao configurada e realmente lida? ==="
# ==============================================================================
YAZI_CONF="$REPO_DIR/terminal/yazi/yazi.toml"

if ! command -v yazi >/dev/null 2>&1; then
  skip "yazi nao instalado"
elif [[ ! -f "$YAZI_CONF" ]]; then
  skip "yazi.toml nao encontrado"
else
  # A secao principal deve ser [mgr]. [manager] e o nome antigo, ignorado.
  if grep -qE '^\[manager\]' "$YAZI_CONF"; then
    fail "yazi.toml usa [manager] — nome antigo, IGNORADO silenciosamente pelo Yazi. Use [mgr]."
  else
    ok "yazi.toml nao usa a secao obsoleta [manager]"
  fi

  if grep -qE '^\[mgr\]' "$YAZI_CONF"; then
    ok "yazi.toml usa a secao [mgr]"

    # Prova ativa: injeta um valor invalido e exige erro de parse.
    YDIR="$TMPROOT/yazi"
    mkdir -p "$YDIR"
    sed 's/^ratio = .*/ratio = [1]/' "$YAZI_CONF" > "$YDIR/yazi.toml"

    if grep -q 'ratio = \[1\]' "$YDIR/yazi.toml"; then
      # Yazi precisa de TTY: sem pty ele aborta com ENOTTY antes de ler a config.
      # -k 2: se a config for aceita, o Yazi abre a TUI e IGNORA o SIGTERM do
      # timeout — o teste (e a suíte inteira) ficava preso para sempre.
      out=$(YAZI_CONFIG_HOME="$YDIR" script -qec "timeout -k 2 5 yazi" /dev/null 2>&1 </dev/null || true)
      if printf '%s' "$out" | grep -qiE 'parse error|invalid length'; then
        ok "Yazi ACUSA erro na secao [mgr] — logo, a secao esta sendo lida"
      else
        fail "Yazi ignorou um 'ratio' invalido em [mgr] — a secao nao esta sendo lida"
      fi
    else
      skip "yazi.toml sem chave 'ratio' para usar como sonda"
    fi
  else
    fail "yazi.toml nao tem a secao [mgr] — a config nao tera efeito"
  fi
fi

# ==============================================================================
# O enum `sort_by` também sofre drift entre versões. `modified` deixou de ser
# válido no Yazi 26.5.6; o parser aceita `mtime`.
if grep -q '^sort_by = "mtime"$' "$YAZI_CONF"; then
  ok "Yazi usa sort_by=mtime compatível com 26.5.x"
else
  fail "Yazi deve usar sort_by=mtime (modified é inválido no 26.5.x)"
fi

echo ""
echo "=== 2. Starship — a config carrega sem avisos? ==="
# ==============================================================================
STARSHIP_CONF="$REPO_DIR/terminal/starship/starship.toml"

if ! command -v starship >/dev/null 2>&1; then
  skip "starship nao instalado"
elif [[ ! -f "$STARSHIP_CONF" ]]; then
  skip "starship.toml nao encontrado"
else
  # O starship escreve avisos em stderr e continua com defaults. Um aviso aqui
  # significa que algum bloco da nossa config foi descartado.
  warnings=$(TERM=xterm-256color STARSHIP_CONFIG="$STARSHIP_CONF" starship prompt 2>&1 >/dev/null || true)

  if [[ -z "$warnings" ]]; then
    ok "starship.toml carrega sem nenhum aviso"
  else
    fail "starship.toml gera avisos (blocos descartados): $(printf '%s' "$warnings" | head -3 | tr '\n' ' ')"
  fi

  # Prova ativa: uma chave invalida em [os.symbols] deve gerar aviso.
  # Se NAO gerar, e porque o starship nem esta lendo a tabela.
  probe="$TMPROOT/starship-probe.toml"
  printf '[os]\ndisabled = false\n[os.symbols]\nChaveQueNaoExiste = "X"\n' > "$probe"
  probe_out=$(STARSHIP_CONFIG="$probe" starship module os 2>&1 >/dev/null || true)
  if printf '%s' "$probe_out" | grep -qi 'unknown variant'; then
    ok "starship reporta chave invalida em [os.symbols] (sonda funciona)"
  else
    skip "starship nao reportou a sonda — versao pode ter mudado o comportamento"
  fi
fi

# ==============================================================================
echo ""
echo "=== 3. Ghostty — todas as chaves e acoes existem nesta versao? ==="
# ==============================================================================
GHOSTTY_CONF="$REPO_DIR/terminal/ghostty/config.ghostty"

if ! command -v ghostty >/dev/null 2>&1; then
  skip "ghostty nao instalado"
elif [[ ! -f "$GHOSTTY_CONF" ]]; then
  skip "config.ghostty nao encontrado"
else
  errors=$(ghostty +show-config 2>&1 >/dev/null || true)
  if [[ -z "$errors" ]]; then
    ok "ghostty aceita a config sem erros"
  else
    fail "ghostty reporta erros: $(printf '%s' "$errors" | head -3 | tr '\n' ' ')"
  fi

  # Cada acao de keybind precisa existir em `ghostty +list-actions`.
  # Caso real: `copy_command_output_to_clipboard` foi escrito por inferencia e
  # nao existe no Ghostty 1.3.1 — o bind era descartado em silencio.
  if actions=$(ghostty +list-actions 2>/dev/null) && [[ -n "$actions" ]]; then
    bad=0
    while IFS= read -r action; do
      [[ -z "$action" ]] && continue
      if ! printf '%s\n' "$actions" | grep -qx "$action"; then
        fail "keybind usa acao inexistente nesta versao: '$action'"
        bad=1
      fi
    done < <(
      grep -E '^keybind[[:space:]]*=' "$GHOSTTY_CONF" \
        | sed -E 's/^keybind[[:space:]]*=[[:space:]]*//' \
        | sed -E 's/^[^=]*=//' \
        | sed -E 's/:.*$//' \
        | grep -E '^[a-z_]+$' \
        | sort -u
    )
    [[ $bad -eq 0 ]] && ok "todas as acoes de keybind existem em +list-actions"
  else
    skip "ghostty +list-actions indisponivel"
  fi
fi

# ==============================================================================
echo ""
echo "=== 4. fzf — as opcoes sao aceitas por esta versao? ==="
# ==============================================================================
FZF_OPTS="$REPO_DIR/terminal/fzf/options.zsh"

if ! command -v fzf >/dev/null 2>&1; then
  skip "fzf nao instalado"
elif ! command -v zsh >/dev/null 2>&1; then
  skip "zsh nao instalado"
else
  # Carrega as opcoes e roda o fzf em modo --filter (nao-interativo).
  # Uma flag removida/renomeada faz o fzf sair com erro.
  out=$(zsh -c "source '$FZF_OPTS' 2>/dev/null; printf 'a\nb\n' | fzf --filter=a" 2>&1 || true)
  if printf '%s' "$out" | grep -qiE 'unknown option|invalid option|unsupported'; then
    fail "FZF_DEFAULT_OPTS tem opcao rejeitada por esta versao: $(printf '%s' "$out" | head -2 | tr '\n' ' ')"
  else
    ok "FZF_DEFAULT_OPTS aceito pelo fzf $(fzf --version | awk '{print $1}')"
  fi

  # FZF_TMUX foi substituido por --tmux no fzf 0.53+.
  if grep -qE '^\s*\[\[.*\]\].*export FZF_TMUX=1|^\s*export FZF_TMUX=1' "$FZF_OPTS"; then
    fail "options.zsh ainda usa FZF_TMUX=1 (obsoleto) — prefira a flag --tmux"
  else
    ok "options.zsh nao usa o obsoleto FZF_TMUX"
  fi
fi

# ==============================================================================
echo ""
echo "=== 5. Wiremix — config aceita e otimizações ativas? ==="
# Wiremix não tem subcomando de validação, mas parseia a config antes de
# responder --version. Isso detecta chaves/enums incompatíveis sem abrir a TUI.
WIREMIX_CONF="$REPO_DIR/terminal/wiremix/config.toml"
if command -v wiremix >/dev/null 2>&1; then
  if wiremix --config "$WIREMIX_CONF" --version >/dev/null 2>&1; then
    ok "Wiremix aceita a config"
  else
    fail "Wiremix rejeita a config"
  fi
  grep -q '^fps = 30$' "$WIREMIX_CONF" && ok "Wiremix limitado a 30 FPS" || fail "Wiremix deveria usar 30 FPS"
  grep -q '^lazy_capture = true$' "$WIREMIX_CONF" && ok "Wiremix lazy capture ativo" || fail "Wiremix lazy capture ausente"
else
  skip "wiremix não instalado"
fi

echo ""
echo "=== 6. Git — gitconfig.base esta realmente aplicado? ==="
# ==============================================================================
# O gitconfig.base ja foi codigo morto neste repo: existia, tinha conteudo
# valido, e nenhum ponto do instalador o aplicava. `git config` respondia com
# os defaults enquanto o arquivo dava a impressao de estar ativo.
if ! command -v git >/dev/null 2>&1; then
  skip "git nao instalado"
else
  base="$HOME/.config/git/config.base"
  if git config --global --get-all include.path 2>/dev/null | grep -qx "$base"; then
    ok "gitconfig.base incluido via include.path"

    for pair in "core.pager:delta" "merge.conflictStyle:zdiff3" "diff.algorithm:histogram"; do
      key=${pair%%:*}
      want=${pair#*:}
      got=$(git config --get "$key" 2>/dev/null || true)
      if [[ "$got" == "$want" ]]; then
        ok "$key = $want"
      else
        fail "$key — esperado '$want', efetivo '${got:-<vazio>}'"
      fi
    done
  else
    skip "include.path nao configurado nesta maquina (rode ./install.sh)"
  fi
fi

echo ""
echo "=============================="
echo "Total: $((PASS + FAIL + SKIP)) | Passou: $PASS | Falhou: $FAIL | Ignorados: $SKIP"
if [[ $FAIL -gt 0 ]]; then
  echo "RESULTADO: FALHA"
  exit 1
fi
echo "RESULTADO: SUCESSO"
