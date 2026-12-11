# JEV: controle de qualidade da entrega

Determinístico: nenhuma chamada de modelo em hooks nem no gate. Serve a qualidade, não à administração.

- `jev-decide hook`: adaptador único dos hooks do Claude Code, Codex e Pi (`hook.ts`). Registra objetivo, edições e evidência; barra repetição de comando que falhou com o mesmo estado; no `Stop` e antes de `git push`/`gh pr create` roda o gate.
- `jev-decide deliver`: avalia a entrega (`delivery.ts`). Códigos de saída: 0 accept, 1 incomplete, 2 review_required. Regras: evidência verde ligada ao hash do diff atual (obrigatória quando há código); critérios com fato Git (commit, push, merge, baseline) só valem com fato tipado e autêntico (`obligations.ts`); segurança, autorização, tenant e schema exigem recibo de revisão independente emitido pelo `team-delegate` para este diff (`receipts.ts`); escopo é só aviso.
- `jev-decide task|evidence|review|pending|status|kill`: usados por agentes e hooks, nunca exigidos do usuário. `task` é opcional: sem critérios declarados, o critério implícito é evidência verde atual.
- `taskstate.ts` guarda o estado da demanda e os limites anti-loop; `orchestration.ts` é o planejador determinístico (direto ou orquestrar, agentes e skills); `core.ts` tem configuração, redação de segredos e regras de classificação de diff; `worktree-lock.ts` garante um escritor por worktree.
- Configuração: `jev.config.json` (guardas `loop` e `stop`, `requireCriteria`). Kill switch: `jev-decide kill on`, `JEV_DECISIONS_KILL=1` ou `killSwitch: true`. Config ausente ou inválida = kill switch.
- Uma entrega sem aceite é registrada como pendente; encerrar a sessão não a aceita.
