# Skills de terceiros

Fonte única instalada por `workspace-install` (links em `~/.claude/skills` e `~/.agents/skills`). Conteúdo de terceiros foi revisado antes da inclusão: nenhum script executa rede, instala pacotes ou escreve fora do projeto; os scripts do `unslop` (`snapshot.mjs`, `story.mjs`) só rodam quando a skill os chama, exigem Playwright já instalado no projeto e usam apenas `127.0.0.1`/arquivos locais.

| Skill(s) | Origem | Revisão | Licença | Observação |
|---|---|---|---|---|
| `unslop` | https://github.com/heydamir/unslop (Damir Sokolovsky) | `896748a` | CC BY 4.0 (`unslop/LICENSE`) | Atribuição mantida no `SKILL.md`; manter ao copiar ou adaptar. Alteração local: `scripts/story.mjs` recusa-se a apagar um `.story-frames` preexistente (achado da revisão independente). |
| `break-ui`, `fix-layout-shift`, `review-animations`, `animation-performance`, `prototype`, `learn-taste`, `improve-animations` | https://github.com/emilkowalski/skills (Emil Kowalski) | `8191efe` | MIT, © 2026 Emil Kowalski | Copiadas sem alteração de conteúdo, exceto `learn-taste`, `prototype` e `review-animations`: removido `disable-model-invocation` e acrescentado o gatilho "Use when" à descrição, para que os agentes de frontend, QA e revisão possam usá-las sem comando do usuário. Referências opcionais a skills não instaladas (`animate-expo`, `pick-ui-library`) são ignoradas. |
| `animate`, `emil-design-eng`, `mobile-native` | mesma origem (Emil Kowalski) | revisões anteriores | MIT | Descrições ajustadas para o roteamento local (qual skill usar quando). `animate` agrega `REVIEW-STANDARDS.md`. |
| `impeccable` | Impeccable | 4.13.1 | Apache 2.0 | Origem anterior à consolidação. |
| `playwright-cli` | Playwright CLI | — | conforme origem | Origem anterior à consolidação. |

Não instaladas de propósito (fora do escopo atual ou sobrepostas): `animate-expo`, `write-swift`, `apple-design`, `ask-sonner`, `ask-emil`, `choreograph`, `gestures`, `interrupt-ui`, `remove-animations`, `find-animation-opportunities`, `animation-vocabulary`, `pick-ui-library`. Podem ser adicionadas quando um projeto exigir (React Native, SwiftUI etc.).

React Bits (https://github.com/DavidHDev/react-bits, MIT + Commons Clause) não é uma skill: é uma fonte opcional de componentes, consumida pelo registro shadcn dentro do projeto que a usar (ver `frontend-engineering`). A licença permite uso em aplicações e produtos, não a revenda dos componentes; o React Bits Pro é pago e exige autorização do proprietário.

As skills `requirements-engineering`, `software-architecture`, `backend-engineering`, `database-engineering`, `security-engineering`, `frontend-engineering` e `qa-engineering` são originais deste workspace. Não foram encontrados recursos Full Cycle/DevFullCycle nesta máquina nem no Second Brain; nada foi importado dessa origem.
