const TOOLS = [
  {
    id: 'zsh',
    name: 'Zsh',
    icon: '▸',
    tagline: 'Shell com plugins e funções',
    badge: 'Core',
    intro: 'Zsh é o shell padrão configurado nos dotfiles. Utiliza Zinit para gerenciar plugins, compilação .zwc para performance, e funções customizadas para produtividade.',
    config: '~/.zshenv, shell/zsh/zshrc.zsh',
    shortcuts: [
      { keys: 'Ctrl+R', action: 'Busca fuzzy no histórico (Atuin)', context: 'Global' },
      { keys: 'Ctrl+T', action: 'File picker (FZF)', context: 'Global' },
      { keys: 'Alt+C', action: 'Directory navigator (FZF)', context: 'Global' },
      { keys: 'Ctrl+A / Ctrl+E', action: 'Início / Fim da linha', context: 'Edição' },
      { keys: 'Ctrl+W', action: 'Apaga palavra anterior', context: 'Edição' },
      { keys: 'Ctrl+U / Ctrl+K', action: 'Apaga até início / fim da linha', context: 'Edição' },
      { keys: 'jj / jk', action: 'Sai do modo insert (vi mode)', context: 'Vi Mode' },
      { keys: 'Tab', action: 'Autocompletar comandos e paths', context: 'Autocomplete' }
    ],
    sections: [
      {
        title: 'Lifecycle',
        level: 'basic',
        tip: { title: 'Quando usar cada comando?', content: 'Use `zshreload` para aliases/funções. Use `exec zsh` para variáveis de ambiente e plugins.' },
        cmds: [
          { key: 'zshreload', desc: 'Recompila .zwc + recarrega zshenv + zshrc', when: 'Após alterar aliases ou funções em shell/zsh/', example: 'zshreload' },
          { key: 'zshbench', desc: 'Benchmark: mede tempo de startup (10 execuções)', when: 'Quiser medir performance do shell', example: 'zshbench' },
          { key: 'exec zsh', desc: 'Reinicia shell completamente', when: 'Mudar PATH ou variáveis de ambiente', example: 'exec zsh' },
          { key: 'zcompile_configs', desc: 'Compila todos .zsh para .zwc (performance)', when: 'Após atualizar dotfiles ou por performance', example: 'zcompile_configs' }
        ]
      },
      {
        title: 'Navegação',
        level: 'basic',
        cmds: [
          { key: '.. / ... / ....', desc: 'Sobe 1/2/3/4 níveis no diretório', when: 'Navegar rapidamente para diretórios pai', example: '...' },
          { key: '--', desc: 'Volta ao diretório anterior (cd -)', when: 'Alternar entre dois diretórios', example: '--' },
          { key: 'fcd', desc: 'Find + cd via FZF', when: 'Encontrar e navegar para um diretório', example: 'fcd' },
          { key: 'fv', desc: 'Find + nvim via FZF', when: 'Encontrar e abrir arquivo no nvim', example: 'fv' }
        ]
      },
      {
        title: 'Helpers Custom do Shell',
        level: 'intermediate',
        cmds: [
          { key: 'mkcd <dir>', desc: 'Criar diretório e entrar nele', when: 'Bootstrap rápido de pasta', example: 'mkcd ~/tmp/teste' },
          { key: 'mkbak <file>', desc: 'Criar backup com timestamp', when: 'Guardar versão antes de editar', example: 'mkbak .zshrc' },
          { key: 'extract <arquivo>', desc: 'Extrair arquivo compactado por extensão', when: 'Descompactar rápido sem lembrar comando exato', example: 'extract backup.tar.gz' },
          { key: 'dtouch <path>', desc: 'Criar arquivo e diretórios pai', when: 'Gerar arquivo profundo de uma vez', example: 'dtouch src/foo/bar.txt' },
          { key: 'cx <dir>', desc: 'Entrar no diretório e listar conteúdo', when: 'Dar cd e já inspecionar a pasta', example: 'cx ~/projetos' },
          { key: 'ports [tcp|udp]', desc: 'Mostrar portas em uso', when: 'Debug de rede local', example: 'ports tcp' },
          { key: 'memoryUsage <regex>', desc: 'Somar memória de processos por regex', when: 'Medir consumo de um grupo de processos', example: 'memoryUsage chrome' },
          { key: 'cleanup', desc: 'Rotina guiada de limpeza do sistema', when: 'Limpar caches, órfãos e temporários', example: 'cleanup' },
          { key: 'tdev [nome]', desc: 'Criar layout dev tmux helper', when: 'Subir sessão de desenvolvimento padrão', example: 'tdev api' }
        ]
      },
      {
        title: 'Listagem (eza)',
        level: 'basic',
        cmds: [
          { key: 'ls', desc: 'eza --icons (lista com ícones)', when: 'Listar arquivos rapidamente', example: 'ls' },
          { key: 'l', desc: 'eza -l --icons --git -a (detalhada + git + ocultos)', when: 'Ver status git e detalhes dos arquivos', example: 'l' },
          { key: 'll', desc: 'eza -l --icons (lista detalhada)', when: 'Ver permissões, tamanho, data', example: 'll' },
          { key: 'tree', desc: 'eza --icons --tree (árvore)', when: 'Visualizar estrutura de pastas', example: 'tree' },
          { key: 'lt', desc: 'eza --icons --tree -L 2 (árvore limitada)', when: 'Visualizar estrutura com profundidade limitada', example: 'lt' }
        ]
      }
    ]
  },
  {
    id: 'git',
    name: 'Git',
    icon: '⎇',
    tagline: 'Aliases e fluxo de trabalho produtivo',
    badge: 'Core',
    intro: 'Aliases customizados para Git que simplificam o fluxo de trabalho. Inclui commits semânticos com IA, gestão de branches via FZF, e operações comuns em um ou dois comandos.',
    config: 'shell/zsh/aliases/git.zsh',
    shortcuts: [],
    sections: [
      {
        title: 'Pipeline Principal',
        level: 'basic',
        tip: { title: 'Fluxo completo em 3 passos', content: '1. `gnewb` cria a branch → 2. Trabalhe e use `gct` para commitar → 3. `gdone` finaliza e mergeia na main.' },
        cmds: [
          { key: 'gnewb', desc: 'Git New Branch: cria branch guiado (tipo + slug + ID)', when: 'Iniciar nova feature ou fix', example: 'gnewb' },
          { key: 'gct', desc: 'Git Commit Typed: commit semântico com IA ou manual', when: 'Commitar mudanças', example: 'gct' },
          { key: 'gct --wip', desc: 'Commit rápido sem interação (stages tudo)', when: 'Saves rápidos durante desenvolvimento', example: 'gct --wip' },
          { key: 'gct --no-ai', desc: 'Força fluxo manual (sem IA)', when: 'Quiser escrever mensagem manualmente', example: 'gct --no-ai' },
          { key: 'gdone', desc: 'Git Done: push → merge na main → push → delete branch', when: 'Finalizar feature e limpar branch', example: 'gdone' }
        ]
      },
      {
        title: 'Aliases Rápidos',
        level: 'basic',
        cmds: [
          { key: 'gs', desc: 'git status -sb (status compacto)', when: 'Ver status do repositório', example: 'gs' },
          { key: 'ga', desc: 'git add -p (adicionar por hunk)', when: 'Revisar e adicionar mudanças específicas', example: 'ga' },
          { key: 'gadda', desc: 'git add . (adicionar tudo)', when: 'Adicionar todas as mudanças rapidamente', example: 'gadda' },
          { key: 'gpu', desc: 'git push origin HEAD', when: 'Enviar commits para o remote', example: 'gpu' },
          { key: 'gpullr', desc: 'git pull --rebase', when: 'Atualizar branch com rebase limpo', example: 'gpullr' },
          { key: 'glogg', desc: 'git log --all --graph --decorate --oneline', when: 'Visualizar histórico completo', example: 'glogg' },
          { key: 'gdi', desc: 'git diff', when: 'Ver mudanças não staged', example: 'gdi' },
          { key: 'gds', desc: 'git diff --staged', when: 'Ver mudanças que serão commitadas', example: 'gds' },
          { key: 'gget', desc: 'git clone git@github.com:patresio/...', when: 'Clonar repositório do GitHub', example: 'gget meu-repo' }
        ]
      },
      {
        title: 'Apps Instalados de Git/GitHub',
        level: 'intermediate',
        cmds: [
          { key: 'lazygit', desc: 'Git TUI interativo instalado no bootstrap', when: 'Gerenciar staging, commits, stash e branches visualmente', example: 'lazygit' },
          { key: 'gh', desc: 'GitHub CLI oficial', when: 'Interagir com PRs, issues, releases e auth', example: 'gh auth status' },
          { key: 'gh pr list', desc: 'Listar pull requests', when: 'Consultar PRs rapidamente', example: 'gh pr list' },
          { key: 'gh issue list', desc: 'Listar issues', when: 'Consultar backlog do repo', example: 'gh issue list' },
          { key: 'gh dash', desc: 'Dashboard TUI do GitHub via extensão gh-dash', when: 'Navegar PRs e issues no terminal', example: 'gh dash' }
        ]
      },
      {
        title: 'Navegação de Branches',
        level: 'intermediate',
        cmds: [
          { key: 'gcob', desc: 'Checkout de branch via FZF', when: 'Trocar de branch rapidamente', example: 'gcob' },
          { key: 'gcbc <nome>', desc: 'Cria branch a partir da main', when: 'Criar branch a partir da main atualizada', example: 'gcbc feature-api' },
          { key: 'gmain', desc: 'Vai para main e faz pull --rebase', when: 'Atualizar main local', example: 'gmain' },
          { key: 'gdelb', desc: 'Deleta branches via FZF (multi)', when: 'Limpar branches antigas', example: 'gdelb' }
        ]
      },
      {
        title: 'Stash',
        level: 'intermediate',
        cmds: [
          { key: 'gst', desc: 'git stash (guarda mudanças)', when: 'Guardar mudanças temporariamente', example: 'gst' },
          { key: 'gsl', desc: 'git stash list', when: 'Listar stashes salvos', example: 'gsl' },
          { key: 'gsp', desc: 'git stash pop (recupera último stash)', when: 'Recuperar stash mais recente', example: 'gsp' },
          { key: 'gstf', desc: 'Gerencia stashes via FZF', when: 'Gerenciar múltiplos stashes', example: 'gstf' }
        ]
      },
      {
        title: 'Helpers Git Custom',
        level: 'advanced',
        cmds: [
          { key: 'glgc', desc: 'Log gráfico cinematográfico colorido', when: 'Inspecionar histórico com contexto melhor', example: 'glgc' },
          { key: 'gpsf', desc: 'Push seguro com proteção no branch principal', when: 'Fazer push sem risco de errar main/master', example: 'gpsf' },
          { key: 'greset', desc: 'Helper de reset guiado', when: 'Limpar estado com mais cuidado', example: 'greset' },
          { key: 'gclni', desc: 'Limpeza git helper', when: 'Remover sujeira do repositório', example: 'gclni' },
          { key: 'gchc', desc: 'Helper de checkout/branch custom', when: 'Fluxo rápido de mudança de branch', example: 'gchc' },
          { key: 'gcheckm', desc: 'Checagem do branch principal', when: 'Validar base principal do repo', example: 'gcheckm' }
        ]
      }
    ]
  },
  {
    id: 'tmux',
    name: 'Tmux',
    icon: '⊞',
    tagline: 'Multiplexador de terminal',
    badge: 'Terminal',
    intro: 'Tmux permite múltiplas sessões e janelas no terminal. Configurado com prefixo Ctrl+A (mais ergonômico que o padrão Ctrl+B), plugins via TPM, e atalhos para produtividade.',
    config: 'terminal/tmux/tmux.conf',
    shortcuts: [
      { keys: 'Prefix + c', action: 'Nova janela', context: 'Janelas' },
      { keys: 'Prefix + ,', action: 'Renomear janela', context: 'Janelas' },
      { keys: 'Prefix + n / p', action: 'Próxima / janela anterior', context: 'Janelas' },
      { keys: 'Prefix + |', action: 'Split vertical', context: 'Panes' },
      { keys: 'Prefix + -', action: 'Split horizontal', context: 'Panes' },
      { keys: 'Prefix + h/j/k/l', action: 'Navegar painéis (vim)', context: 'Panes' },
      { keys: 'Prefix + H/J/K/L', action: 'Redimensionar painéis', context: 'Panes' },
      { keys: 'Prefix + z', action: 'Zoom no painel atual', context: 'Panes' },
      { keys: 'Prefix + r', action: 'Recarrega config', context: 'Sistema' },
      { keys: 'Prefix + d', action: 'Detach da sessão', context: 'Sessões' },
      { keys: 'Ctrl+H/J/K/L', action: 'Navegar painéis (vim-navigator, sem prefixo)', context: 'Navegação' }
    ],
    sections: [
      {
        title: 'Nativo do Tmux',
        level: 'basic',
        tip: { title: 'Prefixo', content: 'Prefixo `Ctrl+A`. Todos os atalhos abaixo começam com `Ctrl+A` seguido da tecla.' },
        cmds: [
          { key: 'Prefix + c', desc: 'Nova janela', when: 'Criar nova janela de trabalho', example: 'Ctrl+A c' },
          { key: 'Prefix + ,', desc: 'Renomear janela', when: 'Nomear janela para identificação', example: 'Ctrl+A ,' },
          { key: 'Prefix + n / p', desc: 'Próxima / janela anterior', when: 'Navegar entre janelas', example: 'Ctrl+A n / Ctrl+A p' },
          { key: 'Prefix + 0..9', desc: 'Ir para janela N', when: 'Pular para janela específica', example: 'Ctrl+A 2' },
          { key: 'Prefix + w', desc: 'Lista de janelas', when: 'Ver todas as janelas abertas', example: 'Ctrl+A w' },
          { key: 'Prefix + &', desc: 'Fechar janela', when: 'Fechar janela atual', example: 'Ctrl+A &' },
          { key: 'Prefix + |', desc: 'Split vertical', when: 'Dividir terminal na vertical', example: 'Ctrl+A |' },
          { key: 'Prefix + -', desc: 'Split horizontal', when: 'Dividir terminal na horizontal', example: 'Ctrl+A -' },
          { key: 'Prefix + h/j/k/l', desc: 'Navegar painéis (vim)', when: 'Mover foco entre painéis', example: 'Ctrl+A h' },
          { key: 'Prefix + H/J/K/L', desc: 'Redimensionar painéis', when: 'Ajustar tamanho dos painéis', example: 'Ctrl+A L' },
          { key: 'Prefix + z', desc: 'Zoom no painel', when: 'Maximizar/restaurar painel', example: 'Ctrl+A z' },
          { key: 'Prefix + x', desc: 'Fechar painel', when: 'Fechar painel atual', example: 'Ctrl+A x' },
          { key: 'Prefix + q', desc: 'Mostrar números dos painéis', when: 'Identificar painéis rapidamente', example: 'Ctrl+A q' },
          { key: 'Prefix + r', desc: 'Recarregar config', when: 'Após editar ~/.tmux.conf', example: 'Ctrl+A r' },
          { key: 'Prefix + d', desc: 'Detach da sessão', when: 'Desconectar (sessão continua rodando)', example: 'Ctrl+A d' },
          { key: 'Prefix + s', desc: 'Lista de sessões', when: 'Ver sessões ativas', example: 'Ctrl+A s' },
          { key: 'Prefix + $', desc: 'Renomear sessão', when: 'Nomear sessão', example: 'Ctrl+A $' },
          { key: 'Prefix + [', desc: 'Modo copy', when: 'Copiar texto do terminal', example: 'Ctrl+A [' },
          { key: 'Prefix + a', desc: 'Synchronize-panes toggle', when: 'Enviar comandos para todos os painéis', example: 'Ctrl+A a' }
        ]
      },
      {
        title: 'Plugins',
        level: 'intermediate',
        cmds: [
          { key: 'Prefix + o', desc: 'tmux-sessionx: gerenciador de sessões', when: 'Trocar de sessão ou diretório', example: 'Ctrl+A o' },
          { key: 'Prefix + g', desc: 'LazyGit em popup (95%)', when: 'Gerenciar git dentro do tmux', example: 'Ctrl+A g' },
          { key: 'Prefix + f', desc: 'FZF file picker em nova janela', when: 'Encontrar arquivo rapidamente', example: 'Ctrl+A f' },
          { key: 'Prefix + Ctrl+F', desc: 'FZF file picker em popup (60%)', when: 'File picker sem sair do contexto', example: 'Ctrl+A Ctrl+F' },
          { key: 'Prefix + Ctrl+P', desc: 'Popup scratchpad persistente', when: 'Área de trabalho temporária', example: 'Ctrl+A Ctrl+P' },
          { key: 'Prefix + u', desc: 'Extrair URLs do histórico', when: 'Abrir URLs encontradas no terminal', example: 'Ctrl+A u' },
          { key: 'Prefix + ?', desc: 'Buscar no histórico do painel', when: 'Procurar texto no scrollback', example: 'Ctrl+A ?' },
          { key: 'Prefix + p', desc: 'Projeto picker via FZF', when: 'Abrir diretório de projeto', example: 'Ctrl+A p' },
          { key: 'Prefix + S', desc: 'Criar sessões de projeto', when: 'Auto-criar sessões para projetos conhecidos', example: 'Ctrl+A S' },
          { key: 'Prefix + I', desc: 'Instalar plugins via TPM', when: 'Instalar plugins novos', example: 'Ctrl+A I' },
          { key: 'Prefix + U', desc: 'Atualizar plugins via TPM', when: 'Atualizar todos os plugins', example: 'Ctrl+A U' }
        ]
      },
      {
        title: 'AI no Tmux',
        level: 'intermediate',
        cmds: [
          { key: 'Prefix + D', desc: 'Layout Dev (nvim + git + terminal)', when: 'Iniciar sessão de desenvolvimento', example: 'Ctrl+A D' },
          { key: 'Prefix + C', desc: 'Abrir Codex no split', when: 'Usar Codex AI integrado', example: 'Ctrl+A C' },
          { key: 'Prefix + O', desc: 'Abrir OpenCode no split', when: 'Usar OpenCode AI integrado', example: 'Ctrl+A O' },
          { key: 'Prefix + A', desc: 'Abrir Claude no split', when: 'Usar Claude AI integrado', example: 'Ctrl+A A' }
        ]
      },
      {
        title: 'Copy Mode (Vi)',
        level: 'advanced',
        cmds: [
          { key: 'Prefix + [', desc: 'Entrar no copy mode', when: 'Navegar e copiar texto do terminal', example: 'Ctrl+A [' },
          { key: 'v', desc: 'Iniciar seleção (no copy mode)', when: 'Selecionar texto para copiar', example: 'v' },
          { key: 'y', desc: 'Copiar seleção (no copy mode)', when: 'Copiar texto selecionado', example: 'y' },
          { key: 'Escape', desc: 'Sair do copy mode', when: 'Voltar ao modo normal', example: 'Escape' }
        ]
      }
    ]
  },
  {
    id: 'herdr',
    name: 'Herdr',
    icon: '⟁',
    tagline: 'Agent multiplexer no terminal',
    badge: 'AI',
    intro: 'Herdr é um multiplexador para AI agents (opencode, codex, antigravity). Diferente do tmux que é para shells genéricos, Herdr gerencia sessões de agentes com sidebar, restore automático, e acesso remoto via SSH.',
    config: 'terminal/herdr/config.toml',
    shortcuts: [
      { keys: 'Ctrl+B c', action: 'Nova aba', context: 'Abas' },
      { keys: 'Ctrl+B n / p', action: 'Próxima / Anterior aba', context: 'Abas' },
      { keys: 'Ctrl+B h/j/k/l', action: 'Navegar painéis', context: 'Panes' },
      { keys: 'Ctrl+B v', action: 'Split vertical', context: 'Panes' },
      { keys: 'Ctrl+B -', action: 'Split horizontal', context: 'Panes' },
      { keys: 'Ctrl+B w', action: 'Seletor de workspace', context: 'Workspaces' },
      { keys: 'Ctrl+B b', action: 'Toggle sidebar', context: 'UI' },
      { keys: 'Ctrl+B q', action: 'Detach', context: 'Sessões' }
    ],
    sections: [
      {
        title: 'Nativo do Herdr',
        level: 'basic',
        tip: { title: 'Herdr vs Tmux', content: 'Herdr é para AI agents (opencode, codex). Tmux é para shells/dev genérico. Prefixos diferentes: Herdr `Ctrl+B`, Tmux `Ctrl+A`.' },
        cmds: [
          { key: 'hx', desc: 'Atalho para herdr', when: 'Iniciar sessão de agente', example: 'hx' },
          { key: 'Ctrl+B c', desc: 'Nova aba', when: 'Criar nova aba de trabalho', example: 'Ctrl+B c' },
          { key: 'Ctrl+B n / p', desc: 'Próxima / Anterior aba', when: 'Navegar entre abas', example: 'Ctrl+B n' },
          { key: 'Ctrl+B 1..9', desc: 'Ir para aba N', when: 'Pular para aba específica', example: 'Ctrl+B 2' },
          { key: 'Ctrl+B v', desc: 'Split vertical', when: 'Dividir terminal na vertical', example: 'Ctrl+B v' },
          { key: 'Ctrl+B -', desc: 'Split horizontal', when: 'Dividir terminal na horizontal', example: 'Ctrl+B -' },
          { key: 'Ctrl+B h/j/k/l', desc: 'Navegar painéis', when: 'Mover foco entre painéis', example: 'Ctrl+B h' },
          { key: 'Ctrl+B x', desc: 'Fechar painel', when: 'Fechar painel atual', example: 'Ctrl+B x' },
          { key: 'Ctrl+B z', desc: 'Zoom no painel', when: 'Maximizar/restaurar painel', example: 'Ctrl+B z' },
          { key: 'Ctrl+B w', desc: 'Seletor de workspace', when: 'Trocar entre workspaces', example: 'Ctrl+B w' },
          { key: 'Ctrl+B Shift+N', desc: 'Novo workspace', when: 'Criar novo workspace', example: 'Ctrl+B Shift+N' },
          { key: 'Ctrl+B Shift+W', desc: 'Renomear workspace', when: 'Nomear workspace', example: 'Ctrl+B Shift+W' },
          { key: 'Ctrl+B Shift+D', desc: 'Fechar workspace', when: 'Fechar workspace atual', example: 'Ctrl+B Shift+D' },
          { key: 'Ctrl+B b', desc: 'Toggle sidebar', when: 'Ver estado dos agents', example: 'Ctrl+B b' },
          { key: 'Ctrl+B g', desc: 'Session navigator', when: 'Navegar entre sessões', example: 'Ctrl+B g' },
          { key: 'Ctrl+B [', desc: 'Copy mode', when: 'Copiar texto do terminal', example: 'Ctrl+B [' },
          { key: 'Ctrl+B ?', desc: 'Help', when: 'Ver todos os atalhos', example: 'Ctrl+B ?' },
          { key: 'Ctrl+B q', desc: 'Detach', when: 'Desconectar da sessão', example: 'Ctrl+B q' }
        ]
      },
      {
        title: 'Acesso Remoto',
        level: 'intermediate',
        tip: { title: 'Agentes funcionando remoto', content: 'Herdr permite que agents rodem em um servidor remoto enquanto você controla localmente. O UI é transmitido via SSH.' },
        cmds: [
          { key: 'herdr --remote <host>', desc: 'Conectar a sessão remota', when: 'Acessar agents em servidor', example: 'herdr --remote workbox' },
          { key: 'herdr --remote ssh://user@host:port', desc: 'Conectar com porta customizada', when: 'SSH não padrão', example: 'herdr --remote ssh://patrese@server:2222' },
          { key: 'herdr --remote <host> --session <nome>', desc: 'Sessão remota nomeada', when: 'Acessar sessão específica', example: 'herdr --remote workbox --session agents' },
          { key: 'herdr --remote <host> --handoff', desc: 'Handoff para sessão ativa', when: 'Transferir controle de sessão rodando', example: 'herdr --remote workbox --handoff' },
          { key: 'ssh-add + herdr --remote <host>', desc: 'Autenticação via ssh-agent', when: 'Chave SSH com passphrase', example: 'ssh-add && herdr --remote workbox' }
        ]
      },
      {
        title: 'Config SSH Remoto',
        level: 'advanced',
        cmds: [
          { key: '[remote] manage_ssh_config = true', desc: 'Gerenciar SSH config automaticamente', when: 'Configuração padrão (recomendado)', example: 'Gerencia keepalive e control socket' },
          { key: '[remote] manage_ssh_config = false', desc: 'Usar SSH plain', when: 'Controle manual do SSH', example: 'Sem config temporário' },
          { key: 'Host workbox', desc: 'Definir host no ~/.ssh/config', when: 'Evitar digitar endereço completo', example: 'HostName server.example.com' },
          { key: 'HERDR_REMOTE_BINARY', desc: 'Binary customizada para remote', when: 'Build local ou custom', example: 'HERDR_REMOTE_BINARY=target/release/herdr' }
        ]
      }
    ]
  },
  {
    id: 'nvim',
    name: 'Neovim',
    icon: '◈',
    tagline: 'Neovim + LazyVim',
    badge: 'Editor',
    intro: 'Neovim configurado com LazyVim como base. Inclui plugins para git, busca, autocomplete, e integração com AI (OpenCode). Leader key = Space.',
    config: 'editors/nvim/',
    shortcuts: [
      { keys: 'Ctrl+h/j/k/l', action: 'Ir para janela esquerda/inferior/superior/direita', context: 'Navegação' },
      { keys: 'Leader + -', action: 'Split horizontal', context: 'Splits' },
      { keys: 'Leader + |', action: 'Split vertical', context: 'Splits' },
      { keys: 'Leader + wm', action: 'Toggle zoom', context: 'Splits' },
      { keys: 'Shift+h / Shift+l', action: 'Buffer anterior/próximo', context: 'Buffers' },
      { keys: 'Alt+j / Alt+k', action: 'Mover linha para baixo/cima', context: 'Edição' },
      { keys: 'Leader + <space>', action: 'Buscar arquivos (Snacks Picker)', context: 'Busca' },
      { keys: 'Leader + sg', action: 'Live grep (buscar texto)', context: 'Busca' },
      { keys: 'Leader + gg', action: 'Abrir LazyGit', context: 'Git' },
      { keys: 'Leader + ot', action: 'Toggle embedded OpenCode', context: 'AI' }
    ],
    sections: [
      {
        title: 'Navegação e Splits',
        level: 'basic',
        tip: { title: 'Leader key', content: 'Leader é `Space`. Todos os atalhos abaixo usam `Leader` = `Space`.' },
        cmds: [
          { key: 'Ctrl+h/j/k/l', desc: 'Navegar entre splits (smart-splits)', when: 'Mover foco entre janelas', example: 'Ctrl+H vai para janela da esquerda' },
          { key: 'Alt+h/j/k/l', desc: 'Navegar entre splits (alternativo)', when: 'Mesmo que Ctrl+h/j/k/l', example: 'Alt+H vai para janela da esquerda' },
          { key: 'Alt+Shift+h/j/k/l', desc: 'Redimensionar splits', when: 'Ajustar tamanho das janelas', example: 'Alt+Shift+L aumenta janela da direita' },
          { key: 'Leader + -', desc: 'Split horizontal', when: 'Dividir janela na horizontal', example: 'Space -' },
          { key: 'Leader + |', desc: 'Split vertical', when: 'Dividir janela na vertical', example: 'Space |' },
          { key: 'Leader + wm', desc: 'Toggle zoom', when: 'Maximizar/restaurar janela', example: 'Space wm' },
          { key: 'Shift+h / Shift+l', desc: 'Buffer anterior/próximo', when: 'Trocar entre buffers abertos', example: 'Shift+H / Shift+L' }
        ]
      },
      {
        title: 'Busca e Arquivos',
        level: 'basic',
        cmds: [
          { key: 'Leader + <space>', desc: 'Smart file find (Snacks Picker)', when: 'Abrir arquivo rapidamente', example: 'Space Space' },
          { key: 'Leader + sf', desc: 'Find files', when: 'Listar todos os arquivos', example: 'Space s f' },
          { key: 'Leader + sg', desc: 'Live grep (buscar texto no projeto)', when: 'Encontrar onde uma função/variável é usada', example: 'Space s g' },
          { key: 'Leader + sb', desc: 'Buffers abertos', when: 'Trocar entre arquivos abertos', example: 'Space s b' },
          { key: 'Leader + sh', desc: 'Help tags', when: 'Buscar ajuda do vim', example: 'Space s h' },
          { key: 'Leader + sk', desc: 'Keymaps search', when: 'Buscar atalho específico', example: 'Space s k' },
          { key: 'Leader + sr', desc: 'Resume last picker', when: 'Reabrir última busca', example: 'Space s r' },
          { key: 'Leader + e', desc: 'File explorer (sidebar)', when: 'Navegar estrutura de pastas', example: 'Space e' }
        ]
      },
      {
        title: 'Git',
        level: 'intermediate',
        cmds: [
          { key: 'Leader + gg', desc: 'Abrir LazyGit', when: 'Gerenciar git visualmente', example: 'Space g g' },
          { key: 'Leader + gD', desc: 'Diffview open', when: 'Ver diff visual de mudanças', example: 'Space g D' },
          { key: 'Leader + gH', desc: 'Diffview file history', when: 'Ver histórico de mudanças do arquivo', example: 'Space g H' },
          { key: 'Leader + gC', desc: 'Diffview close', when: 'Fechar diffview', example: 'Space g C' },
          { key: 'Leader + gb', desc: 'Git blame da linha', when: 'Ver quem modificou a linha', example: 'Space g b' },
          { key: 'Leader + gl', desc: 'Git log', when: 'Ver histórico de commits', example: 'Space g l' }
        ]
      },
      {
        title: 'Diagnostics e LSP',
        level: 'intermediate',
        cmds: [
          { key: 'Leader + xx', desc: 'Toggle diagnostics panel', when: 'Ver todos os erros do projeto', example: 'Space x x' },
          { key: 'Leader + xX', desc: 'Diagnostics do buffer', when: 'Ver erros do arquivo atual', example: 'Space x X' },
          { key: 'Leader + cs', desc: 'Symbols panel', when: 'Ver símbolos do arquivo', example: 'Space c s' },
          { key: 'Leader + cS', desc: 'LSP panel', when: 'Ver status do LSP', example: 'Space c S' },
          { key: 'K', desc: 'Hover or diagnostics', when: 'Ver documentação/erro da linha', example: 'K' },
          { key: 'Leader + ca', desc: 'Code action', when: 'Ações inteligentes no código', example: 'Space c a' },
          { key: 'Leader + cd', desc: 'Line diagnostics', when: 'Ver detalhes do erro', example: 'Space c d' },
          { key: 'Leader + cI', desc: 'AI fix diagnostic', when: 'Enviar erro para IA corrigir', example: 'Space c I' },
          { key: ']d / [d', desc: 'Next / Previous diagnostic', when: 'Navegar entre erros', example: ']d / [d' }
        ]
      },
      {
        title: 'OpenCode (AI)',
        level: 'intermediate',
        cmds: [
          { key: 'Leader + ot', desc: 'Toggle embedded OpenCode', when: 'Usar AI sem sair do nvim', example: 'Space o t' },
          { key: 'Leader + oa', desc: 'Ask sobre o cursor', when: 'Perguntar sobre código selecionado', example: 'Space o a' },
          { key: 'Leader + oe', desc: 'Explain código sob cursor', when: 'Entender o que o código faz', example: 'Space o e' },
          { key: 'Leader + o+', desc: 'Add buffer/selection to prompt', when: 'Incluir código no contexto', example: 'Space o +' },
          { key: 'Leader + on', desc: 'New opencode session', when: 'Iniciar nova sessão de AI', example: 'Space o n' },
          { key: 'Leader + os', desc: 'Select prompt', when: 'Selecionar tipo de prompt', example: 'Space o s' },
          { key: 'Shift+Ctrl+U / D', desc: 'Scroll messages', when: 'Navegar mensagens do AI', example: 'Shift+Ctrl+U / D' }
        ]
      },
      {
        title: 'Multi-Cursor e Edição',
        level: 'advanced',
        cmds: [
          { key: 'Ctrl+n', desc: 'Multi-select word under cursor', when: 'Selecionar múltiplas ocorrências', example: 'Ctrl+n seleciona próxima ocorrência' },
          { key: 'Ctrl+Down / Ctrl+Up', desc: 'Add cursor down/up', when: 'Adicionar cursor nas linhas', example: 'Ctrl+Down adiciona cursor na linha abaixo' },
          { key: 'ga', desc: 'Align (mini.align)', when: 'Alinhar texto', example: 'ga + motion' },
          { key: 'gA', desc: 'Align with preview', when: 'Alinhar com preview', example: 'gA + motion' },
          { key: 'Leader + a', desc: 'Aerial toggle (code outline)', when: 'Ver estrutura do código', example: 'Space a' },
          { key: 'Leader + fs', desc: 'Search symbols', when: 'Buscar símbolo específico', example: 'Space f s' }
        ]
      },
      {
        title: 'Terminal',
        level: 'basic',
        cmds: [
          { key: 'Leader + ft', desc: 'Toggle terminal', when: 'Abrir/fechar terminal integrado', example: 'Space f t' },
          { key: 'Leader + ur', desc: 'Runner terminal (bottom 30%)', when: 'Abrir terminal de execução', example: 'Space u r' },
          { key: 'lg', desc: 'LazyGit (TUI externo)', when: 'Abrir lazygit em janela externa', example: 'lg' }
        ]
      }
    ]
  },
  {
    id: 'fzf',
    name: 'FZF',
    icon: '⊕',
    tagline: 'Busca fuzzy para arquivos, histórico e diretórios',
    badge: 'Picker',
    intro: 'FZF é um finder fuzzy que integra com o shell para buscar arquivos, histórico, diretórios e mais. Configurado com preview de conteúdo e atalhos globais.',
    config: 'terminal/fzf/options.zsh, terminal/fzf/setup.zsh',
    shortcuts: [
      { keys: 'Ctrl+T', action: 'File picker com preview', context: 'Global' },
      { keys: 'Ctrl+R', action: 'History picker (Atuin)', context: 'Global' },
      { keys: 'Alt+C', action: 'Directory navigator', context: 'Global' },
      { keys: 'Tab', action: 'Selecionar múltiplos itens', context: 'Dentro do FZF' },
      { keys: 'Ctrl+Space', action: 'Toggle preview', context: 'Dentro do FZF' },
      { keys: 'Ctrl+U / Ctrl+D', action: 'Preview meia página acima/abaixo', context: 'Dentro do FZF' },
      { keys: 'Ctrl+Y', action: 'Copiar para clipboard', context: 'Dentro do FZF' },
      { keys: 'Alt+S', action: 'Abrir no VS Code', context: 'Dentro do FZF' },
      { keys: 'Alt+E', action: 'Abrir no editor ($EDITOR)', context: 'Dentro do FZF' }
    ],
    sections: [
      {
        title: 'Atalhos Globais',
        level: 'basic',
        cmds: [
          { key: 'Ctrl+T', desc: 'File picker com preview (bat)', when: 'Encontrar e selecionar arquivo', example: 'Ctrl+T → busque → Enter insere path' },
          { key: 'Ctrl+R', desc: 'History picker (Atuin)', when: 'Buscar no histórico de comandos', example: 'Ctrl+R → digite "git" → Enter executa' },
          { key: 'Alt+C', desc: 'Directory navigator (fd)', when: 'Encontrar e navegar para diretório', example: 'Alt+C → busque "proj" → Enter faz cd' }
        ]
      },
      {
        title: 'Base Instalada com FZF',
        level: 'intermediate',
        cmds: [
          { key: 'fd <pattern>', desc: 'Busca de arquivos/diretórios rápida', when: 'Encontrar paths sem usar find', example: 'fd zshrc' },
          { key: 'fd -t d <pattern>', desc: 'Buscar apenas diretórios', when: 'Encontrar pasta específica', example: 'fd -t d nvim' },
          { key: 'rg <pattern>', desc: 'Busca textual rápida no conteúdo', when: 'Achar texto em arquivos', example: 'rg load_plugins' },
          { key: 'bat <file>', desc: 'Cat com syntax highlight', when: 'Ler arquivo melhor formatado', example: 'bat install.sh' },
          { key: 'eza', desc: 'Listagem moderna de arquivos', when: 'Substituir ls com metadados melhores', example: 'eza -la --icons' }
        ]
      },
      {
        title: 'Dentro do FZF',
        level: 'basic',
        tip: { title: 'Dica', content: 'Use Tab para selecionar múltiplos arquivos. Ctrl+Space abre/fecha o preview.' },
        cmds: [
          { key: 'Tab', desc: 'Selecionar múltiplos itens', when: 'Selecionar vários arquivos de uma vez', example: 'Tab → selecione → Enter' },
          { key: 'Shift+Tab', desc: 'Desselecionar item', when: 'Remover item da seleção', example: 'Shift+Tab no item selecionado' },
          { key: 'Ctrl+Space', desc: 'Toggle preview', when: 'Ver/esconder preview do arquivo', example: 'Ctrl+Space' },
          { key: 'Ctrl+U', desc: 'Preview half page up', when: 'Scroll preview para cima', example: 'Ctrl+U' },
          { key: 'Ctrl+D', desc: 'Preview half page down', when: 'Scroll preview para baixo', example: 'Ctrl+D' },
          { key: 'Ctrl+Y', desc: 'Copiar para clipboard', when: 'Copiar seleção', example: 'Ctrl+Y' },
          { key: 'Alt+S', desc: 'Abrir no VS Code', when: 'Abrir arquivo no editor gráfico', example: 'Alt+S' },
          { key: 'Alt+E', desc: 'Abrir no editor ($EDITOR)', when: 'Abrir arquivo no nvim', example: 'Alt+E' },
          { key: 'Ctrl+/ , Alt+A', desc: 'Toggle seleção de todos', when: 'Selecionar/desselecionar tudo', example: 'Ctrl+/' },
          { key: 'Enter', desc: 'Confirmar seleção', when: 'Executar com a seleção', example: 'Enter' }
        ]
      }
    ]
  },
  {
    id: 'atuin',
    name: 'Atuin',
    icon: '⏱',
    tagline: 'Shell history com sync, busca fuzzy e estatísticas',
    badge: 'History',
    intro: 'Atuin substitui o histórico padrão do shell com busca fuzzy, sync entre máquinas, e estatísticas de uso. Substitui Ctrl+R do shell por uma interface rica.',
    config: 'terminal/atuin/config.toml',
    shortcuts: [
      { keys: 'Ctrl+R', action: 'Busca fuzzy no histórico', context: 'Global' },
      { keys: '↑', action: 'Histórico filtrado pelo prefixo', context: 'Linha de comando' },
      { keys: '↓', action: 'Próximo comando no histórico', context: 'Linha de comando' }
    ],
    sections: [
      {
        title: 'Nativo do Atuin',
        level: 'basic',
        cmds: [
          { key: 'Ctrl+R', desc: 'Busca fuzzy no histórico', when: 'Encontrar comando anterior', example: 'Ctrl+R → digite "docker" → veja todos os comandos docker' },
          { key: '↑', desc: 'Comando anterior filtrado por diretório', when: 'Navegar histórico do diretório atual', example: 'Digite "git" → ↑ navega apenas comandos git' },
          { key: '↓', desc: 'Próximo comando no histórico', when: 'Avançar no histórico', example: '↓' },
          { key: 'Enter', desc: 'Executar comando selecionado', when: 'Confirmar e executar', example: 'Enter executa o comando' },
          { key: 'Tab', desc: 'Inserir comando sem executar', when: 'Editar antes de executar', example: 'Tab insere na linha de comando' }
        ]
      },
      {
        title: 'Comandos CLI',
        level: 'intermediate',
        cmds: [
          { key: 'atuin stats', desc: 'Estatísticas do histórico', when: 'Ver comandos mais usados', example: 'atuin stats' },
          { key: 'atuin history list', desc: 'Lista histórico completo', when: 'Ver todos os comandos executados', example: 'atuin history list' },
          { key: 'atuin search', desc: 'Busca no histórico', when: 'Buscar comandos específicos', example: 'atuin search "git commit"' },
          { key: 'atuin search --cwd <dir>', desc: 'Busca por diretório', when: 'Filtrar histórico por diretório', example: 'atuin search --cwd ~/projeto' },
          { key: 'atuin search --before <date>', desc: 'Busca por data', when: 'Filtrar por período', example: 'atuin search --before 2026-01-01' },
          { key: 'atuin import', desc: 'Importar histórico do shell', when: 'Migrar histórico existente', example: 'atuin import' },
          { key: 'atuin login', desc: 'Login para sync', when: 'Sincronizar entre máquinas', example: 'atuin login' },
          { key: 'atuin sync', desc: 'Sincronizar histórico', when: 'Force sync agora', example: 'atuin sync' }
        ]
      },
      {
        title: 'Atalhos no Atuin UI',
        level: 'advanced',
        cmds: [
          { key: 'Ctrl+R', desc: 'Iniciar busca', when: 'Abrir interface de busca', example: 'Ctrl+R' },
          { key: 'Ctrl+Y', desc: 'Copiar comando', when: 'Copiar para clipboard', example: 'Ctrl+Y' },
          { key: 'Ctrl+O', desc: 'Insere e executa', when: 'Executar comando selecionado', example: 'Ctrl+O' },
          { key: 'Ctrl+Space', desc: 'Toggle seleção', when: 'Selecionar múltiplos comandos', example: 'Ctrl+Space' },
          { key: '↑/↓', desc: 'Navegar resultados', when: 'Mover entre comandos', example: '↑↓' },
          { key: 'Enter', desc: 'Inserir na linha de comando', when: 'Usar comando sem executar', example: 'Enter' },
          { key: 'Escape', desc: 'Fechar Atuin', when: 'Cancelar busca', example: 'Escape' }
        ]
      }
    ]
  },
  {
    id: 'docker',
    name: 'Docker',
    icon: '⬡',
    tagline: 'Containers, compose e limpeza',
    badge: 'DevOps',
    intro: 'Aliases para Docker que simplificam operações comuns: gerenciar containers, compose, imagens, e limpeza. Inclui seleção via FZF para operações em lote.',
    config: 'shell/zsh/aliases/docker.zsh',
    shortcuts: [],
    sections: [
      {
        title: 'Aliases Básicos',
        level: 'basic',
        cmds: [
          { key: 'dps', desc: 'docker ps (containers rodando)', when: 'Ver containers ativos', example: 'dps' },
          { key: 'dpsa', desc: 'docker ps -a (todos os containers)', when: 'Ver todos os containers', example: 'dpsa' },
          { key: 'dcup', desc: 'docker compose up -d', when: 'Subir serviços', example: 'dcup' },
          { key: 'dcdown', desc: 'docker compose down', when: 'Parar e remover serviços', example: 'dcdown' },
          { key: 'dclogs', desc: 'docker compose logs -f', when: 'Ver logs em tempo real', example: 'dclogs' },
          { key: 'dcps', desc: 'docker compose ps', when: 'Ver status dos serviços', example: 'dcps' }
        ]
      },
      {
        title: 'Operações Diretas',
        level: 'intermediate',
        cmds: [
          { key: 'dexin <container>', desc: 'Entra no container (bash/sh auto)', when: 'Debugar dentro de um container', example: 'dexin nginx' },
          { key: 'dlf <container>', desc: 'Logs ao vivo', when: 'Monitorar logs de um container', example: 'dlf nginx' },
          { key: 'dport <container>', desc: 'Mostra portas mapeadas', when: 'Ver portas expostas', example: 'dport nginx' },
          { key: 'dip <container>', desc: 'Mostrar IP do container', when: 'Inspecionar rede do container', example: 'dip nginx' },
          { key: 'dinspect <container>', desc: 'docker inspect com jq quando disponível', when: 'Ver metadados completos do container', example: 'dinspect nginx' },
          { key: 'dtopc', desc: 'docker stats seletivo via FZF', when: 'Monitorar recursos de containers específicos', example: 'dtopc' }
        ]
      },
      {
        title: 'Compose Helpers',
        level: 'intermediate',
        cmds: [
          { key: 'dcbuild', desc: 'docker compose build', when: 'Rebuildar imagens do compose', example: 'dcbuild' },
          { key: 'dcrestart', desc: 'docker compose restart', when: 'Reiniciar serviços do compose', example: 'dcrestart' }
        ]
      },
      {
        title: 'FZF Interativo',
        level: 'intermediate',
        cmds: [
          { key: 'dstartch', desc: 'Inicia containers parados (multi)', when: 'Iniciar múltiplos containers', example: 'dstartch' },
          { key: 'drmimg', desc: 'Remove imagens (multi)', when: 'Limpar imagens antigas', example: 'drmimg' }
        ]
      },
      {
        title: 'Limpeza',
        level: 'advanced',
        cmds: [
          { key: 'dprune', desc: 'docker system prune -f', when: 'Limpar recursos órfãos', example: 'dprune' },
          { key: 'dprune-all', desc: 'docker system prune -af', when: 'Limpeza agressiva de imagens/cache', example: 'dprune-all' },
          { key: 'dstopall', desc: 'Para todos os containers', when: 'Parar tudo rapidamente', example: 'dstopall' },
          { key: 'dcleanall', desc: 'Limpeza total com confirmação explícita', when: 'Resetar Docker quase por completo', example: 'dcleanall' },
          { key: 'drmalli', desc: 'Remover todos os containers com confirmação', when: 'Limpar todos os containers existentes', example: 'drmalli' },
          { key: 'dusage', desc: 'docker system df', when: 'Medir uso de disco do Docker', example: 'dusage' }
        ]
      }
    ]
  },
  {
    id: 'ghostty',
    name: 'Ghostty',
    icon: '◈',
    tagline: 'Terminal GPU-accelerated',
    badge: 'Terminal',
    intro: 'Ghostty é um terminal GPU-accelerado com suporte a splits, quick terminal (quake-style), e customização avançada. Alternativa moderna a terminais tradicionais.',
    config: 'terminal/ghostty/local.ghostty',
    shortcuts: [
      { keys: 'Ctrl+Shift+Enter', action: 'Novo split (auto)', context: 'Splits' },
      { keys: 'Ctrl+Shift+H/J/K/L', action: 'Navegar entre splits', context: 'Splits' },
      { keys: 'Ctrl+Shift+Z', action: 'Toggle zoom split', context: 'Splits' },
      { keys: 'Ctrl+Shift+P', action: 'Paleta de comandos', context: 'UI' },
      { keys: 'Ctrl+Backquote', action: 'Quick terminal (quake)', context: 'UI' },
      { keys: 'Ctrl+G > V', action: 'Split à direita', context: 'Sequência' },
      { keys: 'Ctrl+G > S', action: 'Split abaixo', context: 'Sequência' },
      { keys: 'Ctrl+G > Z', action: 'Toggle zoom', context: 'Sequência' },
      { keys: 'Ctrl+G > E', action: 'Equalize splits', context: 'Sequência' },
      { keys: 'Ctrl+G > R', action: 'Recarregar config', context: 'Sequência' }
    ],
    sections: [
      {
        title: 'Nativo do Ghostty',
        level: 'basic',
        cmds: [
          { key: 'Ctrl+Shift+Enter', desc: 'Novo split (direção automática)', when: 'Dividir terminal', example: 'Ctrl+Shift+Enter' },
          { key: 'Ctrl+Enter', desc: 'Nova linha no split atual (sem trocar foco)', when: 'Enviar Enter sem mudar de split', example: 'Ctrl+Enter' },
          { key: 'Ctrl+Shift+H/J/K/L', desc: 'Navegar entre splits', when: 'Mover foco entre divisões', example: 'Ctrl+Shift+H vai para esquerda' },
          { key: 'Ctrl+Shift+Z', desc: 'Toggle zoom split', when: 'Maximizar/restaurar split', example: 'Ctrl+Shift+Z' },
          { key: 'Ctrl+Shift+Up/Down', desc: 'Jump to prompt', when: 'Navegar entre prompts', example: 'Ctrl+Shift+Up' },
          { key: 'Ctrl+Shift+P', desc: 'Command palette', when: 'Acessar comandos do terminal', example: 'Ctrl+Shift+P' },
          { key: 'Ctrl+Shift+O', desc: 'Tab overview', when: 'Ver overview de abas', example: 'Ctrl+Shift+O' },
          { key: 'Ctrl+Shift+F', desc: 'Start search', when: 'Buscar no terminal', example: 'Ctrl+Shift+F' },
          { key: 'Ctrl+Shift+X', desc: 'Toggle read-only', when: 'Travar/destravar terminal', example: 'Ctrl+Shift+X' },
          { key: 'Ctrl+Backquote', desc: 'Quick terminal (quake-style)', when: 'Abrir terminal flutuante', example: 'Ctrl+`' }
        ]
      },
      {
        title: 'Sequências Ctrl+G',
        level: 'basic',
        tip: { title: 'Sequência', content: 'Pressione `Ctrl+G`, solte, depois pressione a tecla indicada.' },
        cmds: [
          { key: 'Ctrl+G > V', desc: 'Split à direita', when: 'Dividir terminal verticalmente', example: 'Ctrl+G → V' },
          { key: 'Ctrl+G > S', desc: 'Split abaixo', when: 'Dividir terminal horizontalmente', example: 'Ctrl+G → S' },
          { key: 'Ctrl+G > Z', desc: 'Toggle zoom', when: 'Maximizar/restaurar painel', example: 'Ctrl+G → Z' },
          { key: 'Ctrl+G > E', desc: 'Equalize splits', when: 'Igualar tamanho dos splits', example: 'Ctrl+G → E' },
          { key: 'Ctrl+G > R', desc: 'Recarregar config', when: 'Após editar config do ghostty', example: 'Ctrl+G → R' }
        ]
      }
    ]
  },
  {
    id: 'television',
    name: 'Television',
    icon: '◈',
    tagline: 'Picker TUI multi-channel',
    badge: 'Picker',
    intro: 'Television é um picker TUI com múltiplos canais para arquivos, branches git, aliases, e mais. Diferente do FZF, tem canais dedicados com preview e ações específicas.',
    config: 'terminal/television/config.toml',
    shortcuts: [
      { keys: 'Ctrl+Alt+T', action: 'Smart autocomplete no shell', context: 'Global' },
      { keys: 'Ctrl+Alt+R', action: 'History picker', context: 'Global' }
    ],
    sections: [
      {
        title: 'Nativo do Television',
        level: 'basic',
        cmds: [
          { key: 'tv', desc: 'Abre no canal padrão (files)', when: 'Iniciar picker de arquivos', example: 'tv' },
          { key: 'tv <canal>', desc: 'Abrir canal específico', when: 'Acessar canal direto', example: 'tv git-branch' },
          { key: 'Esc', desc: 'Sair', when: 'Fechar television', example: 'Esc' },
          { key: 'Ctrl+C', desc: 'Sair', when: 'Fechar television', example: 'Ctrl+C' },
          { key: '↑/↓ ou Ctrl+P/Ctrl+N', desc: 'Navegar resultados', when: 'Mover entre itens', example: '↑↓' },
          { key: 'Tab', desc: 'Toggle seleção (próximo)', when: 'Selecionar item e ir para próximo', example: 'Tab' },
          { key: 'Shift+Tab', desc: 'Toggle seleção (anterior)', when: 'Selecionar item e ir para anterior', example: 'Shift+Tab' },
          { key: 'Enter', desc: 'Confirmar seleção', when: 'Executar ação do item', example: 'Enter' },
          { key: 'Ctrl+U / Ctrl+D', desc: 'Scroll preview', when: 'Navegar no preview', example: 'Ctrl+U / Ctrl+D' },
          { key: 'Ctrl+F', desc: 'Cycle previews', when: 'Alternar modos de preview', example: 'Ctrl+F' },
          { key: 'Ctrl+Y', desc: 'Copiar para clipboard', when: 'Copiar item selecionado', example: 'Ctrl+Y' },
          { key: 'Ctrl+S', desc: 'Cycle sources', when: 'Alternar fonte de dados', example: 'Ctrl+S' },
          { key: 'Ctrl+R', desc: 'Toggle remote control', when: 'Modo controle remoto', example: 'Ctrl+R' },
          { key: 'Ctrl+X', desc: 'Action picker', when: 'Ver ações disponíveis', example: 'Ctrl+X' },
          { key: 'Ctrl+O', desc: 'Toggle preview', when: 'Mostrar/esconder preview', example: 'Ctrl+O' },
          { key: 'F9', desc: 'Toggle help', when: 'Ver ajuda', example: 'F9' },
          { key: 'F10', desc: 'Toggle status bar', when: 'Mostrar/esconder barra de status', example: 'F10' },
          { key: 'Ctrl+T', desc: 'Toggle layout', when: 'Alternar layout', example: 'Ctrl+T' }
        ]
      },
      {
        title: 'Canais e Triggers',
        level: 'intermediate',
        tip: { title: 'Auto-detecção', content: 'Television detecta o canal automaticamente baseado no comando que você está digitando.' },
        cmds: [
          { key: 'tv alias', desc: 'Canal de aliases', when: 'Selecionar alias', example: 'tv alias' },
          { key: 'tv dirs', desc: 'Canal de diretórios', when: 'Navegar diretórios', example: 'tv dirs' },
          { key: 'tv files', desc: 'Canal de arquivos', when: 'Navegar arquivos', example: 'tv files' },
          { key: 'tv git-branch', desc: 'Canal de branches git', when: 'Gerenciar branches', example: 'tv git-branch' },
          { key: 'tv git-diff', desc: 'Canal de diff git', when: 'Ver arquivos modificados', example: 'tv git-diff' },
          { key: 'tv git-log', desc: 'Canal de log git', when: 'Ver commits', example: 'tv git-log' },
          { key: 'tv git-repos', desc: 'Canal de repositórios', when: 'Encontrar repos', example: 'tv git-repos' },
          { key: 'tv docker-images', desc: 'Canal de imagens Docker', when: 'Selecionar imagem', example: 'tv docker-images' },
          { key: 'tv list-channels', desc: 'Listar todos os canais', when: 'Ver canais disponíveis', example: 'tv list-channels' }
        ]
      },
      {
        title: 'Git-Branch Actions',
        level: 'intermediate',
        cmds: [
          { key: 'Enter', desc: 'Checkout branch', when: 'Trocar para branch selecionada', example: 'Enter' },
          { key: 'Ctrl+D', desc: 'Delete branch', when: 'Deletar branch selecionada', example: 'Ctrl+D' },
          { key: 'Ctrl+M', desc: 'Merge branch', when: 'Merge branch selecionada', example: 'Ctrl+M' },
          { key: 'Ctrl+R', desc: 'Rebase onto branch', when: 'Rebase na branch selecionada', example: 'Ctrl+R' }
        ]
      }
    ]
  },
  {
    id: 'starship',
    name: 'Starship',
    icon: '◈',
    tagline: 'Prompt personalizado',
    badge: 'Prompt',
    intro: 'Starship gera o prompt do shell com informações contextualizadas: git, python, kubernetes, erros, etc. Configurado em TOML com suporte a múltiplos módulos.',
    config: 'terminal/starship/starship.toml',
    shortcuts: [],
    sections: [
      {
        title: 'Componentes do Prompt',
        level: 'basic',
        tip: { title: 'Configuração', content: 'Editado em `terminal/starship/starship.toml`. Ler TOML a cada prompt (performance OK).' },
        cmds: [
          { key: '$directory', desc: 'Diretório atual (truncado a 3 níveis)', when: 'Sempre visível', example: '~/projetos/dotfiles/shell' },
          { key: '$character', desc: '❯ verde (sucesso) / vermelho (erro)', when: 'Indicar status do último comando', example: '❯ verde = OK, vermelho = erro' },
          { key: '$git_branch', desc: 'Branch git atual', when: 'Dentro de repositório git', example: 'main, feat/login' },
          { key: '$git_status', desc: 'Status: modificado, staged, conflitos', when: 'Há mudanças no repositório', example: '±=modificado, ✓=staged, ≠=conflito' },
          { key: '$python', desc: 'Versão Python + virtualenv', when: 'Em projeto Python', example: 'python 3.12 + venv' },
          { key: '$kubernetes', desc: 'Contexto K8s + namespace', when: 'Configurado kubectl', example: 'contexto + namespace' }
        ]
      }
    ]
  },
  {
    id: 'ai',
    name: 'AI (9Router)',
    icon: '◉',
    tagline: 'Assistente de terminal via IA',
    badge: 'AI',
    intro: 'Integração com 9Router (API OpenAI-compatible) para comandos de IA no terminal. Inclui assistente para gerar comandos, explicar código, e revisar diffs.',
    config: 'shell/zsh/aliases/ai.zsh',
    shortcuts: [],
    sections: [
      {
        title: 'Comandos',
        level: 'basic',
        tip: { title: 'Backend', content: 'Usa 9Router (API OpenAI-compatible). Modelo padrão: `combo-cheap`. Mude com `export NINE_ROUTER_MODEL=seu_modelo`.' },
        cmds: [
          { key: 'ask "pergunta"', desc: 'Gera comando shell a partir de linguagem natural', when: 'Não souber o comando exato', example: 'ask "listar arquivos por tamanho"' },
          { key: 'explain "cmd"', desc: 'Explica o que um comando faz', when: 'Não entender um comando', example: 'explain "tar -xzvf backup.tar.gz"' },
          { key: 'review', desc: 'Revisa diff unstaged do repositório', when: 'Antes de commitar', example: 'review' },
          { key: 'review --cached', desc: 'Revisa diff staged', when: 'Revisar o que vai ser commitado', example: 'review --cached' },
          { key: 'oc', desc: 'Atalho para opencode (TUI + CLI)', when: 'Iniciar sessão de AI', example: 'oc' }
        ]
      },
      {
        title: 'Opencode CLI',
        level: 'intermediate',
        cmds: [
          { key: 'opencode', desc: 'Abrir TUI principal do OpenCode', when: 'Usar agente no terminal', example: 'opencode' },
          { key: 'opencode run --pure "<prompt>"', desc: 'Executar prompt sem interface', when: 'Usar em script ou helper shell', example: 'opencode run --pure "summarize this diff"' }
        ]
      },
      {
        title: '9Router Helpers',
        level: 'advanced',
        cmds: [
          { key: 'ai-health', desc: 'Health check do backend 9Router', when: 'Validar conectividade/auth do provedor de IA', example: 'ai-health' },
          { key: 'NINE_ROUTER_BASE_URL', desc: 'Variável base da URL do 9Router', when: 'Configurar endpoint do backend', example: 'export NINE_ROUTER_BASE_URL=https://host:20128' },
          { key: 'NINE_ROUTER_API_KEY', desc: 'Chave canônica da API', when: 'Autenticar requests do helper AI', example: 'export NINE_ROUTER_API_KEY=***' },
          { key: 'NINE_ROUTER_MODEL', desc: 'Selecionar modelo padrão', when: 'Trocar modelo usado por ask/explain/review', example: 'export NINE_ROUTER_MODEL=combo-cheap' },
          { key: 'NINE_ROUTER_ENABLE_REASONING', desc: 'Habilitar níveis de reasoning no PI/9Router', when: 'Expor modos de pensamento quando suportado', example: 'export NINE_ROUTER_ENABLE_REASONING=true' },
          { key: 'NINE_ROUTER_TIMEOUT', desc: 'Timeout padrão de requests', when: 'Ajustar espera para prompts mais longos', example: 'export NINE_ROUTER_TIMEOUT=60' }
        ]
      }
    ]
  },
  {
    id: 'tui',
    name: 'TUI Apps',
    icon: '◈',
    tagline: 'Aplicativos TUI instalados',
    badge: 'Apps',
    intro: 'Ferramentas TUI instaladas para diferentes tarefas: file managers, database clients, logs, audio, e mais. Cada uma tem seu uso específico.',
    config: 'Vários (ver documentação individual)',
    shortcuts: [],
    sections: [
      {
        title: 'File Managers & Editors',
        level: 'basic',
        cmds: [
          { key: 'yazi', desc: 'File manager com previews, tabs, vim bindings', when: 'Navegar e gerenciar arquivos', example: 'yazi' },
          { key: 'yazi <path>', desc: 'Abrir diretório específico no yazi', when: 'Entrar direto em uma pasta', example: 'yazi ~/Downloads' },
          { key: 'broot', desc: 'Navegador de diretórios tipo tree interativo', when: 'Explorar estrutura de pastas', example: 'broot' },
          { key: 'broot <path>', desc: 'Abrir pasta específica no broot', when: 'Explorar um diretório conhecido', example: 'broot ~/projetos' },
          { key: 'clin', desc: 'Notas estilo Obsidian no terminal', when: 'Gerenciar notas pessoais', example: 'clin' }
        ]
      },
      {
        title: 'Comandos Padrão dos Apps',
        level: 'intermediate',
        cmds: [
          { key: 'lazydocker', desc: 'Docker TUI interativo', when: 'Gerenciar Docker visualmente', example: 'lazydocker' },
          { key: 'lazyjournal', desc: 'Logs TUI (journald, Docker, K8s)', when: 'Visualizar logs de serviços', example: 'lazyjournal' },
          { key: 'lazysql <dsn>', desc: 'Database client TUI', when: 'Conectar e gerenciar bancos de dados', example: 'lazysql postgres://user:pass@localhost/db' },
          { key: 'wrkflw', desc: 'GitHub Actions local runner', when: 'Testar workflows localmente', example: 'wrkflw' },
          { key: 'ghgrab <repo> <path>', desc: 'Download arquivos de repos sem clone', when: 'Baixar arquivo específico de um repo', example: 'ghgrab owner/repo path/file' },
          { key: 'wiremix', desc: 'Audio mixer TUI para PipeWire', when: 'Gerenciar áudio e dispositivos', example: 'wiremix' }
        ]
      },
      {
        title: 'Fluxos Úteis de Fábrica',
        level: 'advanced',
        cmds: [
          { key: 'yazi + Enter', desc: 'Navegar com setas/vim keys e entrar em diretórios', when: 'Explorar árvore de arquivos', example: 'yazi → j/k → Enter' },
          { key: 'broot + :e', desc: 'Abrir item selecionado no editor', when: 'Editar arquivo achado no broot', example: 'broot → selecionar → :e' },
          { key: 'lazydocker + Tab views', desc: 'Alternar entre containers, images, volumes, networks', when: 'Inspecionar estado Docker', example: 'lazydocker' },
          { key: 'lazyjournal + filtros', desc: 'Filtrar logs por serviço e origem', when: 'Depurar logs barulhentos', example: 'lazyjournal' },
          { key: 'lazysql + query editor', desc: 'Executar queries no editor interno', when: 'Consultar dados rapidamente', example: 'lazysql postgres://...' }
        ]
      }
    ]
  },
  {
    id: 'python',
    name: 'Python & Django',
    icon: '🐍',
    tagline: 'Ferramentas Python',
    badge: 'Dev',
    intro: 'Ferramentas para desenvolvimento Python: gerenciamento de virtualenvs com uv, funções auxiliares para Django, e limpeza de caches.',
    config: 'shell/zsh/functions/python.zsh',
    shortcuts: [],
    sections: [
      {
        title: 'Comandos',
        level: 'basic',
        cmds: [
          { key: 'uv', desc: 'Gerenciador de projetos Python (Astral)', when: 'Criar ou gerenciar projetos Python', example: 'uv init meu-projeto' },
          { key: 'uvsh [venv]', desc: 'Ativa virtualenv (auto-detecta OS)', when: 'Ativar ambiente virtual', example: 'uvsh' },
          { key: 'cvenv', desc: 'Cria .venv no projeto', when: 'Criar novo virtualenv', example: 'cvenv' },
          { key: 'manage', desc: 'python $VIRTUAL_ENV/../manage.py', when: 'Rodar comandos Django', example: 'manage migrate' },
          { key: 'deletePythonCache', desc: 'Remove __pycache__, .pytest_cache, etc', when: 'Limpar caches do projeto', example: 'deletePythonCache' }
        ]
      },
      {
        title: 'UV Padrão',
        level: 'intermediate',
        cmds: [
          { key: 'uv init', desc: 'Criar projeto Python novo', when: 'Bootstrapar projeto rápido', example: 'uv init api' },
          { key: 'uv add <pkg>', desc: 'Adicionar dependência', when: 'Instalar pacote no projeto', example: 'uv add requests' },
          { key: 'uv remove <pkg>', desc: 'Remover dependência', when: 'Limpar dependência', example: 'uv remove requests' },
          { key: 'uv run <cmd>', desc: 'Executar comando no ambiente do projeto', when: 'Rodar scripts sem ativar venv', example: 'uv run pytest' },
          { key: 'uv sync', desc: 'Sincronizar ambiente com lockfile', when: 'Recriar ambiente exatamente', example: 'uv sync' },
          { key: 'uv python list', desc: 'Listar versões Python gerenciáveis', when: 'Escolher runtime', example: 'uv python list' },
          { key: 'uv venv', desc: 'Criar virtualenv', when: 'Criar ambiente isolado manualmente', example: 'uv venv' }
        ]
      }
    ]
  },
  {
    id: 'ssh',
    name: 'SSH',
    icon: '⚿',
    tagline: 'Gerenciamento de chaves SSH',
    badge: 'Security',
    intro: 'Funções para gerenciar chaves SSH, conexões com feedback visual, e seleção de hosts via FZF.',
    config: 'shell/zsh/functions/ssh.zsh',
    shortcuts: [],
    sections: [
      {
        title: 'Comandos',
        level: 'basic',
        cmds: [
          { key: 'sshc <host>', desc: 'SSH com feedback visual no tmux', when: 'Conectar com nome da janela tmux', example: 'sshc servidor' },
          { key: 'ssh-hosts-fzf', desc: 'Escolhe host via FZF', when: 'Selecionar host do ~/.ssh/config', example: 'ssh-hosts-fzf' },
          { key: 'agentssh', desc: 'Inicia ssh-agent', when: 'Precisar adicionar chaves', example: 'agentssh' },
          { key: 'patresio', desc: 'Adiciona chave GitHub (patresio)', when: 'Configurar GitHub SSH', example: 'patresio' },
          { key: 'patrese', desc: 'Adiciona chave pessoal', when: 'Configurar chave pessoal', example: 'patrese' },
          { key: 'backup_ssh', desc: 'Backup criptografado da pasta ~/.ssh com 7z', when: 'Guardar chaves com proteção por senha', example: 'backup_ssh' }
        ]
      }
    ]
  },
  {
    id: 'system',
    name: 'Sistema',
    icon: '⚙',
    tagline: 'Ferramentas CLI extras',
    badge: 'Utils',
    intro: 'Ferramentas CLI modernas em Rust para disco, rede, processos, e mais. Substituem ferramentas tradicionais com interfaces melhores.',
    config: 'Várias (instaladas via cargo/apt)',
    shortcuts: [],
    sections: [
      {
        title: 'Disco e Sistema',
        level: 'basic',
        cmds: [
          { key: 'dust', desc: 'Uso de disco com gráfico de barras', when: 'Ver uso de disco visualmente', example: 'dust' },
          { key: 'dust -d 2', desc: 'Limitar profundidade do relatório', when: 'Análise rápida de uma pasta grande', example: 'dust -d 2 ~/projetos' },
          { key: 'duf', desc: 'Uso de disco formatado', when: 'Ver tabela de uso de disco', example: 'duf' },
          { key: 'duf -only local', desc: 'Mostrar apenas discos locais', when: 'Ignorar mounts remotos', example: 'duf -only local' },
          { key: 'btm', desc: 'Monitor de processos', when: 'Monitorar processos (alternativa ao htop)', example: 'btm' },
          { key: 'btm --basic', desc: 'Interface simplificada do btm', when: 'Terminal pequeno ou conexão remota', example: 'btm --basic' },
          { key: 'fastfetch', desc: 'Informação do sistema', when: 'Ver info do SO, CPU, RAM', example: 'fastfetch' },
          { key: 'fastfetch --logo none', desc: 'Saída limpa sem logo', when: 'Usar em script ou terminal enxuto', example: 'fastfetch --logo none' }
        ]
      },
      {
        title: 'HTTP e Rede',
        level: 'intermediate',
        cmds: [
          { key: 'xh / http', desc: 'HTTP client moderno em Rust', when: 'Fazer requisições HTTP', example: 'xh GET https://api.github.com' },
          { key: 'xh POST <url> k=v', desc: 'POST rápido com JSON/form', when: 'Testar API', example: 'xh POST https://api.local/users name=patrese' },
          { key: 'xh GET <url> Header:Value', desc: 'Enviar headers customizados', when: 'Testar auth/header', example: 'xh GET https://api.local Authorization:"Bearer token"' },
          { key: 'meuip', desc: 'Mostra IP público', when: 'Ver IP externo', example: 'meuip' },
          { key: 'servehere [porta]', desc: 'Servidor HTTP local (padrão: 8000)', when: 'Servir arquivos localmente', example: 'servehere 3000' },
          { key: 'tldr', desc: 'Man pages simplificadas', when: 'Ver exemplos práticos de comandos', example: 'tldr tar' },
          { key: 'tldr -u', desc: 'Atualizar páginas locais', when: 'Sincronizar base do tealdeer', example: 'tldr -u' }
        ]
      },
      {
        title: 'Developer Utilities',
        level: 'advanced',
        cmds: [
          { key: 'sd', desc: 'Substituição de texto tipo sed', when: 'Substituir texto em arquivos', example: 'sd "foo" "bar" arquivo.txt' },
          { key: 'sd -f <from> -t <to>', desc: 'Leitura explícita de arquivo para arquivo', when: 'Reescrever saída para destino definido', example: 'sd -f input.txt -t output.txt foo bar' },
          { key: 'fx', desc: 'Visualizador JSON interativo', when: 'Visualizar JSON formatado', example: 'curl -s api.github.com | fx' },
          { key: 'fx < arquivo.json', desc: 'Abrir JSON local no fx', when: 'Inspecionar payload salvo', example: 'fx < resposta.json' },
          { key: 'fkill', desc: 'Mata processo via FZF', when: 'Matar processo rapidamente', example: 'fkill' }
        ]
      },
      {
        title: 'Outras Ferramentas Instaladas',
        level: 'advanced',
        cmds: [
          { key: 'procs', desc: 'Lista processos com interface moderna', when: 'Inspecionar processos com filtros melhores que ps', example: 'procs' },
          { key: 'procs <nome>', desc: 'Filtrar processos por nome', when: 'Achar processo específico', example: 'procs zsh' },
          { key: 'doggo', desc: 'Cliente DNS para consultas rápidas', when: 'Testar resolução DNS', example: 'doggo github.com' },
          { key: 'bandwhich', desc: 'Uso de banda por processo/conexão', when: 'Descobrir quem está consumindo rede', example: 'sudo bandwhich' },
          { key: 'websocat', desc: 'Cliente WebSocket tipo netcat', when: 'Testar endpoints WebSocket', example: 'websocat ws://localhost:3000/socket' },
          { key: 'hyperfine', desc: 'Benchmark de comandos', when: 'Comparar performance de dois comandos', example: 'hyperfine "rg foo" "grep -R foo ."' },
          { key: 'hexyl', desc: 'Hex viewer colorido', when: 'Inspecionar arquivo binário', example: 'hexyl arquivo.bin' },
          { key: 'grex', desc: 'Gerador de regex a partir de exemplos', when: 'Montar regex rápido', example: 'grex foo foobar' },
          { key: 'ouch compress', desc: 'Compressão multi-formato', when: 'Criar arquivo compactado', example: 'ouch compress pasta/ arquivo.zip' },
          { key: 'ouch decompress', desc: 'Descompactação multi-formato', when: 'Extrair arquivo compactado', example: 'ouch decompress arquivo.zip' },
          { key: 'just', desc: 'Task runner via justfile', when: 'Executar tarefas do projeto', example: 'just' },
          { key: 'just <task>', desc: 'Rodar task específica', when: 'Executar rotina declarada no justfile', example: 'just test' }
        ]
      }
    ]
  },
  {
    id: 'zoxide',
    name: 'Zoxide',
    icon: '◎',
    tagline: 'cd inteligente por frequência',
    badge: 'Navigation',
    intro: 'Zoxide aprende os diretórios mais usados e deixa a navegação muito mais rápida que cd puro.',
    config: 'shell init via zoxide + zshrc',
    shortcuts: [],
    sections: [
      {
        title: 'Comandos Padrão',
        level: 'basic',
        cmds: [
          { key: 'z <query>', desc: 'Ir para diretório por relevância', when: 'Pular para projeto frequente', example: 'z dotfiles' },
          { key: 'zi <query>', desc: 'Escolha interativa com fzf', when: 'Existem múltiplos matches', example: 'zi proj' },
          { key: 'zoxide query <query>', desc: 'Mostrar path resolvido sem entrar nele', when: 'Ver destino antes de navegar', example: 'zoxide query nvim' },
          { key: 'zoxide add <path>', desc: 'Adicionar diretório manualmente ao banco', when: 'Pré-aquecer caminho importante', example: 'zoxide add ~/projetos/api' },
          { key: 'zoxide remove <path>', desc: 'Remover diretório do banco', when: 'Limpar entradas ruins', example: 'zoxide remove ~/tmp/projeto-antigo' }
        ]
      }
    ]
  },
  {
    id: 'mise',
    name: 'Mise',
    icon: '◌',
    tagline: 'version manager de runtimes',
    badge: 'Dev',
    intro: 'Mise é o version manager principal do repo. Asdf aparece apenas como fallback legado se mise não existir no sistema.',
    config: '~/.config/mise/config.toml, .mise.toml, shell/zsh/zshrc.zsh',
    shortcuts: [],
    sections: [
      {
        title: 'Comandos Padrão',
        level: 'basic',
        cmds: [
          { key: 'mise use -g <tool>@<version>', desc: 'Definir versão global', when: 'Fixar runtime no sistema', example: 'mise use -g node@22' },
          { key: 'mise use <tool>@<version>', desc: 'Definir versão local no projeto', when: 'Pin por projeto', example: 'mise use python@3.12' },
          { key: 'mise ls', desc: 'Listar ferramentas/versões ativas', when: 'Auditar runtimes carregados', example: 'mise ls' },
          { key: 'mise install', desc: 'Instalar versões declaradas', when: 'Entrou em projeto com .mise.toml', example: 'mise install' },
          { key: 'mise doctor', desc: 'Diagnóstico da instalação', when: 'Resolver problema de runtime', example: 'mise doctor' }
        ]
      },
      {
        title: 'Fallback Asdf',
        level: 'advanced',
        cmds: [
          { key: 'asdf current', desc: 'Ver runtime atual (fallback legado)', when: 'Só se mise não existir e asdf estiver presente', example: 'asdf current' },
          { key: 'asdf list <tool>', desc: 'Listar versões instaladas', when: 'Ambiente antigo com asdf ativo', example: 'asdf list nodejs' },
          { key: 'asdf global <tool> <version>', desc: 'Definir versão global', when: 'Manter compat com máquina antiga', example: 'asdf global python 3.12.0' },
          { key: 'asdf local <tool> <version>', desc: 'Definir versão local', when: 'Projeto legado ainda usando asdf', example: 'asdf local nodejs 22.0.0' }
        ]
      }
    ]
  },
  {
    id: 'direnv',
    name: 'Direnv',
    icon: '◍',
    tagline: 'env por diretório',
    badge: 'Dev',
    intro: 'Direnv carrega e descarrega variáveis de ambiente automaticamente ao entrar em diretórios autorizados.',
    config: '.envrc',
    shortcuts: [],
    sections: [
      {
        title: 'Comandos Padrão',
        level: 'basic',
        cmds: [
          { key: 'direnv allow', desc: 'Autorizar .envrc atual', when: 'Criou ou alterou o .envrc', example: 'direnv allow' },
          { key: 'direnv deny', desc: 'Negar .envrc atual', when: 'Bloquear carregamento do diretório', example: 'direnv deny' },
          { key: 'direnv edit .', desc: 'Editar .envrc com helper', when: 'Manter fluxo padrão do direnv', example: 'direnv edit .' },
          { key: 'direnv status', desc: 'Mostrar estado do direnv', when: 'Debug de carregamento', example: 'direnv status' },
          { key: 'direnv exec <dir> <cmd>', desc: 'Executar comando em ambiente de outro diretório', when: 'Rodar algo sem dar cd', example: 'direnv exec . env | rg DATABASE_URL' }
        ]
      }
    ]
  },
  {
    id: 'alacritty',
    name: 'Alacritty',
    icon: '△',
    tagline: 'terminal GPU minimalista',
    badge: 'Terminal',
    intro: 'Alacritty é o terminal alternativo configurado no repo. Menos TUI features que Ghostty, mais foco em velocidade e simplicidade.',
    config: 'terminal/alacritty/alacritty.toml',
    shortcuts: [],
    sections: [
      {
        title: 'Comandos e Uso',
        level: 'basic',
        cmds: [
          { key: 'alacritty', desc: 'Abrir terminal Alacritty', when: 'Usar terminal gráfico alternativo', example: 'alacritty' },
          { key: 'alacritty --config-file <file>', desc: 'Abrir com config específica', when: 'Testar config alternativa', example: 'alacritty --config-file terminal/alacritty/alacritty.toml' },
          { key: 'alacritty msg create-window', desc: 'Criar nova janela via IPC', when: 'Automatizar abertura de terminais', example: 'alacritty msg create-window' },
          { key: 'alacritty msg config', desc: 'Inspecionar config em runtime', when: 'Debug de configuração', example: 'alacritty msg config' }
        ]
      }
    ]
  },
  {
    id: 'install-extra',
    name: 'Instalação Extra',
    icon: '⇣',
    tagline: 'Passos finais pós-bootstrap',
    badge: 'Setup',
    intro: 'Instalação manual complementar para ferramentas que dependem de runtime já provisionado, especialmente depois de `mise` estar funcional.',
    config: 'Sequência manual pós-install',
    shortcuts: [],
    sections: [
      {
        title: 'Ordem Recomendada',
        level: 'basic',
        tip: { title: 'Importante', content: 'Rode no final do bootstrap, com shell recarregado e `mise` já disponível no PATH.' },
        cmds: [
          { key: 'curl -fsSL https://pi.dev/install.sh | sh', desc: 'Instalar PI CLI', when: 'Primeiro passo da instalação complementar', example: 'curl -fsSL https://pi.dev/install.sh | sh' },
          { key: 'curl -fsSL https://omp.sh/install | sh', desc: 'Instalar OMP CLI', when: 'Segundo passo, depois do PI', example: 'curl -fsSL https://omp.sh/install | sh' },
          { key: 'mise use -g bun@latest', desc: 'Instalar/ativar Bun globalmente via mise', when: 'Antes de instalar extensões npm do PI/OMP', example: 'mise use -g bun@latest' },
          { key: 'omp install npm:pi-9router-ext', desc: 'Instalar extensão 9router no OMP', when: 'Com Bun já ativo', example: 'omp install npm:pi-9router-ext' },
          { key: 'pi install npm:pi-9router-ext', desc: 'Instalar extensão 9router no PI', when: 'Último passo da sequência', example: 'pi install npm:pi-9router-ext' }
        ]
      },
      {
        title: 'Checklist de Pré-Requisito',
        level: 'intermediate',
        cmds: [
          { key: 'exec zsh', desc: 'Recarregar shell após bootstrap', when: 'Garantir PATH atualizado', example: 'exec zsh' },
          { key: 'mise ls', desc: 'Confirmar mise ativo', when: 'Validar version manager antes da sequência', example: 'mise ls' },
          { key: 'bun --version', desc: 'Confirmar Bun disponível', when: 'Validar runtime antes das extensões', example: 'bun --version' },
          { key: 'pi --version', desc: 'Confirmar PI instalado', when: 'Verificar primeiro instalador', example: 'pi --version' },
          { key: 'omp --version', desc: 'Confirmar OMP instalado', when: 'Verificar segundo instalador', example: 'omp --version' }
        ]
      }
    ]
  },
  {
    id: 'packages',
    name: 'Pacotes',
    icon: '⊞',
    tagline: 'Gerenciador multi-distro',
    badge: 'System',
    intro: 'Aliases para gerenciadores de pacotes que funcionam em Arch (yay/pacman), Ubuntu (apt), Fedora (dnf) e openSUSE (zypper). Mesmo comando, qualquer distro.',
    config: 'shell/zsh/functions/packages/*.zsh',
    shortcuts: [],
    sections: [
      {
        title: 'Aliases',
        level: 'basic',
        tip: { title: 'Multi-distro', content: 'Estes aliases funcionam em Arch (yay/pacman), Ubuntu (apt), Fedora (dnf) e openSUSE (zypper).' },
        cmds: [
          { key: 'atualiza', desc: 'pkg_update (atualiza sistema)', when: 'Atualizar todos os pacotes', example: 'atualiza' },
          { key: 'instala', desc: 'pkg_install (instala pacote)', when: 'Instalar novo pacote', example: 'instala git' },
          { key: 'remove', desc: 'pkg_remove (remove pacote)', when: 'Desinstalar pacote', example: 'remove vim' },
          { key: 'busca', desc: 'pkg_search (busca pacote)', when: 'Procurar pacote', example: 'busca browser' },
          { key: 'info-pkg', desc: 'pkg_info (detalhes do pacote)', when: 'Inspecionar pacote disponível/instalado', example: 'info-pkg git' },
          { key: 'limpa-cache', desc: 'pkg_cache_clean', when: 'Limpar cache do gerenciador', example: 'limpa-cache' }
        ]
      }
    ]
  }
];
