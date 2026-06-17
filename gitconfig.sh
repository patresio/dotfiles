# --- Informações Pessoais ---
git config --global user.name "Ricardo Luis Barbosa Pereira"
git config --global user.email "patresio@gmail.com"

# --- Editor e Usabilidade ---
git config --global core.editor "code --wait"
git config --global color.ui auto
git config --global help.autocorrect 1

# --- Fluxo de Trabalho Moderno ---
git config --global init.defaultBranch main
git config --global pull.rebase true
git config --global push.autoSetupRemote true

# --- Integração Visual com VS Code ---
git config --global diff.tool vscode
git config --global difftool.vscode.cmd "code --wait --diff \$LOCAL \$REMOTE"
git config --global merge.tool vscode
git config --global mergetool.vscode.cmd "code --wait \$MERGED"

# --- Limpeza Automática ---
git config --global fetch.prune true

# --- Configuração do Delta (requer instalação prévia) ---
# Instalar git-delta 
# sudo pacman -S git-delta
git config --global core.pager "delta"
git config --global interactive.diffFilter "delta --color-only"
git config --global delta.features "side-by-side line-numbers decorations"
git config --global delta.syntax-theme "gruvbox"
git config --global delta.plus-style "syntax #01A700"
git config --global delta.minus-style "syntax #F83333"
git config --global alias.lg "log --graph --oneline --decorate --all"

echo "✅ Configurações avançadas do Git aplicadas!"
