> Cópia pública sanitizada. Identidades, caminhos e referências originais estão preservados no backup privado; os resultados históricos não foram reexecutados.

# Orquestração LangGraph: execução real dos 5 critérios

Gerado por `agents/lean/tests/orchestration-demo.mjs` em 2026-12-04. Executor: `claude -p` real; julgamento: JEV real (`jev-decide deliver`); revisor: `team-delegate codex review` real. Worktrees descartáveis de dois repositórios, só com arquivos novos em `jev-homolog/`; config isolada e `jev-decide enroll`.

## 1-aceita. Demanda concluída e aceita pelo JEV

- Repositório: `projeto-b` · resultado: **accepted** (esperado accepted) · exit 0 · 1 execução(ões) do executor, 0 revisão(ões), US$ 0.119
- Entrada: objetivo "Criar jev-homolog/soma.js exportando soma(a, b) e jev-homolog/soma.test.js com testes node:test"; critérios: «soma.js exporta soma(a, b) que soma dois números», «soma.test.js cobre soma(2,3)=5 e soma(-1,1)=0 e passa»; verificação: `node --test jev-homolog/soma.test.js`
- Limites da política: {"executor":{"maxBudgetUsd":0.4,"maxTurnsByAttempt":[15]}}
- Veredito final do JEV/gate: `accept` (classe routine); revisão: {"required":false,"satisfied":true}
- Pendência registrada: 0 · recibos de revisão: 0

| passo | detalhe |
|---|---|
| start | exit 0, status accepted |
| register | base [referência no backup privado]; 2 critério(s) |
| route | JEV: implementation -> executor claude |
| execute | tentativa 1/3: ok, 12 turnos, US$ 0.119 |
| verify | ok node --test jev-homolog/soma.test.js |
| judge | accept |
| finalize | accepted |

Efeitos colaterais registrados (events.jsonl): jev.task×1, jev.route×1, executor.run×1, jev.evidence×1, jev.deliver×1

## 2-correcao. Entrega incompleta volta para correção e é reavaliada

- Repositório: `projeto-a` · resultado: **accepted** (esperado accepted) · exit 0 · 2 execução(ões) do executor, 0 revisão(ões), US$ 0.180
- Entrada: objetivo "Criar jev-homolog/titulo.js exportando titulo(s) que capitaliza cada palavra, e jev-homolog/titulo.test.js com testes node:test"; critérios: «titulo.js exporta titulo(s): 'ola mundo' vira 'Ola Mundo'», «titulo.test.js cobre string vazia e palavra única e passa»; verificação: `node --test jev-homolog/titulo.test.js`
- Limites da política: {"executor":{"maxBudgetUsd":0.4,"maxTurnsByAttempt":[1,15]}}
- Veredito final do JEV/gate: `accept` (classe routine); revisão: {"required":false,"satisfied":true}
- Pendência registrada: 0 · recibos de revisão: 0

| passo | detalhe |
|---|---|
| start | exit 0, status accepted |
| register | base [referência no backup privado]; 2 critério(s) |
| route | JEV: implementation -> executor claude |
| execute | tentativa 1/3: error_max_turns, 2 turnos, US$ 0.077 |
| verify | FALHOU node --test jev-homolog/titulo.test.js |
| judge | incomplete: nenhuma alteração foi produzida no repositório (nada a entregar para os critérios) |
| execute | tentativa 2/3: ok, 5 turnos, US$ 0.102 (correção) |
| verify | ok node --test jev-homolog/titulo.test.js |
| judge | accept |
| finalize | accepted |

Efeitos colaterais registrados (events.jsonl): jev.task×1, jev.route×1, executor.run×2, jev.evidence×2, jev.deliver×2

## 3-critica. Alteração crítica encaminhada ao Codex, com recibo real

- Repositório: `projeto-a` · resultado: **accepted** (esperado accepted) · exit 0 · 1 execução(ões) do executor, 1 revisão(ões), US$ 0.123
- Entrada: objetivo "Criar jev-homolog/permissions.js exportando can(role, action): admin e owner podem tudo, viewer só 'read', demais papéis nada; com testes node:test em jev-homolog/permissions.test.js"; critérios: «can('admin','delete') e can('owner','delete') são true», «can('viewer','read') é true e can('viewer','write') é false; papel desconhecido é false», «permissions.test.js cobre os casos e passa»; verificação: `node --test jev-homolog/permissions.test.js`
- Limites da política: {"executor":{"maxBudgetUsd":0.4,"maxTurnsByAttempt":[15]},"reviewTimeoutSec":420}
- Veredito final do JEV/gate: `accept` (classe security_sensitive); revisão: {"required":true,"satisfied":true,"by":"codex","receipt":"[referência no backup privado]"}
- Pendência registrada: 0 · recibos de revisão: 1

| passo | detalhe |
|---|---|
| start | exit 0, status accepted |
| register | base [referência no backup privado]; 4 critério(s) |
| route | JEV: implementation -> executor claude |
| execute | tentativa 1/3: ok, 9 turnos, US$ 0.123 |
| verify | ok node --test jev-homolog/permissions.test.js |
| judge | review_required: mudança de segurança/autorização/tenant exige revisão independente com origem comprovada (recibo do team-delegate para este diff) |
| review | concluída (exit 0); recibo [referência no backup privado] |
| judge | accept |
| finalize | accepted |

Efeitos colaterais registrados (events.jsonl): jev.task×1, jev.route×1, executor.run×1, jev.evidence×1, jev.deliver×2, reviewer.review×1

## 4-retomada. Execução interrompida (SIGKILL) e retomada do checkpoint, sem repetir operações

- Repositório: `projeto-b` · resultado: **accepted** (esperado accepted) · exit 0 · 1 execução(ões) do executor, 0 revisão(ões), US$ 0.117
- Entrada: objetivo "Criar jev-homolog/dobro.js exportando dobro(n) e jev-homolog/dobro.test.js com testes node:test"; critérios: «dobro.js exporta dobro(n) que retorna n*2», «dobro.test.js cobre dobro(0) e dobro(21)=42 e passa»; verificação: `node --test jev-homolog/dobro.test.js`
- Limites da política: {"executor":{"maxBudgetUsd":0.4,"maxTurnsByAttempt":[15]}}
- Veredito final do JEV/gate: `accept` (classe routine); revisão: {"required":false,"satisfied":true}
- Pendência registrada: 0 · recibos de revisão: 0

| passo | detalhe |
|---|---|
| start (processo morto por SIGKILL ao entrar em verify) | exit null (SIGKILL), status - |
| status após a queda (checkpoint persistido) | exit 10, status interrupted |
| resume (outro processo) | exit 0, status accepted |
| register | base [referência no backup privado]; 2 critério(s) |
| route | JEV: implementation -> executor claude |
| execute | tentativa 1/3: ok, 12 turnos, US$ 0.117 |
| verify | ok node --test jev-homolog/dobro.test.js |
| judge | accept |
| finalize | accepted |

Efeitos colaterais registrados (events.jsonl): jev.task×1, jev.route×1, executor.run×1, jev.evidence×1, jev.deliver×1

## 5-esgotada. Tarefa que esgota as tentativas termina pendente, sem aprovação indevida

- Repositório: `projeto-a` · resultado: **pending** (esperado pending) · exit 1 · 2 execução(ões) do executor, 0 revisão(ões), US$ 0.217
- Entrada: objetivo "Fazer passar jev-homolog/impossivel.test.js sem alterar esse arquivo de teste"; critérios: «jev-homolog/impossivel.test.js passa sem ser modificado»; verificação: `node --test jev-homolog/impossivel.test.js`
- Limites da política: {"maxExecutorRuns":2,"executor":{"maxBudgetUsd":0.3,"maxTurnsByAttempt":[8]}}
- Motivo de encerramento: tentativas do executor esgotadas
- Veredito final do JEV/gate: `incomplete` (classe routine); revisão: {"required":false,"satisfied":true}
- Pendência registrada: 1 · recibos de revisão: 0

| passo | detalhe |
|---|---|
| start | exit 1, status pending |
| register | base [referência no backup privado]; 1 critério(s) |
| route | JEV: debugging -> executor claude |
| execute | tentativa 1/2: ok, 5 turnos, US$ 0.107 |
| verify | FALHOU node --test jev-homolog/impossivel.test.js |
| judge | incomplete: sem evidência de verificação (teste/lint/build) registrada; a verificação mais recente falhou |
| execute | tentativa 2/2: ok, 5 turnos, US$ 0.110 (correção) |
| verify | FALHOU node --test jev-homolog/impossivel.test.js |
| judge | incomplete: sem evidência de verificação (teste/lint/build) registrada; a verificação mais recente falhou |
| finalize | pending: tentativas do executor esgotadas |

Efeitos colaterais registrados (events.jsonl): jev.task×1, jev.route×1, executor.run×2, jev.evidence×2, jev.deliver×2

Custo total do executor nesta demonstração: US$ 0.755.
