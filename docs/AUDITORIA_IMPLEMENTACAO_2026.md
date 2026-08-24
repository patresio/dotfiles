# Implementação da Auditoria e Deep Search — 2026

> **Base:** `docs/AUDITORIA_GAPS_2026.md` + auditoria runtime complementar  
> **Repo:** v0.13.1 · CachyOS · zsh 5.9.2 · tmux 3.7c · Ghostty 1.3.1 · Neovim 0.12.4 · Starship 1.26.0

## Resultado executivo

A auditoria original estava correta e já havia sido parcialmente aplicada no working tree. A segunda passagem aprofundou o diagnóstico executando as ferramentas reais contra as configs, em vez de validar apenas strings e sintaxe.

Principais resultados medidos:

| Métrica | Antes | Depois |
|---|---:|---:|
| Startup zsh interativo (mediana) | 113 ms | **86 ms** |
| Starship prompt total | 4,2 ms sem ícone do OS | **4,1 ms com ícone** |
| Starship módulos custom com fork | ~4 ms (`ssh` + `docker`) | **0 forks** |
| Compaudit por shell | 2 execuções | **1x/dia** |
| Testes | 50 suítes estruturais | **+ runtime keybind/schema/tmux** |
| Tecla Delete | `undefined-key` | `delete-char` |
| Git config base | inativa | **ativa via include.path** |
| Yazi config | `[manager]` ignorada | **`[mgr]` ativa** |

## Itens do `AUDITORIA_GAPS_2026.md`

### Aplicados

- Git declarativo via `[include]` em `~/.config/git/config.base`.
- Vi-mode corrigido: `Ctrl+A`, `Ctrl+E`, Backspace, `KEYTIMEOUT=20`.
- Keymap definido antes dos plugins.
- Atuin: navegação `k/j//` restaurada em `vicmd`.
- `allow-passthrough on`, `set-clipboard on` e shell portátil no tmux.
- `tmux.common.conf` extraído e usado nos perfis desktop/server.
- Ghostty consolidado: `config.ghostty` é fonte da verdade; `local.ghostty` virou override local.
- PATH e LS_COLORS legados removidos.
- Starship custom OS substituído e depois otimizado além da proposta original.
- FZF preview restrito aos pickers de arquivo.
- Neovim: plugins pesados com lazy loading por `cmd`/`keys`.
- `install.sh` reduzido e módulos `bootstrap/links.sh` / `bootstrap/verify.sh` extraídos.
- Binários gerados do cheatsheet removidos do índice Git.

### Não aplicados deliberadamente

- **`mise activate --shims` no lugar do hook:** não aplicado. Medição real mostrou ~4,6 ms por prompt quente. Trocar por shims zeraria esse custo, mas perderia aplicação automática de `[env]` em `mise.toml`. Para um ambiente de desenvolvimento correto, o custo é aceitável. Revisar apenas se o prompt ultrapassar 15 ms.
- **Carregar autosuggestions/highlighting depois do primeiro prompt:** não aplicado. Plugins de edição assíncronos produziam letras fantasmas/redraw glitches. Foi usado `zinit light-mode`, que preserva disponibilidade imediata e economiza tracking.
- **Remover todos os binários de documentação do histórico Git:** removidos do índice atual; reescrever histórico não é recomendado sem necessidade.

## Novos gaps encontrados na auditoria runtime

### Zsh

- `Delete`, Ctrl/Alt+setas, PgUp/PgDn e Shift+Tab não tinham bindings no keymap vi.
- XON/XOFF estava liberado na documentação, mas `stty -ixon` não existia no código.
- `Ctrl+G` do shell era consumido pelo líder de sequência do Ghostty.
- Zinit usava load mode com 310 interceptações ZLE por startup; `light-mode` reduziu a mediana de 108 para 86 ms.

### Tmux

- `Prefix+C-l` era sobrescrito por vim-tmux-navigator, apesar do comentário afirmar que não conflitaria.
- `Prefix+p` apontava para helper inexistente e era sobrescrito pelo tmux-floax.
- `Prefix+P` também era sobrescrito pelo menu do Floax; seletor de projeto foi movido para `Prefix+e`.
- `Prefix+y/Y` já pertencem ao tmux-yank; binds duplicados foram evitados.
- Layout dev abria Codex, que não estava instalado. Codex foi removido das integrações operacionais.
- Status bar executava múltiplos `#(...)` a cada 5s; `tmux-status-right` consolida git/load/time em um processo.

### Starship

- O módulo `$os` não renderizava porque `OpenSUSE` era uma chave inválida; o correto é `openSUSE`. Uma chave inválida descartava toda a tabela silenciosamente.
- O módulo nativo `os` reconhece CachyOS no Starship 1.26, mas custa 5–6 ms por prompt.
- Solução final: `DF_OS_ICON` é resolvido uma vez pelo loader de plataforma e lido por `[env_var.DF_OS_ICON]` em <1 ms.
- `custom.ssh_origin` substituído por `username` + `hostname` nativos.
- Docker usa `detect_files` + `command = ""`, sem subprocesso.
- Adicionados `cmd_duration`, `jobs`, `status` e `git_state`.

### Yazi

- `[manager]` é ignorado silenciosamente no Yazi 26.5.6; `[mgr]` é a seção válida.
- O novo teste injeta `ratio = [1]` e exige erro de parse para provar que a seção é realmente lida.

### Ghostty

- `local.ghostty` duplicava praticamente toda a config base.
- Ação inferida `copy_command_output_to_clipboard` não existe no Ghostty 1.3.1; todos os binds foram validados contra `ghostty +list-actions`.
- Atalhos novos preservam defaults como `Ctrl+Shift+T` (nova aba) e `Ctrl+Shift+E` (split abaixo).

## Matriz de atalhos final

### Zsh

| Tecla | Ação |
|---|---|
| `Delete` | apagar caractere à frente |
| `Ctrl+Left/Right` | navegar por palavra |
| `Alt+Left/Right` / `Alt+B/F` | navegar por palavra |
| `PgUp/PgDn` | histórico por prefixo |
| `Shift+Tab` | completar para trás |
| `Ctrl+R` | histórico FZF |
| `Ctrl+T` | arquivos FZF |
| `Alt+C` | diretórios FZF |
| `Alt+Y` | copiar linha do prompt |
| `Alt+P` | colar clipboard no prompt |
| `Alt+W` | copiar `$PWD` |
| `Alt+O` | copiar saída do pane tmux |

### Tmux (`Prefix = Ctrl+A`)

| Tecla | Ação |
|---|---|
| `Prefix+w` | escolher janela/sessão via FZF |
| `Prefix+e` | escolher projeto e abrir janela |
| `Prefix+f` | arquivo via FZF em popup |
| `Prefix+p/P` | Floax / menu Floax |
| `Prefix+o` | SessionX |
| `Prefix+g` | LazyGit em popup |
| `Prefix+O/A` | OpenCode / Claude com guard |
| `Prefix+D` | layout editor + shell + git |
| `Prefix+y` | copiar linha (tmux-yank) |
| `Prefix+Y` | copiar diretório (tmux-yank) |
| `Prefix+C-y` | copiar histórico do pane |
| `Prefix+]` | colar buffer tmux |
| `Prefix+b` | escolher buffer |
| `Ctrl+V` no copy-mode | seleção retangular |

### Ghostty

Líder: `Ctrl+Alt+Space`.

| Sequência | Ação |
|---|---|
| líder `v/s` | split direita/baixo |
| líder `z/e` | zoom/equalizar splits |
| líder `r` | reload config |
| líder `y` | copiar URL sob cursor |
| líder `t` | copiar título |
| líder `w` | salvar seleção e copiar caminho |

## Validação nova

- `tests/test-keybind-runtime.sh`: consulta o keymap ZLE real.
- `tests/test-config-schema-drift.sh`: prova ativa de que Yazi/Ghostty/FZF/Starship leem as configs.
- `tests/test-tmux-bind-conflicts.sh`: sobe servidor tmux isolado com TPM e verifica quem realmente venceu cada tecla.

Esses testes cobrem a classe de falhas que a suíte anterior não alcançava: sintaxe válida, arquivo presente, comportamento morto.
