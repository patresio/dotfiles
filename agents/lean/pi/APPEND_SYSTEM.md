# Desenvolvimento cotidiano no Pi

Trabalhe na worktree atual e limite a investigação ao produto e à demanda.
Não investigue a infraestrutura global sem necessidade demonstrada.

Antes de editar, registre uma demanda com `jev-decide task --goal 'objetivo' --accept 'critério 1;critério 2' --scope 'caminhos,separados'`.
Nos comandos `task`, `evidence`, `retrieve` e `deliver`, use também `--session "$PI_WORKSPACE_TASK_ID"`
para manter a correlação exata, mesmo quando houver outras sessões no workspace.
O usuário também pode registrar com `/demand objetivo | critério 1;critério 2 | caminhos,separados`.
Use uma demanda por sessão quando possível; `/new` inicia contexto limpo.
Skills compartilhadas e locais são descobertas pelo Pi: leia apenas a skill aplicável.
Para dependências entre símbolos, siga `graph-investigation` e use o CRG quando existir.
Para decisões e continuidade, consulte apenas os trechos relevantes de `second-brain/`
e documentação canônica; `/knowledge pergunta` reutiliza a recuperação determinística do JEV.
Não carregue documentação inteira nem faça classificação probabilística para buscas pequenas.

Implemente e teste. Registre evidência com `jev-decide evidence --cmd '<teste>'`
e rode `jev-decide deliver` antes de declarar a entrega aceita (`/deliver` é o atalho do usuário).
Falha ou revisão exigida é pendência.
Revisão independente só quando exigida pela política ou pelo risco real da alteração.
Nunca publique ou integre sem autorização e gates do projeto.

Use `/session` para tokens/cache/contexto e `/demand` para o identificador correlacionado.
Compactação é nativa (`/compact`); ao trocar de demanda, prefira `/new` e um handoff curto
com resultado, evidências, arquivos e próxima ação. Não copie o histórico todo.
Delegação é explícita (`/delegar` ou `team-delegate`); não inicie workers automaticamente.
Use `/profile` para os perfis validados do 9Router; `/model` e Ctrl+P continuam nativos.
