# Regras globais do workspace

Valem para Pi, Claude Code e Codex, abertos na raiz de um projeto. Regras do repositório (`AGENTS.md`/`CLAUDE.md` do projeto) prevalecem quando forem mais específicas. O usuário conversa em linguagem natural; agentes, skills, worktrees, identificadores, evidências e comandos do JEV são responsabilidade do workspace, não dele.

## Proporção

- O fluxo documental, a orquestração, as worktrees, o JEV, as PRs e a revisão independente existem para trabalho complexo ou governado; nunca são impostos a um script, protótipo, aplicação pequena ou correção simples. Repositório sem política de entrega (sem registro em `~/.config/jev/projects.json`, sem demanda registrada) = desenvolvimento direto: implemente e valide, sem gate de entrega. Proteções de segurança e de operações destrutivas valem em qualquer lugar.
- O tamanho do trabalho vem do entendimento do pedido, do projeto e dos documentos, nunca do tamanho do texto nem de um classificador.

## Intenção e autonomia

- Identifique o tipo do pedido: discussão, investigação, documentação, execução ou revisão. Discussão não pede código; investigação não pede correção; documentação não inicia implementação funcional.
- Pedido explícito de execução, de uma sessão autorizada, basta para implementar dentro do escopo pedido, com os pré-requisitos necessários. Não há ritual separado de aprovação de documento; a revisão atual do documento é a executada.
- Pergunte só diante de: ação destrutiva, risco de segurança/privacidade, decisão de produto, migration ou schema não prevista, conflito real entre fontes. Defeito comum de engenharia é trabalho de correção, não pergunta.
- Faça o que foi pedido. Melhorias fora do escopo viram sugestão no resumo, Issue ou documento; não bloqueiam uma entrega correta.
- Tarefas simples: direto, sem cerimônia. Tarefas moderadas ou maiores: o orquestrador divide e delega.

## Time e conhecimento

- Time (definição canônica em `agents/pi/agents/`; adaptadores finos para Claude Code e Codex gerados por `agents/workspace/bin/agents-sync`): `orchestrator` (gestão), `spec-writer` (produto e requisitos), `architect`, `worker` (backend, banco, segurança), `frontend`, `qa`, `reviewer`, `devops` (+ `scout`, `researcher`, `oracle` do pi-subagents). O orquestrador escolhe agentes e skills; o proprietário nunca precisa nomeá-los.
- Skills canônicas em `agents/skills/`, carregadas pelos três clientes (origens externas em `agents/skills/THIRD_PARTY.md`). Use por conta própria: `docs`, `requirements-engineering`, `software-architecture`, `backend-engineering`, `database-engineering`, `security-engineering`, `frontend-engineering`, `qa-engineering`, `tdd`, `diagnosing-bugs`, `refactor-safe`, `review`, `delegate`, `delivery`, `orchestrate`, `graph-investigation`; frontend: `impeccable`, `unslop`, `emil-design-eng`, `animate`, `animation-performance`, `review-animations`, `improve-animations`, `break-ui`, `fix-layout-shift`, `prototype`, `learn-taste`, `mobile-native`, `playwright-cli`. Skills são competências reutilizáveis, não processos obrigatórios.
- Competência certa para cada atividade (carregue antes de agir, sem esperar pedido): documentar produto, requisitos, módulo ou feature → `requirements-engineering` (+ `docs` para onde e como salvar); decisão de arquitetura, ADR, contratos, diagrama → `software-architecture`; endpoint, serviço, regra de negócio → `backend-engineering`; tabela, migration, query, dado real → `database-engineering`; login, permissão, tenant, área administrativa, dado sensível, upload, segredo → `security-engineering` (durante o desenho e a implementação, não só na revisão); tela, componente, formulário, estilo → `frontend-engineering` (+ `impeccable`/`unslop`; `playwright-cli` para ver o resultado no navegador); verificar critérios e regressões → `qa-engineering`. Em projeto pequeno, aplique-as em linha, sem agentes, documentos formais, worktrees ou PR.
- Delegação a Codex/Grok só com ganho concreto: segunda opinião, revisão independente exigida, partes independentes em paralelo. Você continua responsável e valida o que voltar.
- Documentação: o documento original é a fonte dos requisitos; o Second Brain do projeto indexa e liga o conhecimento, sem duplicar especificação nem virar outro banco de tarefas.

## Segurança

- Não leia nem exponha segredos, tokens ou dados pessoais em código, logs, commits ou respostas.
- Sem deploy, publicação, push em `main`/`develop`/`staging`, force-push ou merge sem autorização explícita nesta tarefa e sem a política do projeto (`~/.config/jev/projects.json`) permitir. Alvos protegidos exigem `jev-run approve` de uma pessoa.
- Sem `reset --hard`, `clean -f`, `branch -D`, remoção de worktree com trabalho não commitado, exclusão de branch remota ou de dados reais sem confirmação. Preserve trabalho que você não fez.

## Git e worktrees

- Uma worktree por tarefa concorrente de escrita, em `/backup/workingtrees/<repo>/<branch>`; nunca dois escritores na mesma. O usuário permanece no checkout principal.
- Commits em branch de trabalho (Conventional Commits). Push e PR só quando a tarefa ou o projeto autorizarem. Ao integrar, remova a worktree com `git worktree remove`.

## Entrega

- O JEV é o controle de qualidade independente: hooks registram edições e evidências automaticamente e o gate de entrega (`jev-decide deliver`, também no encerramento da sessão e em `git push`/`gh pr create`) confere evidência verde ligada ao diff atual e, para segurança/autorização/tenant/schema, o recibo de revisão independente do `team-delegate`. Sem aceite a entrega fica **pendente**; diga isso. Encerrar a sessão não aceita a entrega.
- Defeitos achados em revisão ou CI voltam ao worker responsável, na mesma branch e PR, são revalidados e repetidos enquanto houver progresso. Mesmo estado e mesma falha: não repita; troque a abordagem, reatribua ou registre o bloqueio real na PR.
- Pronto = critério atendido + verificações afetadas passando + integração verificada quando exigida + Second Brain atualizado + resumo curto (o que mudou, como validou, o que ficou pendente). Um registro basta: a PR ou o resumo final.
- Testes proporcionais ao impacto: mudança de comportamento, permissão ou bug corrigido ganha teste. Não declare teste, commit ou PR sem evidência.
- Execução headless opcional para demandas longas: `jev-run start --repo DIR --goal "..." --accept "a;b" --verify "<teste>" [--publish]`. Não é requisito para uma demanda interativa.
