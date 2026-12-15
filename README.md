# qalidai-tests

Pruebas generadas desde las historias de Jira del tablero **qalidai** (proyecto `SCRUM`), escritas en Gherkin,
ejecutadas con Playwright (UI, API, accesibilidad, visual, mobile), WebdriverIO + Appium (app nativa, `@native`) y k6 (rendimiento), en cualquier ambiente y con los datos fuera del código.
El dashboard de [qe-framework](https://github.com/yatzer507/qe-framework) muestra la cobertura, el riesgo y los resultados de este repo.

```text
Jira (historia + criterios + riesgo)
   │  npm run jira:pull
   ▼
requirements/SCRUM-n.json ──► qa-test-designer ──► features/SCRUM-n-*.feature  (tags: AC, happy/unhappy, smoke/regression,
   │                                                     │                         critical-path, automated/manual, tipo, riesgo)
   │                                                     ▼
   │                          playwright-test-planner / generator (navegador real) ──► qa-step-implementer ──► src/steps + src/pages
   │                                                     │
   │                                     npx bddgen + playwright test / k6 run  ◄── playwright-test-healer si falla
   ▼                                                     ▼
npm run coverage (trazabilidad y riesgo)     npm run results ──► Jira (comentario, subtareas de casos y ejecución, bugs) + dashboard
```

## Empezar

```bash
npm ci
npx playwright install --with-deps
npm test                        # todo (genera las pruebas desde los .feature y las ejecuta)
npm run test:smoke              # solo @smoke
npm run test:story -- @SCRUM-8  # una historia
npx playwright test --grep "@risk-high"   # por riesgo
TEST_ENV=staging npm test       # otro ambiente
BASE_URL=https://pr-123.mi-app.dev npm run test:ui   # cualquier URL
k6 run perf/SCRUM-10-productos.k6.js      # rendimiento (k6 2.x)
npm run check                   # lint, gherkin-lint, reglas k6, typecheck, prettier y cobertura
```

## Generar pruebas desde Jira

**Con Claude Code (local):** abre el repo y ejecuta `/jira-a-pruebas SCRUM-11 ui,api`.
Usa los agentes de `.claude/agents` (diseñador de casos, planner, generator, healer e implementador de pasos), las skills de k6 y los servidores MCP de `.mcp.json`.

**En GitHub Actions:** workflow _Generar pruebas desde Jira_ (o el botón del dashboard) con las claves y los tipos. Abre un PR con los `.feature`,
pasos, datos y el resumen de cobertura.

### Cómo escribir la historia en Jira

```markdown
## Historia

Como ... quiero ... para ...

## Criterios de aceptación

- AC1: ...
- AC2: ...

## Riesgo

- Impacto: 1-5
- Probabilidad: 1-5

## Notas

...
```

Etiquetas: `qa-ui`, `qa-api`, `qa-a11y`, `qa-visual`, `qa-perf`, `qa-mobile`, `qa-native` indican los tipos de prueba; `historia-tecnica` marca historias técnicas.
Sin sección de riesgo se usa la prioridad de Jira (`config/qa-rules.json`).

## Tags y decisiones

| Categoría    | Tags                                           | Regla                                                                                |
| ------------ | ---------------------------------------------- | ------------------------------------------------------------------------------------ |
| Trazabilidad | `@SCRUM-n`, `@ACn`                             | todo escenario apunta a su historia y a uno o más criterios                          |
| Camino       | `@happy` / `@unhappy`                          | exactamente uno                                                                      |
| Suite        | `@smoke`, `@regression`                        | todo automatizado está en regression; los happy del camino crítico, también en smoke |
| Criticidad   | `@critical-path` / `@non-critical`             | ajusta el impacto (+1 / -1)                                                          |
| Ejecución    | `@automated` / `@manual`                       | manual solo con `@exploratory` o `@usability`                                        |
| Tipo         | `@ui @api @a11y @visual @perf @mobile @native` | define qué proyecto lo ejecuta                                                       |
| Riesgo       | `@risk-high/medium/low`                        | impacto x probabilidad (alto ≥ 15, medio ≥ 8); debe coincidir con el cálculo         |

`npm run coverage` falla si un criterio no tiene escenario, si falta un tipo pedido en Jira, si un tag no cuadra con el riesgo
o si un criterio de riesgo alto no tiene ningún caso automatizado. Genera `reports/coverage/` con la matriz de trazabilidad,
el guion de casos manuales y los porcentajes de cobertura y de riesgo cubierto.

## Ambientes y datos

- `config/environments/<ambiente>.json`: URLs y tiempos. `TEST_ENV` elige el archivo; `BASE_URL` / `API_BASE_URL` lo sobrescriben.
- `data/<ambiente>/*.json`: datos de prueba por alias (usuarios, productos, mensajes, clientes, API, perfiles de carga).
  Los secretos se referencian con `${VARIABLE}` o `${VARIABLE:-defecto}`. `DATA_DIR` permite traer los datos desde otra carpeta o repo.

## Secrets y variables de GitHub

| Nombre                                       | Tipo               | Para qué                                    |
| -------------------------------------------- | ------------------ | ------------------------------------------- |
| `JIRA_BASE_URL`                              | variable o secret  | URL del sitio de Jira                       |
| `JIRA_EMAIL`, `API_TOKEN_JIRA`               | secrets            | leer historias y comentar la cobertura      |
| `ANTHROPIC_API_KEY`                          | secret             | generación de pruebas con Claude en Actions |
| `SAUCE_PASSWORD`, `API_USER`, `API_PASSWORD` | secrets opcionales | sobrescriben las credenciales de los datos  |

Reglas de código y buenas prácticas por tipo de prueba: [docs/REGLAS.md](docs/REGLAS.md).
Flujo completo paso a paso y evidencias: [docs/FLUJO.md](docs/FLUJO.md).
Agente autónomo de QA por estados de Jira (diseño en "Por hacer", automatización en "Control de calidad"): [docs/AGENTE-QA.md](docs/AGENTE-QA.md).
Onboarding de un QA o equipo nuevo (credenciales + tablero en minutos): [docs/ONBOARDING.md](docs/ONBOARDING.md).
Cómo escala a nivel empresa, chapter de QA y agentes de IA: [docs/EMPRESA.md](docs/EMPRESA.md).
Migración a AWS (Bedrock, AgentCore, S3), Bitbucket, CircleCI, GitLab y endurecimiento de seguridad (documentado, no implementado):
[docs/MIGRACION.md de qe-framework](https://github.com/yatzer507/qe-framework/blob/main/docs/MIGRACION.md).
Sitios públicos para practicar cada tipo de prueba: [docs/SITIOS-PRUEBA.md](docs/SITIOS-PRUEBA.md).
Conectores de BD, colas, correo, pagos, AWS, trazas y fallos (mocks en memoria o sistemas reales): [docs/CONECTORES.md](docs/CONECTORES.md).
Diagrama interactivo del flujo (Archify): [docs/diagramas/flujo-qa.html](docs/diagramas/flujo-qa.html) (fuente editable en `flujo-qa.archify.json`).
