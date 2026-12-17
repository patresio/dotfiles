# Conselho de revisão e registro da branch

## Conselho (`team-council`)

O mesmo pedido, ao mesmo tempo, para Claude (Anthropic), Codex (OpenAI) e Grok (xAI), pelo `team-delegate`, sempre em consulta (só leitura).

```sh
team-council investigate --task "<contexto completo: eles não veem a conversa>"   # segunda opinião
team-council review --uncommitted [--task "foco"]                                  # revisão do mesmo snapshot por todos
# opções: --cwd DIR · --base REF · --commit SHA · --members claude,codex,grok · --quorum 2 · --timeout 1200
```

| Situação | Resultado |
|---|---|
| quórum de fornecedores distintos respondeu e todos aprovam | `PASS` (saída 0) |
| algum reprova | `FAIL` (saída 1), com "divergem" se houver aprovação também |
| abaixo do quórum | `SEM_QUORUM` (saída 7): nunca aprova |
| `investigate` com quórum | `OK` (saída 0), opiniões lado a lado |

- **Fallback:** quem não responde (sem login, cota, CLI ausente, tempo esgotado, violou o modo leitura) aparece com o motivo e não conta; os outros seguem.
- **Saída:** resumo no terminal; respostas completas e `resumo.md` em `.jev/council/<data>-<modo>/`; o voto vai para o registro.
- **Quando:** gatilho fixo — você pede, o coordenador usa para segunda opinião, ou a regra de revisão independente (segurança, autorização, tenant, schema). Não é decisão do modelo a cada passo; o pipeline automático do Pi continua com a própria revisão.
- **Isolamento:** o do `team-delegate` (segredos mascarados, sem escrita, sem delegação recursiva); dentro de uma delegação o conselho é recusado (saída 3).
- **Ainda não:** Antigravity e OpenCode como membros (falta adaptador no `team-delegate` e confirmar modo somente leitura de cada um); servidor MCP como porta de entrada para clientes sem terminal.

## Registro da branch (`jev-registro`)

`.jev/registro.jsonl` na raiz do repositório, fora do Git por exclusão local (`.git/info/exclude`), só acréscimo, chaveado pela branch.

```sh
jev-registro decisao "pacote @escopo/x, versão 0.1.0, público"   # decisão do responsável
jev-registro ver [--json]                                         # resumo da branch
```

- Guarda decisões do responsável, votos do conselho e vereditos do Jev (pipeline do Pi e `jev-decide`).
- O Jev recebe um resumo curto e datado (últimas 5 decisões, 2 conselhos, 3 vereditos) como `history`: decisão registrada resolve "falta decisão do responsável", inclusive em sessão nova; o histórico nunca prova que o trabalho atual está pronto.
- Passa pela mesma redação de segredos e sai da máquina junto com a evidência enviada à TypeSafe.
- Não é banco de tarefas nem substitui o Second Brain.
