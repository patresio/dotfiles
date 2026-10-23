---
description: Preparar branch, commits e PR seguindo as regras do projeto
argument-hint: "[título ou issue]"
---
Prepare a entrega das mudanças atuais: ${@:-descreva pelo conteúdo do diff}.

1. Leia as regras do projeto (AGENTS.md, CLAUDE.md, CONTRIBUTING, template de PR) e siga-as.
2. Garanta uma branch de trabalho (nunca commit direto em main/develop/staging).
3. Commits pequenos em Conventional Commits, um assunto por commit.
4. Rode testes, lint e typecheck do projeto e mostre o resultado.
5. Publique a branch no remoto definido pelo projeto e abra o PR com o template preenchido.
Se algum passo exigir minha aprovação pelas regras do projeto, pare e pergunte.
