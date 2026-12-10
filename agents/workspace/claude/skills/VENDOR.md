# Skills de terceiros do catálogo (cópias fixadas, sem hooks/plugins/permissões extras)

Catálogo efetivo: links em ~/.claude/skills -> este diretório.

| Skill | Origem | Versão | Observação |
|---|---|---|---|
| impeccable | github.com/pbakaus/impeccable (.claude/skills/impeccable) | commit e94539c, skill 4.13.1 | Metodologia principal de frontend. O launcher scripts/impeccable baixa um binário verificado por checksum (engine-checksums.txt) para o cache do usuário no primeiro uso. Hooks do plugin NÃO instalados. |
| tdd | github.com/mattpocock/skills skills/engineering/tdd | commit 58af1d7 | Sem setup por repositório; agents/openai.yaml removido. |
| diagnosing-bugs | github.com/mattpocock/skills skills/engineering/diagnosing-bugs | commit 58af1d7 | Inclui scripts/hitl-loop.template.sh (template, não executa sozinho). |
| playwright-cli | @playwright/cli 0.1.25 (skill embutida no pacote) | npm global (mise node) | Validação funcional e visual pelo navegador. |
| emil-design-eng, animate | links para ~/.agents/skills (instalação existente) | — | Reaproveitadas, não reinstaladas. |
