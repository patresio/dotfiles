# Catálogo do 9Router para Pi

Atualizado em 2026-12-08. Composição baseada no inventário e nas provas salvas em `~/.9router/audit/infra-001-20261207/`, `infra-002-20261207/`, `ops-20261207/` e `ops-diverse-20261207/`. Os combos foram aplicados pelo script operacional existente. Não foram feitas novas inferências.

## Estado em 2026-12-16 (leia antes do resto)

- `pi-memory` foi retirado do repositório (`settings.json`, `/profile`, exemplo de catálogo e executor): o combo não existe no 9Router (`pi --list-models 9router` e `/9router-reload` não o listam) e os dois modelos dele também não estão mais no catálogo.
- O catálogo atual não lista nenhum modelo `cf/…` (Cloudflare) nem `groq/openai/gpt-oss-20b`, que aparecem como primeiros destinos de FAST, DEV, REVIEW e REASON abaixo. Hipótese: essas cadeias hoje caem direto nos fallbacks seguintes. Confirme com `router-drift` (somente leitura) antes de confiar nesta tabela.

## Combos principais

O delimitador `>` indica fallback sequencial: o 9Router avança quando o modelo anterior falha, está indisponível ou devolve limite/cota. O primeiro candidato saudável é mantido para favorecer o cache de prompt. Não há paralelismo ou consenso entre os modelos.

| Combo | Modelos, na ordem efetiva | Adequação e evidência |
|---|---|---|
| `FAST` | `groq/openai/gpt-oss-20b` → `cf/@cf/openai/gpt-oss-20b` → `cx/gpt-6.1-sol` → `gcli/grok-4.7-build-fast` | Mudanças pequenas. Groq 20B teve a menor latência observada e passou código/tools/JSON/stream em contexto pequeno; os dois últimos usam quota das assinaturas existentes. |
| `DEV` | `cf/@cf/openai/gpt-oss-120b` → `cf/@cf/mistralai/mistral-small-3.1-24b-instruct` → `groq/openai/gpt-oss-20b` → `cx/gpt-6.1-sol` → `gcli/grok-4.7-build-fast` | Implementação e testes. Cloudflare 120B e Mistral Small Cloudflare passaram provas delimitadas de código/tools; Groq 20B é rápido para tarefas curtas. Codex/Grok são últimos fallbacks. |
| `REASON` | `cf/@cf/openai/gpt-oss-120b` → `groq/openai/gpt-oss-120b` → `cx/gpt-6.1-sol` → `gcli/grok-4.7` → `cc/claude-opus-5-5` | Arquitetura e problemas difíceis. CF/Groq tiveram raciocínio sintético testado; Codex e Grok têm provas de raciocínio. Claude Opus está no fim da cadeia, mas o provider está desativado até renovação/validação. |
| `REVIEW` | `cf/@cf/mistralai/mistral-small-3.1-24b-instruct` → `groq/openai/gpt-oss-120b` → `cx/gpt-6.1-sol` → `gcli/grok-4.7` → `cc/claude-sonnet-5-5` | Revisão, documentação e qualidade. Grok passou um probe de revisão/documentação; os demais têm provas limitadas de review/tools. Claude Sonnet fica no fim e permanece indisponível enquanto a conexão estiver inativa. A cadeia não é revisão independente/consenso. |
| `pi-memory` | `groq/openai/gpt-oss-20b` → `cf/@cf/openai/gpt-oss-20b` | Perfil leve para leitura, organização e síntese de memória recuperada pelo JEV. Groq Free é o primeiro destino; Cloudflare Free é fallback. Contexto operacional recomendado: até 4k tokens, pois é o limite exercitado no Groq 20B. Sem fallback Codex, Grok ou Claude. |

Os quatro combos principais aproveitam até cinco modelos e provedores distintos por tarefa. Codex e Grok foram testados em 2026-12-07. Claude consta apenas nos dois combos avançados porque o owner pediu sua inclusão, mas `claude` está `isActive=false`, aguardando a renovação prevista para 2026-12-09 e validação. Não reativei credenciais nem fiz chamada. Até lá, o 9Router deve seguir para o próximo membro da cadeia se a conexão não estiver disponível.

Após `/9router-reload`, Pi e `/v1/models` concordaram: todos anunciam contexto de 128k; FAST, DEV, REASON e `pi-memory` anunciam saída máxima de 16.384 tokens; REVIEW anuncia 64.000. Para `pi-memory`, o limite operacional recomendado é 4k de entrada, correspondente ao maior contexto exercitado no primeiro destino Groq 20B; o fallback Cloudflare não justifica aumentar esse limite sem teste.

## Uso pelo Pi e relação com JEV

`agents/workspace/pi/settings.json` oferece FAST, DEV, REASON, REVIEW e `pi-memory`; o padrão continua `DEV` com thinking `low`. A extensão `/profile` expõe os nomes `FAST`, `DEV`, `REASON`, `REVIEW` e `PI-MEMORY`; esse último aponta para o ID minúsculo `9router/pi-memory`.

O JEV mantém seu classificador nativo TypeSafe (`jevModel: jev-1.14.0`). Não substituí esse classificador por um modelo de chat. A integração é pelo Pi: `/knowledge pergunta` recupera trechos locais deterministicamente; depois, se a tarefa for resumir ou preparar uma memória, escolha `/profile PI-MEMORY` para a geração econômica. A recuperação, o gate, o cache e a telemetria JEV continuam iguais e não fazem uma chamada adicional ao modelo.

## Custos, quotas e retry

- Groq Free foi confirmado pelo usuário; o último limite observado foi 8.000 TPM e 1.000 requests/dia. Cloudflare Free foi confirmado, com 10.000 neurons/dia compartilhados entre os modelos Free.
- Codex e Grok usam conexões de assinatura existentes, não API pay-as-you-go. Os últimos snapshots de quota são de 07/12 e podem estar desatualizados; upstream pode recusar chamadas após esgotamento.
- Nenhuma nova cobrança, API pay-as-you-go ou credencial foi habilitada. Claude permanece inativo até renovação/validação.
- O serviço usa fallback nativo, não round-robin: o round-robin global tem sticky limit 1, alternaria modelos a cada chamada e reduziria cache. Retries de provider permanecem zero; ao receber erro de quota/transiente, o router segue para o próximo modelo.
- O 9Router 0.5.128 instalado não oferece limite de gasto por combo. As cadeias limitam as origens a contas Free confirmadas e quotas de assinaturas existentes, mas não há hard cap monetário no router.

## Candidatos fora das cinco cadeias

- `cf/@cf/google/gemma-4-26b-a4b-it`: respondeu em documentação, JSON, tools e visão sintética; OCR complexo não foi validado. Não entrou por haver candidatos mais adequados a código/revisão nas quatro cadeias.
- `cf/@cf/zai-org/glm-4.7-flash`: HTTP 200 e tool call, mas falhou semanticamente em revisão.
- `groq/openai/gpt-oss-120b`: útil em raciocínio/revisão sintéticos; falhou num microteste de código, por isso não está em FAST/DEV.
- `agnes/agnes-2.5-flash`: HTTP 200, porém tool call vazio e documentação reprovada. Agnes 3.0 teve smoke anterior no Pi, mas custo/autorização da API não estão confirmados.
- Gemini Flash-Lite: probes retornaram 503 e 404. Mistral Codestral e Kimchi GLM retornaram 402. Muse Spark retornou 402.
- OpenRouter: modelos responderam em provas históricas de outubro, mas a consulta autenticada em dezembro retornou 401; não considero atualmente acessíveis.
- Ollama: um modelo respondeu em outubro, mas os snapshots atuais mostram allowance zero nas conexões.
- CoArena `ergo-1-0`: catálogo anunciado sem credencial/condições verificadas; sem probe válido.
- Claude: modelo listado nas duas cadeias avançadas, mas provider inativo até renovação/validação.

## Aplicação

- Spec privado no servidor: `~/.9router/combos.spec` (modo 0600).
- Backup da spec anterior: `~/.9router/audit/combos.spec-20261208-before-pimemory`.
- Backup completo do SQLite/settings: `~/.9router/audit/combos-settings-20261208-091308.json`.
- Combos legados no servidor foram preservados; só FAST, DEV, REASON, REVIEW e `pi-memory` foram editados.
- `/v1/models`, estratégia `fallback`, `PRAGMA integrity_check` e estado do serviço foram verificados após aplicação. Sem inferência nova.
