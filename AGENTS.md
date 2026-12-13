# qalidai-tests: reglas para agentes de IA

Este archivo es la fuente única de reglas para cualquier agente: Claude Code (lo importa `CLAUDE.md`), Kiro (lee `AGENTS.md` y
`.kiro/steering/`), GitHub Copilot, Codex, Cursor y otros que siguen la convención [AGENTS.md](https://agents.md).
Las reglas no dependen del agente: lo que valida la calidad son `npm run check`, la cobertura y el CI.

Repositorio de pruebas generadas desde historias de Jira. El proyecto y el flujo del tablero están en `config/qa-rules.json` (aquí, SCRUM).
Flujo: **Jira → requirements/_.json → features/_.feature (Gherkin) → pasos/page objects → ejecución → cobertura → Jira**.
En Jira cada escenario es una subtarea `[Caso]` de la historia (se reconoce por clave + nombre del escenario: no renombres escenarios a la ligera) y cada ejecución en QA una subtarea `[Ejecución]` con la evidencia; los fallos abren bugs (`npm run jira:sync`).
Fase de diseño (HU en "Por hacer"): el `.feature` lleva `@pendiente` en la Característica hasta que la fase de QA implementa sus pasos y lo quita.
El flujo completo está en `.claude/commands/jira-a-pruebas.md` (en Claude: `/jira-a-pruebas <CLAVES> [tipos]`; en Kiro: `#jira-a-pruebas`).
Primera vez en un tablero nuevo: `npm run qa:init` (credenciales + tablero) y `npm run qa:doctor` (diagnóstico).

## Fuente de verdad

- Los criterios de aceptación de `requirements/<CLAVE>.json` definen qué hay que cubrir. No inventes criterios.
- Los `.feature` son la fuente de verdad de los casos. Las pruebas de Playwright se generan con `npx bddgen` (no edites `.features-gen/`).
- `config/qa-rules.json` define tags, modelo de riesgo y reglas de manual/automatizado. `npm run coverage` lo valida.

## Gherkin

- En español (`# language: es`), un archivo por historia: `features/<CLAVE>-<tema>.feature` con el tag `@<CLAVE>` en la Característica.
- Cada escenario lleva: `@ACn` (uno o más), `@happy|@unhappy`, `@smoke` y/o `@regression`, `@critical-path|@non-critical`,
  `@automated|@manual`, tipo (`@ui @api @a11y @visual @perf @mobile`) y `@risk-high|@risk-medium|@risk-low`.
- Riesgo = impacto x probabilidad de la historia; `@critical-path` sube el impacto 1, `@non-critical` lo baja 1. Alto >= 15, medio >= 8.
  El tag `@risk-*` debe coincidir con el cálculo (coverage lo verifica).
- Manual solo si es exploratorio o de usabilidad (`@exploratory`/`@usability`). Todo criterio de riesgo alto necesita al menos un escenario automatizado.
- Todo automatizado va en `@regression`. Los happy path del camino crítico van además en `@smoke`.
- Un solo `Cuando` por escenario; la preparación va en `Dado que ...`. Pasos en lenguaje de negocio: sin selectores, clics, xpaths ni URLs.
- Técnica de diseño ISTQB obligatoria en cada escenario (al menos una): `@equivalence` (partición de equivalencia), `@boundary` (valores límite),
  `@decision-table`, `@state-transition`, `@use-case`, `@error-guessing`, `@checklist`, `@exploratory`. Cada historia funcional
  debe tener positivos (`@happy`), negativos (`@unhappy`) y de borde (`@boundary`); coverage avisa si faltan.
- Funcionalidad repetida en varias HU: un solo feature en `features/compartidos/` con los tags de todas las historias en la Característica
  y criterios calificados en los Ejemplos o escenarios (`@SCRUM-7.AC1`, `@SCRUM-11.AC2`). El riesgo declarado es el mayor entre esas historias.
- Reutiliza pasos existentes (`npx bddgen` lista los que faltan). Usa `Antecedentes` para la preparación común y `Esquema del escenario` para variantes.
- Cubre los caminos de error (`@unhappy`) de cada criterio que los tenga: campos vacíos, credenciales inválidas, 4xx, límites.

## Datos y ambientes

- Nada de datos de prueba en el código: los escenarios usan alias (`"estandar"`, `"mochila"`, `"login.usuarioBloqueado"`) que se resuelven en
  `data/<ambiente>/*.json`. Secretos con `${VARIABLE}` o `${VARIABLE:-defecto}` dentro de esos JSON.
- URLs solo en `config/environments/<ambiente>.json` o en `BASE_URL` / `API_BASE_URL`. ESLint falla con URLs escritas en código.
- Agrega cada dato nuevo a los tres ambientes (dev, qa, staging).

## Código

- Selectores solo en `src/pages/` (preferir `getByRole`, `getByLabel`, `getByTestId` con `data-test`). Los pasos no usan `page.locator` crudo.
- Aserciones web-first (`await expect(locator).toHaveText(...)`). Prohibido `waitForTimeout`, `force: true`, `networkidle`, `page.pause()`.
- Respuestas de API validadas con zod (`src/api/schemas`).
- k6 (`perf/<CLAVE>-<tema>.k6.js`): cabecera `@story`/`@ac`, `thresholds`, `handleSummary`, datos y URL desde config/data. Usa las skills de k6.
- Evidencia: captura siempre; video y trace al fallar (`EVIDENCE_LEVEL=completa` los deja siempre). El fixture `evidence` adjunta consola,
  red, intercambios de API (con secretos enmascarados), snapshot de la BD simulada (`db`) y la copia en el S3 simulado (`EVIDENCE_S3=mock`).
  `npm run jira:sync` sube a cada `[Caso]` la evidencia de su última ejecución y abre bugs con plantilla ISTQB.
- Todo helper de `tools/` y `src/support` o `src/data` lleva pruebas unitarias en `unit/*.test.ts` (`npm run test:unit`).
- Calidad del código: ESLint estricto + SonarJS (complejidad cognitiva ≤ 20, anidamiento ≤ 4, parámetros ≤ 5, regex sin backtracking).
- Antes de terminar: `npm run check` (ESLint, gherkin-lint, k6-lint, markdownlint, typecheck, prettier, unitarias y cobertura) debe pasar.

## Agentes (playbooks)

Los playbooks son Markdown en `.claude/agents/` y sirven para cualquier agente. En Claude Code son subagentes; en Kiro se cargan
con `#qa-orquestador`, `#qa-disenador`, `#qa-implementador` (steering manual en `.kiro/steering/`).

- `qa-orchestrator`: lleva una historia de punta a punta (decide tipos, delega, ejecuta, repara, informa en `reports/agent/`).
- `qa-test-designer`: historia → `.feature` con tags, técnica ISTQB, riesgo y decisión manual/automatizado.
- `playwright-test-planner` / `playwright-test-generator` / `playwright-test-healer`: exploran la app con el navegador (MCP `playwright-test`), verifican selectores y reparan pruebas.
- `qa-step-implementer`: convierte lo verificado por el generator en pasos y page objects reutilizables.
- k6: servidor MCP `k6` (`k6 x mcp`) para validar y correr scripts de carga; skills con `k6 x agent init <agente>`.
- Servidores MCP: `.mcp.json` (Claude) y `.kiro/settings/mcp.json` (Kiro) declaran los mismos.
