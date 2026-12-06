---
name: team
description: Conduz trabalho com especialistas externos (Codex e Grok) quando há ganho concreto. Use quando o usuário disser "utilize sua equipe", "faça uma revisão em dupla", "divida o trabalho", "em paralelo", "delegue o backend ao Codex enquanto você faz o frontend", ou em tarefa grande com partes independentes. Não use para tarefas simples, conversas ou pedidos que você resolve sozinho.
allowed-tools: Bash(team-delegate:*) Bash(jev-consult:*) Bash(herdr-delegate:*)
---

# Equipe

Você é o responsável pela tarefa. Delegar é opcional e só vale quando há ganho concreto: independência, paralelismo real ou uma segunda opinião. Os especialistas não delegam: o `team-delegate` recusa chamadas aninhadas.

## Modos

| Modo | Quando usar | Como |
|---|---|---|
| Direto | Pedido simples ou localizado | Você faz. Sem delegação. |
| Investigar | Causa desconhecida, pesquisa ampla | Você investiga. Se ajudar, o Grok ou o Codex fazem `investigate` em paralelo, só leitura. |
| Construir | Feature com partes separáveis | Você implementa. Uma parte independente pode ir para o Codex ou o Grok com `implement`, em worktree própria. |
| Revisar | Validar uma mudança | Você implementa e o Codex ou o Grok revisam. Ou eles implementam e você revisa o diff. |
| Revisão em dupla | Mudança arriscada | Dois revisores independentes sobre o mesmo snapshot, ambos só leitura. Ver abaixo. |
| Paralelo | Responsabilidades independentes | Cada escritor tem a sua worktree. Os leitores podem compartilhar o snapshot. |

Na dúvida sobre estratégia em tarefa grande, consulte a skill `jev`. Ela é consultiva.

## Contrato de delegação

Passe a tarefa inline em `--task '...'` (aspas simples, pode ter várias linhas; evite `mktemp`, heredoc e `$PWD`, que exigem aprovação manual), contendo:
- objetivo;
- diretório ou worktree;
- branch e SHA;
- arquivos sob responsabilidade do especialista;
- restrições;
- critérios de aceite;
- testes a executar;
- operações proibidas.

Não envie o histórico da conversa nem segredos. O `team-delegate` acrescenta as regras fixas: sem recursão, sem git de escrita, sem credenciais, e o formato da resposta (resultado, arquivos, testes, evidências, bloqueios).

## Paralelismo

- Uma worktree por tarefa de escrita concorrente. Para criá-la, reaproveite o herdr:
  `herdr-delegate --repo <caminho absoluto do repo> --branch <branch> --create --base <base> --prepare-only`.
  A worktree fica em `/backup/workingtrees/<repo>/<branch>`. Depois passe `--cwd` dessa worktree ao `team-delegate`.
- Se o usuário quiser acompanhar o especialista num pane interativo, use `herdr-delegate --kind codex|pi|claude`. Nem toda delegação precisa de pane.
- Rode cada `team-delegate` com `run_in_background` e continue o seu trabalho. Você é notificado quando ele terminar. Não use sleep nem polling.
- Ao integrar o trabalho de outra worktree, revise o diff e rode os testes. Commits na branch de trabalho seguem a autorização global; push e merge obedecem ao AGENTS.md global e à política privada do projeto.

## Revisão em dupla

1. Fixe o snapshot: o SHA da HEAD e o escopo (`--uncommitted`, `--base` ou `--commit`).
2. Rode em paralelo, em background:
   `team-delegate codex review <escopo>` e `team-delegate grok review <escopo>`.
3. Junte os achados e deduplique. Cada achado precisa de arquivo:linha, impacto e evidência. Classifique cada um como confirmado (você reproduziu ou leu o código e ele procede), hipótese ou falso positivo. Estilo não é bug.
   Enquanto os revisores rodam, não escreva na árvore (rode testes com `python3 -B` ou equivalente, sem gerar arquivos).
4. Corrija só os achados confirmados dentro do escopo autorizado, rode os testes e encerre. Se a alteração exigir recibo e o diff mudar, siga o gate de revisão obrigatória abaixo.

## Revisão obrigatória (gate de entrega)

Mudança de segurança, autorização, tenant ou schema só é aceita pelo `jev-decide deliver` com **recibo**: o `team-delegate <codex|grok> review --uncommitted` (ou `--base <SHA da base da demanda>` com a árvore limpa e tudo commitado) emite o recibo sozinho, amarrado ao diff exato. Não existe comando para declarar a revisão. Se você corrigir um achado depois, o diff muda e o recibo deixa de valer: nesse caso (e só nele) uma nova revisão é necessária, no máximo duas por tarefa; no limite, reporte a entrega como pendente (`review_required`) com os achados. Revisão por `--commit` ou sem escopo não gera recibo.
Registre a demanda antes (`jev-decide task --goal ... --accept ... --scope ...`, sem `--session`): o gate avalia contra esses critérios.

## Validação do que volta

Leia o resultado de cada especialista e confira as afirmações no código e nos testes. Saída 6 indica que o índice do Git ou a árvore mudaram em modo de leitura: trate como incidente e descarte o resultado. Saída 4 indica que falta login: peça ao usuário `! codex login` ou `! grok login`.
