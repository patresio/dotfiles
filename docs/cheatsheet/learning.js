// Conteúdo pedagógico do Dotfiles Learning Hub.
//
// Este arquivo complementa data.js: os comandos continuam sendo a fonte de
// referência; aqui explicamos COMO pensar sobre cada ferramenta, em que ordem
// aprender e qual fluxo praticar. Tudo é local/offline.

const TOOL_GROUPS = [
  { id: "fundamentos", name: "Fundamentos", icon: "◉", tools: ["zsh", "git", "tmux", "nvim"] },
  { id: "encontrar", name: "Encontrar & navegar", icon: "⌕", tools: ["fzf", "television", "zoxide", "tui"] },
  { id: "ambiente", name: "Ambiente de projeto", icon: "⚙", tools: ["mise", "direnv", "python", "docker"] },
  { id: "terminal", name: "Terminal & interface", icon: "▣", tools: ["ghostty", "starship", "alacritty", "atuin"] },
  { id: "operacao", name: "Operação & acesso", icon: "⌁", tools: ["ssh", "system", "packages"] },
  { id: "ai", name: "IA & agentes", icon: "✦", tools: ["ai", "herdr"] },
  { id: "setup", name: "Instalação", icon: "↓", tools: ["install-extra"] },
];

const KEY_OWNERSHIP = [
  { key: "Ctrl+R", host: "Zsh / ZLE", owner: "Atuin", widget: "atuin-search", status: "intencional", note: "Atuin registra Ctrl+R para busca fuzzy no histórico; FZF não registra mais este binding." },
  { key: "Ctrl+T", host: "Zsh / ZLE", owner: "FZF", widget: "fzf-file-widget", status: "intencional", note: "FZF registra Ctrl+T para file picker; Atuin não registra este binding." },
  { key: "Alt+C", host: "Zsh / ZLE", owner: "FZF", widget: "fzf-cd-widget", status: "intencional", note: "ZLE recebe o evento; o widget e a funcionalidade pertencem ao FZF." },
  { key: "Ctrl+H/J/K/L", host: "Neovim dentro do tmux", owner: "smart-splits + tmux navigator", widget: "move_cursor / select-pane", status: "integração", note: "Neovim captura primeiro e delega ao tmux quando chega à borda do split." },
  { key: "Tab / Shift+Tab", host: "Dependente do contexto", owner: "Zsh completion ou FZF", widget: "completion / selection", status: "contextual", note: "No prompt completa; dentro do FZF seleciona itens. Não estão ativos ao mesmo tempo." },
  { key: "Ctrl+B", host: "Herdr", owner: "Herdr", widget: "prefix mode", status: "isolado", note: "Tmux local usa Ctrl+A; não há disputa entre os multiplexadores." },
];

const LEARNING_GUIDES = {
  zsh: {
    why: "É a camada que conecta todas as ferramentas: edita comandos, resolve completions, mantém histórico e oferece funções próprias dos dotfiles.",
    mentalModel: "Pense em três momentos: zshenv prepara o ambiente; zshrc prepara o shell interativo; ZLE controla cada tecla da linha de comando.",
    goals: ["Editar a linha sem usar o mouse", "Encontrar histórico, arquivos e diretórios", "Saber quando recarregar ou reiniciar o shell"],
    firstRun: ["exec zsh", "Ctrl+R", "Ctrl+T", "Alt+C"],
    workflow: [
      { title: "Abra um shell limpo", text: "Use exec zsh depois de mudar PATH, plugins ou variáveis." },
      { title: "Recupere em vez de redigitar", text: "Ctrl+R pesquisa histórico; setas pesquisam pelo prefixo já digitado." },
      { title: "Navegue sem decorar paths", text: "Alt+C ou fcd encontra diretórios; zoxide aprende os mais usados." },
      { title: "Edite como num editor", text: "Ctrl/Alt+setas, Delete, Home/End e vi-mode funcionam no ZLE." },
    ],
    official: "https://zsh.sourceforge.io/Doc/Release/",
  },
  git: {
    why: "Versiona mudanças e torna o trabalho reversível. Os aliases deste repo encurtam um fluxo Git normal; não substituem os conceitos oficiais.",
    mentalModel: "Working tree → staging area → commit → branch local → remote. Antes de qualquer comando destrutivo, descubra em qual camada está a mudança.",
    goals: ["Ler status e diff", "Criar commits pequenos", "Trabalhar com branches e rebase", "Recuperar mudanças com segurança"],
    firstRun: ["gs", "gdi", "ga", "gct"],
    workflow: [
      { title: "Inspecione", text: "gs mostra o estado; gdi mostra mudanças fora do stage; gds mostra o próximo commit." },
      { title: "Selecione", text: "ga usa git add -p: aprove ou rejeite cada hunk." },
      { title: "Registre", text: "gct cria commit semântico; use --no-ai se quiser redigir manualmente." },
      { title: "Compartilhe", text: "gpu envia a branch atual; gpullr atualiza sem merge commit desnecessário." },
    ],
    official: "https://git-scm.com/docs",
  },
  tmux: {
    why: "Mantém sessões vivas, organiza shell/editor/agente em janelas e permite recuperar contexto depois de fechar o terminal.",
    mentalModel: "Servidor → sessões → janelas → panes. Ctrl+A é apenas o prefixo: pressione, solte e então pressione a ação.",
    goals: ["Criar e recuperar sessões", "Navegar entre panes e Neovim", "Usar copy-mode e clipboard", "Abrir popups sem poluir janelas"],
    firstRun: ["tmux new -s dev", "Prefix + |", "Prefix + h/j/k/l", "Prefix + ["],
    workflow: [
      { title: "Nomeie a sessão", text: "tmux new -s projeto torna attach e restore previsíveis." },
      { title: "Separe responsabilidades", text: "Use janelas para contextos e panes para tarefas simultâneas do mesmo contexto." },
      { title: "Troque rapidamente", text: "Prefix+w encontra qualquer janela; Prefix+o abre o SessionX." },
      { title: "Copie sem mouse", text: "Prefix+[ entra no copy-mode; v seleciona; y copia. Prefix+C-y copia o pane inteiro." },
    ],
    official: "https://github.com/tmux/tmux/wiki",
  },
  nvim: {
    why: "Editor modal extensível. LazyVim fornece defaults; os dotfiles adicionam navegação contínua com tmux, IA, Git e atalhos próprios.",
    mentalModel: "Modo normal comanda, insert escreve, visual seleciona e command-line executa Ex. Leader é Space e organiza ações por domínio.",
    goals: ["Alternar modos conscientemente", "Navegar por arquivos/símbolos", "Usar LSP para compreender e alterar código", "Integrar Git e terminal"],
    firstRun: ["nvim .", "Space Space", "Space sg", "Space ca"],
    workflow: [
      { title: "Encontre", text: "Space Space encontra arquivos; Space sg busca texto; Space fs busca símbolos." },
      { title: "Compreenda", text: "K mostra hover; gd vai à definição; gr encontra referências." },
      { title: "Altere", text: "Space ca executa code actions; rename e format usam LSP/Conform." },
      { title: "Valide", text: "Trouble agrega diagnósticos; LazyGit mostra o diff antes do commit." },
    ],
    official: "https://neovim.io/doc/user/",
  },
  fzf: {
    why: "Transforma listas em seletores fuzzy. Ele não encontra arquivos sozinho: recebe candidatos, filtra e devolve a seleção.",
    mentalModel: "Produtor | fzf | consumidor. fd produz arquivos; fzf escolhe; nvim, cd ou tmux consome.",
    goals: ["Pesquisar por aproximação", "Selecionar múltiplos itens", "Usar preview", "Compor pickers em pipelines"],
    firstRun: ["Ctrl+T", "Alt+C", "Ctrl+R", "fzf-preview"],
    official: "https://github.com/junegunn/fzf",
  },
  television: {
    why: "Picker multi-canal: além de arquivos, consulta aliases, branches e outras fontes com ações próprias.",
    mentalModel: "Canal define candidatos e preview; keybinding escolhe ação. Neste setup FZF mantém Ctrl+R/Ctrl+T e Television fica no comando tv.",
    goals: ["Escolher um canal", "Entender quando usar TV em vez de FZF", "Criar canais customizados"],
    firstRun: ["tv", "tv files", "tv git-branch"],
    official: "https://alexpasmantier.github.io/television/",
  },
  zoxide: {
    why: "Substitui navegação por paths exatos por um ranking aprendido a partir dos diretórios visitados.",
    mentalModel: "z registra; z consulta por palavras; zi abre seleção interativa. Quanto mais usa, melhor fica.",
    goals: ["Saltar por fragmentos", "Resolver ambiguidades", "Voltar a projetos frequentes"],
    firstRun: ["z dotfiles", "zi", "z -"],
    official: "https://github.com/ajeetdsouza/zoxide",
  },
  mise: {
    why: "Instala e seleciona versões de runtimes por projeto, substituindo nvm, pyenv, asdf e similares com uma interface única.",
    mentalModel: "Config global fornece defaults; mise.toml local fixa ferramentas do projeto; activate aplica PATH e env ao entrar no diretório.",
    goals: ["Instalar runtime", "Fixar versão por projeto", "Diagnosticar ativação", "Executar tasks reproduzíveis"],
    firstRun: ["mise doctor", "mise current", "mise use node@lts", "mise install"],
    official: "https://mise.jdx.dev/",
  },
  direnv: {
    why: "Aplica variáveis específicas ao entrar num diretório e as remove ao sair, sem poluir o ambiente global.",
    mentalModel: ".envrc é código shell sujeito a aprovação. Mudou o arquivo? Rode direnv allow novamente.",
    goals: ["Criar .envrc seguro", "Aprovar alterações", "Integrar virtualenv/mise"],
    firstRun: ["direnv status", "direnv allow", "direnv reload"],
    official: "https://direnv.net/",
  },
  docker: {
    why: "Empacota aplicação e dependências em imagens reproduzíveis; Compose descreve vários serviços como um ambiente.",
    mentalModel: "Dockerfile cria imagem; imagem inicia container; volume persiste dados; rede conecta serviços; Compose coordena tudo.",
    goals: ["Ler estado de containers", "Subir stack Compose", "Inspecionar logs", "Limpar sem destruir dados úteis"],
    firstRun: ["dps", "dcup", "dclogs", "dcdown"],
    official: "https://docs.docker.com/reference/",
  },
  ghostty: {
    why: "Terminal principal: renderiza texto, traduz teclas, integra shell, clipboard e splits antes de tmux/Zsh/Neovim receberem os eventos.",
    mentalModel: "Ghostty é a camada externa. Um bind definido aqui vence tmux, shell e editor; por isso o líder próprio é Ctrl+Alt+Space. Use isso para não confundir com os binds do terminal interno.",
    goals: ["Usar splits nativos", "Distinguir splits Ghostty de panes tmux", "Copiar via clipboard/OSC52", "Recarregar config"],
    firstRun: ["Ctrl+Shift+T", "Ctrl+Alt+Space V", "Ctrl+Shift+C", "Ctrl+Alt+Space R"],
    official: "https://ghostty.org/docs",
  },
  starship: {
    why: "Prompt cross-shell que mostra somente contexto acionável: diretório, Git, runtimes, duração, jobs e erro.",
    mentalModel: "format escolhe ordem; cada módulo detecta contexto; custom com command cria subprocesso e deve ser evitado no caminho quente.",
    goals: ["Ler o prompt", "Medir módulos", "Alterar visual sem adicionar forks"],
    firstRun: ["starship explain", "starship timings", "starship print-config"],
    official: "https://starship.rs/config/",
  },
  alacritty: {
    why: "Terminal alternativo simples e acelerado por GPU, útil em máquinas onde Ghostty não está disponível.",
    mentalModel: "Alacritty fornece janela, fonte, cores e teclado; multiplexação continua no tmux.",
    goals: ["Validar config", "Distinguir config Linux/WSL", "Recarregar após mudanças"],
    firstRun: ["alacritty --version", "alacritty migrate --dry-run"],
    official: "https://alacritty.org/config-alacritty.html",
  },
  atuin: {
    why: "Armazena histórico estruturado com contexto, estatísticas e sync. Neste setup, FZF é a UI do Ctrl+R e Atuin é o banco/sync.",
    mentalModel: "O histórico do Zsh é local; Atuin importa e sincroniza registros com diretório, duração e exit status.",
    goals: ["Consultar histórico estruturado", "Verificar sync", "Entender a decisão Ctrl+R=FZF"],
    firstRun: ["atuin status", "atuin search", "atuin stats", "atuin doctor"],
    official: "https://docs.atuin.sh/",
  },
  python: {
    why: "Runtimes e ambientes virtuais isolam dependências. Os helpers reduzem atrito, mas pyproject.toml continua sendo a fonte do projeto.",
    mentalModel: "Python é o runtime; venv isola site-packages; pip/uv instala; Django adiciona manage.py e ciclo próprio.",
    goals: ["Criar/ativar ambiente", "Instalar dependências", "Rodar Django", "Diagnosticar interpreter no editor"],
    firstRun: ["python --version", "cvenv", "uvsh", "python -m pip list"],
    official: "https://docs.python.org/3/",
  },
  ssh: {
    why: "Executa sessões e túneis remotos com criptografia. O ssh-agent evita redigitar passphrases e o config nomeia destinos.",
    mentalModel: "Cliente escolhe Host → identidade → conexão; agent guarda chave desbloqueada; tmux remoto mantém o trabalho vivo.",
    goals: ["Usar config por host", "Gerenciar agent/chaves", "Diagnosticar conexão", "Copiar via OSC52 remoto"],
    firstRun: ["ssh -v host", "ssh-add -l", "ssh host", "sshm"],
    official: "https://man.openbsd.org/ssh",
  },
  system: {
    why: "Ferramentas de observabilidade e manutenção ajudam a responder: o que está lento, cheio, ouvindo ou falhando?",
    mentalModel: "Observe antes de modificar: processo → CPU/memória → disco → rede → logs. Limpeza é a última etapa, não a primeira.",
    goals: ["Inspecionar processos", "Ler disco e portas", "Consultar logs", "Atualizar com segurança"],
    firstRun: ["btop", "duf", "ports", "journalctl -p err -b"],
  },
  packages: {
    why: "Wrappers padronizam operações entre Arch, Debian, Fedora e openSUSE sem esconder qual gerenciador está por baixo.",
    mentalModel: "O loader detecta a distro e seleciona um backend; pkg_* é a API portátil dos dotfiles.",
    goals: ["Buscar/instalar/remover", "Atualizar sistema", "Entender o backend ativo"],
    firstRun: ["pkg_search", "pkg_install", "pkg_update"],
  },
  ai: {
    why: "Integra provedores e agentes ao terminal sem gravar segredos no repositório. OpenCode e Claude são os agentes operacionais deste setup.",
    mentalModel: "CLI/agente envia contexto → 9Router seleciona modelo/provedor → resposta volta ao terminal/editor. Segredos ficam em zshenv.local.",
    goals: ["Verificar saúde", "Escolher agente", "Enviar contexto mínimo e verificável", "Evitar segredos no prompt"],
    firstRun: ["ai-health", "opencode", "claude", "ask"],
  },
  herdr: {
    why: "Multiplexador orientado a sessões de agentes. Use quando precisa acompanhar múltiplos processos de IA; tmux continua para shells genéricos.",
    mentalModel: "Cliente TUI conecta a um servidor persistente. Workspace agrupa tabs/panes. Detach não é stop: detach só desconecta o cliente; stop encerra o servidor/panes; delete remove uma sessão já parada.",
    goals: ["Distinguir detach, stop e delete", "Criar e navegar workspaces", "Acompanhar agentes", "Usar popups e acesso remoto", "Entender que detach não é stop"],
    firstRun: ["hx", "Ctrl+B ?", "Ctrl+B w", "Ctrl+Alt+Q"],
    workflow: [
      { title: "Entre e inspecione", text: "Use hx e Ctrl+B,? para descobrir os binds da versão instalada." },
      { title: "Organize", text: "Workspaces separam projetos; tabs separam contextos; panes mantêm agente, shell e logs próximos." },
      { title: "Saia sem matar", text: "Ctrl+Alt+Q faz detach direto. A sessão e os agentes continuam no servidor. Detach não é stop." },
      { title: "Encerre conscientemente", text: "hstatus mostra o estado; hstop encerra servidor/panes; hclean remove sessão parada. Stop encerra, detach só desconecta." },
    ],
    official: "https://herdr.dev",
  },
  tui: {
    why: "Coleção de interfaces de terminal para tarefas específicas. Use a TUI quando exploração visual ajuda; use CLI para automação.",
    mentalModel: "Cada TUI é um frontend sobre uma fonte: arquivos, Git, GitHub, logs, banco, áudio ou processos.",
    goals: ["Escolher a TUI correta", "Sair sem medo", "Voltar à CLI para scripts"],
    firstRun: ["yazi", "lazygit", "gh dash", "btop"],
  },
  "install-extra": {
    why: "Documenta ferramentas opcionais que não pertencem ao núcleo. Instale por necessidade, não para aumentar a lista de binários.",
    mentalModel: "Primeiro identifique o problema; depois escolha ferramenta, estratégia de instalação e manutenção.",
    goals: ["Evitar sobreposição", "Saber como atualizar", "Validar binário instalado"],
    firstRun: ["./install.sh --list", "./install.sh --dry-run --profile desktop"],
  },
};

// Guias compactos para ferramentas cuja aprendizagem é principalmente a própria
// referência. O app completa goals/firstRun a partir dos primeiros comandos.
["television", "zoxide", "mise", "direnv", "docker", "ghostty", "starship", "alacritty", "atuin", "python", "ssh", "system", "packages", "ai", "herdr", "tui", "install-extra"].forEach(function(id) {
  if (!LEARNING_GUIDES[id]) LEARNING_GUIDES[id] = {};
});
