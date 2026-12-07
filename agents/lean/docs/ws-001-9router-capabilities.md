# WS-001 — contrato de capacidades do workspace para o 9Router

Data: 2026-12-07. Estado: requisitos do cliente, aguardando homologação do responsável pela INFRA-001. Este documento complementa [model-profiles.example.json](../pi/model-profiles.example.json); não configura servidor, provedor ou IDs de modelos.

## Problema

O workspace precisa selecionar modelos por capacidade comprovada. Nome de combo, custos zerados e janela inferida pelo adapter não comprovam capacidade nem gratuidade. O JEV permanece responsável por classificação e seleção de contexto; o router fornece inferência.

## Solução: requisitos de capacidade

Contexto abaixo é orçamento inicial de trabalho em tokens, incluindo instruções, ferramentas e saída reservada, e não exigência de carregar a janela inteira. Raciocínio é a necessidade da tarefa; não equivale a um parâmetro suportado por todo provedor. Latência é tolerância do usuário, sem SLA homologado. Qualidade alta exige testes/evidências; crítica exige revisão independente quando prevista pela política.

| Capacidade | Raciocínio | Contexto alvo | Tool calling | Saída estruturada | Visão | Latência tolerável | Qualidade | Gratuito admissível | Fallback |
|---|---|---|---|---|---|---|---|---|---|
| Classificação | baixo; contratos atômicos JEV | 4–8k | dispensável | obrigatória: enum/confiança validados | não | baixa, prazo do contrato | alta em política | sim, após avaliação | piso determinístico existente |
| Retrieval e organização | BM25 determinístico; baixo na relevância opcional | 8–16k | leitura local | obrigatória na classificação opcional | não | baixa | alta em proveniência/autoridade | sim; BM25 dispensa modelo | ranking determinístico e leitura integral explícita |
| Pesquisa | médio | 16–32k | obrigatório: busca/fontes | desejável: evidência e referência | eventual | média | alta em atribuição | sim, com fontes verificáveis | modelo homologado ou pesquisa manual delimitada |
| Documentação | médio | 16–32k | leitura/escrita | desejável: estrutura da spec | não | média | alta em consistência | sim, com revisão e docs-check disponível | DOCS ou DEV homologado |
| Engenharia de requisitos | alto | 16–32k | leitura e perguntas ao usuário | obrigatório para critérios rastreáveis | eventual | média/alta | alta; critérios verificáveis/Volere proporcional | sim para rascunho validado | REASON; decisão do proprietário em ambiguidade |
| Planejamento | médio/alto | 16–32k | leitura/investigação | desejável: etapas e aceite | não | média | alta em dependências | sim, em demanda delimitada | DEV/REASON |
| Arquitetura | alto | 32–64k; até 128k justificado | leitura/grafo quando existente | desejável: contratos/ADR | eventual | alta | alta/crítica | apenas se homologado para a tarefa | REASON + revisão independente conforme risco |
| Implementação | médio; alto conforme risco | 16–64k | obrigatório: editar/shell | necessário no protocolo de ferramentas | eventual | média | alta: testes e gate | sim se cumprir testes e contrato | DEV; REASON para problema comprovado |
| Frontend | médio/alto | 16–64k | obrigatório: editar/browser | protocolo de ferramentas | necessária para validar referência/render | média | alta; identidade visual preservada | sim se tool calling e visão homologados | DEV visual ou modelo visual separado |
| Análise visual | médio/alto | 8–32k + imagens | leitura de imagens/browser | desejável: achados referenciados | obrigatória | média | alta em fidelidade | sim com teste de imagens reais | modelo visual homologado; não presumir visão por nome |
| Revisão | alto | 16–64k de diff/contexto | leitura/testes; sem escrita | achados com arquivo, impacto e evidência | eventual | alta | alta/crítica e independência | sim após homologação, nunca só pelo preço | REVIEW de executor independente; recibo existente |
| Testes | médio/alto | 16–32k | obrigatório: executar e ler resultado | resultados verificáveis | eventual no browser | média | alta; detectar falha real | sim | DEV/REASON e ferramentas determinísticas |
| Debugging | alto | 16–64k | obrigatório: reprodução/logs/testes | desejável: hipótese/evidência | eventual | alta | alta em causa reproduzível | sim em falha delimitada | REASON; parar ao esgotar hipóteses/orçamento |
| Segurança | alto | 16–64k | leitura/testes isolados | achados/riscos/proveniência | eventual | alta | crítica; política e revisão independente | apenas com benchmark relevante aprovado | REVIEW independente; falha/ausência de evidência fica pendente |

## Perfis já existentes

FREE e FAST atendem tarefas delimitadas somente depois da homologação. DEV cobre implementação cotidiana; DOCS, documentação e requisitos; REASON, análise difícil; REVIEW, avaliação independente. Uma mesma implementação pode atender vários perfis. A escolha dos IDs pertence à INFRA-001; o arquivo privado `~/.pi/agent-lean/model-profiles.json` permanece sem preenchimento automático nesta missão.

## Aceite solicitado à INFRA-001

Para cada perfil, retornar provider/ID real, data e evidência de teste: limites de entrada/saída efetivos, tool calling simples e paralelo, streaming, JSON válido/aderência a schema quando declarado, visão quando necessária, níveis de reasoning aceitos, cache e origem dos custos, latência observada, limites de uso gratuito e comportamento em 429/5xx/timeout. Distinguir capacidade declarada, testada e desconhecida; registrar o upstream real quando observável.

Fallback não pode alterar silenciosamente a qualidade, retirar ferramentas/visão necessárias ou baixar o piso do JEV. Limites locais existentes continuam valendo: até dois retries do agente, retries extras de provedor zero no perfil Pi e espera máxima configurada de 15s. O responsável pela infraestrutura deve informar retries ocultos para evitar multiplicação. Após falhar o fallback autorizado, encerrar como pendente com evidência, sem percorrer indefinidamente o catálogo.

## Resultado e compartilhamento

Contrato entregue à sessão INFRA-001 por mensagem entre tarefas, com o caminho local deste arquivo. Não autoriza alterações no workspace pela outra sessão nem alterações remotas pela WS-001. A homologação remota e o preenchimento posterior do catálogo são dependências externas; a estabilização local é validada sem consumir a assinatura do Claude.

## Fatos comprovados

- Os seis nomes de perfis e a validação de presença/contexto/reasoning já existem em [workspace.ts](../pi/extensions/workspace.ts).
- BM25, estratégia determinística e limite de entrega já existem em [context-retrieval.ts](../jev/context-retrieval.ts).
- Retry, reserva de compactação e orçamento de descrição são configurações do [perfil Pi](../pi/settings.json), conforme a [referência oficial Pi 1.7.0](https://raw.githubusercontent.com/earendil-works/pi/v1.7.0/packages/coding-agent/docs/settings.md).

## Pendências

Receber capacidades homologadas da INFRA-001 e só então testar inferência dos perfis no cliente. Não há confirmação de gratuidade ou economia financeira nesta entrega.
