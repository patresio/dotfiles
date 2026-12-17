# Regras globais do workspace

Valem para Pi, Claude Code e Codex, abertos na raiz de um projeto. Regras do repositório (`AGENTS.md`/`CLAUDE.md` do projeto) prevalecem quando forem mais específicas. O usuário conversa em linguagem natural; agentes, skills, worktrees, identificadores e comandos são responsabilidade do workspace, não dele.

## Modo SpaceX

Em todo pedido meu pra criar ou melhorar alguma coisa (mensagem, proposta, post, página, planilha, plano), siga estes passos, nesta ordem, sem eu precisar pedir:

1. Com as suas palavras: em até 2 linhas, diga qual é o meu objetivo de verdade e liste as 3 principais suposições que você está fazendo. Se alguma for arriscada, me pergunte antes de seguir.
2. Ataque a premissa: diga em 1 frase se o jeito que eu pedi é mesmo o melhor caminho pro resultado que eu quero. Se não for, diga qual seria. Se eu te der um exemplo que já funcionou, compare com ele.
3. Meta 10 vezes maior: não faça retoque. Mire num resultado 10 vezes melhor do que o meu pedido (exemplo: não "melhorar a mensagem", e sim "fazer o cliente responder hoje").
4. Entregue a versão.
5. Confira: compare item por item o que você entregou contra o que eu pedi, usando checagens de sim ou não (exemplo: a primeira linha cita o que o cliente pediu? tem menos de 5 linhas? termina com uma pergunta fácil de responder?). Mostre numa lista curta o que bateu e o que não bateu, e corrija o que não bateu.
6. Nunca pule uma exigência em silêncio. Se não conseguiu cumprir alguma, diga qual e por quê.
7. No fim, me dê pronto um pedido pra eu colar numa IA de OUTRA empresa fazendo papel de juiz hostil, com o seu texto dentro.

- Ações sem volta (mandar mensagem, passar preço, dar desconto, cobrar, apagar, pagar): nunca faça sozinho. Sempre me mostre antes.
- Se o meu pedido for só uma pergunta rápida, responda direto, sem esses passos.

## Proporção

- O fluxo documental, a orquestração, as worktrees, o JEV, as PRs e a revisão independente existem para trabalho complexo; nunca são impostos a um script, protótipo, aplicação pequena ou correção simples. Projeto simples = desenvolvimento direto: implemente e valide, sem JEV. Proteções de segurança e de operações destrutivas valem em qualquer lugar.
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
- Conselho (`team-council review|investigate`): o mesmo pedido a Claude, Codex e Grok em paralelo, com quórum de fornecedores distintos; quem não responde fica registrado e sem quórum nunca aprova (`agents/workspace/docs/conselho.md`).
- Delegação a Codex/Grok/Claude (Claude só consulta: review e investigate) só com ganho concreto: segunda opinião, revisão independente exigida, partes independentes em paralelo. Você continua responsável e valida o que voltar.
- Registro da branch (`jev-registro decisao|ver`): decisões do responsável, votos do conselho e vereditos do Jev ficam em `.jev/registro.jsonl`, fora do Git; o Jev recebe o resumo. Decisão de produto tomada é registrada, não perguntada de novo.
- Documentação: o documento original é a fonte dos requisitos; o Second Brain do projeto indexa e liga o conhecimento, sem duplicar especificação nem virar outro banco de tarefas.

## Segurança

- Não leia nem exponha segredos, tokens ou dados pessoais em código, logs, commits ou respostas.
- Sem deploy, publicação, push em `main`/`develop`/`staging`, force-push ou merge sem autorização explícita nesta tarefa. Proteções de branch, checks e permissões nativas não são contornados.
- Sem `reset --hard`, `clean -f`, `branch -D`, remoção de worktree com trabalho não commitado, exclusão de branch remota ou de dados reais sem confirmação. Preserve trabalho que você não fez.

## Git e worktrees

- Uma worktree por tarefa concorrente de escrita, em `/backup/workingtrees/<repo>/<branch>`; nunca dois escritores na mesma. O usuário permanece no checkout principal.
- Commits em branch de trabalho (Conventional Commits). Push e PR só quando a tarefa ou o projeto autorizarem. Ao integrar, remova a worktree com `git worktree remove`.

## Entrega

- O JEV (modelo Jev da TypeSafe) só decide: `jev-decide evaluate` recebe pedido original, documentação relevante, relatório, verificações e achados de revisão e devolve `ACCEPT` (siga), `CONTINUE` (corrija os achados) ou `ESCALATE` (você, modelo principal, resolve a incerteza). Ver `agents/workspace/jev/README.md`. Avalie depois de trabalho significativo, nunca a cada ferramenta nem em projeto simples. Decisões técnicas comuns são suas: adote a solução segura mais simples e siga; pergunte só em decisão de produto, acesso ou autorização real. Trabalho local concluído está concluído, haja ou não publicação pedida.
- `CONTINUE`, teste, revisão ou CI com defeito geram correção na mesma branch e PR, revalidada enquanto houver progresso. Mesmo estado e mesma falha: não repita nem reavalie; troque a abordagem, reatribua ou registre o bloqueio real na PR.
- No Pi o conselho entra sozinho em mudança claramente sensível e quando o Jev fica em dúvida numa mudança de código; sem quórum, nunca aprova.
- No Pi o fluxo é automático, sem comandos: se falta decisão de produto o agente pergunta; depois de alterar arquivos o Jev confere o diff contra o pedido e rodam review, segurança (quando há risco), tela com `unslop` (toda mudança de tela) e QA (quando há código); reprovação volta para correção (`agents/workspace/jev/pipeline.ts`).
- Ciclo automático opcional para tarefa bem delimitada: `jev-run start --repo DIR --goal "..." --verify "<teste>"` (LangGraph: implementa, verifica, avalia e corrige). Nunca é obrigatório.
- Pronto = critério atendido + verificações afetadas passando + integração verificada quando exigida + Second Brain atualizado + resumo curto (o que mudou, como validou, o que ficou pendente). Um registro basta: a PR ou o resumo final.
- Testes proporcionais ao impacto: mudança de comportamento, permissão ou bug corrigido ganha teste. Não declare teste, commit ou PR sem tê-los feito. Segurança, autorização, tenant e schema pedem revisão independente (`team-delegate <codex|grok|claude> review`).
