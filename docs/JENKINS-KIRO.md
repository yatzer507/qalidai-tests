# Kiro + Jenkins (línea Kiro de qalidai-tests)

La guía completa está en [qe-framework/docs/JENKINS-KIRO.md](https://github.com/yatzer507/qe-framework/blob/claude/project-thread-dmas0c/docs/JENKINS-KIRO.md).
Aquí, lo que vive en este repo.

| Pieza                             | Para qué sirve                                                                                                     |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `Jenkinsfile`                     | Pipeline disparado por Jira: estado → fase, rama `qa/<clave>`, agente, pruebas, PR, subtareas de Jira              |
| `kiro.config.json`                | Repo y versión de los agentes (`agentes`), agente por defecto, herramientas confiables y rama base                 |
| `npm run kiro:instalar`           | Baja `qalidai-agents` y genera `.kiro/agents`, `.kiro/prompts` y `.kiro/skills` (`--objetivo kiro\|claude\|ambos`) |
| `npm run kiro:ejecutar`           | Lanza `kiro-cli chat --v3 --no-interactive` con el agente y el prompt por stdin; guarda `reports/kiro/`            |
| `npm run kiro:fase -- "<estado>"` | `Por hacer` → `diseno`, `Control de calidad` → `automatizacion` (código 3 si no aplica)                            |
| `npm run kiro:doctor`             | Qué falta: Kiro CLI, `KIRO_API_KEY` o sesión, agentes instalados, variables de Jira                                |
| `tools/kiro/simulador.mjs`        | Imita `kiro-cli chat --no-interactive` para probar el pipeline sin cuenta (`KIRO_BIN=tools/kiro/simulador.mjs`)    |

Los agentes y skills **no se editan aquí**: viven en [qalidai-agents](https://github.com/yatzer507/qalidai-agents); lo generado en
`.kiro/agents`, `.kiro/prompts` y `.kiro/skills` no se versiona. Las reglas siguen siendo las de [AGENTS.md](../AGENTS.md).
