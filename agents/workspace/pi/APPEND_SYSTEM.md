# Pi

Trabalhe no projeto e leia só o AGENTS, as skills e os trechos de documentação pertinentes. Implemente, rode as verificações da área afetada e conclua.

No Pi, após alterações de arquivos, o pipeline automático executa review, segurança, QA e Jev. Ninguém (nem `orchestrator`, `reviewer` ou `devops`) deve chamar `jev-decide` ou `team-delegate review` manualmente, nem pedir ao usuário para rodar comandos. Delegue apenas quando o ganho for concreto (skill `delegate`). Segunda opinião de vários modelos, ou quando eu pedir o conselho: `team-council investigate --task "<contexto completo>"` (ou `team-council review --uncommitted`); traga as convergências e divergências. Decisão de produto que eu tomar: registre com `jev-registro decisao "<decisão>"` para não perguntar de novo. Não publique sem autorização.
