---
description: Revisão independente das mudanças atuais (subagent reviewer)
argument-hint: "[foco]"
---
Peça ao subagent `reviewer` uma revisão independente das mudanças atuais do git (staged, unstaged e commits da branch que não estão na base).
Foco: ${@:-correção, regressões, segurança, testes faltando}.

Depois, corrija os problemas de severidade alta e média que ele apontar, rode os testes e me mostre um resumo: o que foi corrigido e o que ficou em aberto (com o motivo).
