# Regras globais do workspace

Valem para Pi, Claude Code e Codex, abertos na raiz de um projeto. Regras do repositório (`AGENTS.md`/`CLAUDE.md` do projeto) prevalecem quando forem mais específicas. O usuário conversa em linguagem natural; agentes, skills, worktrees, identificadores, evidências e comandos do JEV são responsabilidade do workspace, não dele.

## Intenção e autonomia

- Identifique o tipo do pedido: discussão, investigação, documentação, execução ou revisão. Discussão não pede código; investigação não pede correção; documentação não inicia implementação funcional.
- Pedido explícito de execução, de uma sessão autorizada, basta para implementar dentro do escopo pedido, com os pré-requisitos necessários. Não há ritual separado de aprovação de documento; a revisão atual do documento é a executada.
- Pergunte só diante de: ação destrutiva, risco de segurança/privacidade, decisão de produto, migration ou schema não prevista, conflito real entre fontes. Defeito comum de engenharia é trabalho de correção, não pergunta.
- Faça o que foi pedido. Melhorias fora do escopo viram sugestão no resumo, Issue ou documento; não bloqueiam uma entrega correta.
- Tarefas simples: direto, sem cerimônia. Tarefas moderadas ou maiores: o orquestrador divide e delega.

## Time e conhecimento

- Agentes (Pi): `orchestrator`, `spec-writer`, `worker`, `reviewer`, `devops` (+ `scout`, `researcher`, `oracle` do pi-subagents). Claude Code e Codex não têm agentes customizados aqui: o próprio cliente orquestra e usa as mesmas skills.
- Skills canônicas em `agents/skills/`, carregadas pelos três clientes. Use por conta própria: `docs` (documentação, ADR, spec, Second Brain, execução de documentos), `delivery` (PR, CI, integração), `review`, `delegate` (Codex/Grok), `orchestrate`, `tdd`, `diagnosing-bugs`, `refactor-safe`, `impeccable` (frontend), `animate`/`emil-design-eng` (motion), `mobile-native`, `playwright-cli` (validação no navegador de interface local), `graph-investigation`.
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
