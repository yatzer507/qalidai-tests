# qalidai-tests: reglas para agentes

Repositorio de pruebas generadas desde historias de Jira (proyecto SCRUM, tablero qalidai).
Flujo: **Jira → requirements/_.json → features/_.feature (Gherkin) → pasos/page objects → ejecución → cobertura → Jira**.
En Jira cada escenario es una subtarea `[Caso]` de la historia (se reconoce por clave + nombre del escenario: no renombres escenarios a la ligera) y cada ejecución en QA una subtarea `[Ejecución]` con la evidencia; los fallos abren bugs (`npm run jira:sync`).
Fase de diseño (HU en "Por hacer"): el `.feature` lleva `@pendiente` en la Característica hasta que la fase de QA implementa sus pasos y lo quita.
El comando `/jira-a-pruebas <CLAVES> [tipos]` orquesta todo el flujo (ver `.claude/commands/jira-a-pruebas.md`).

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
- Antes de terminar: `npm run check` (lint, gherkin-lint, k6-lint, typecheck, prettier y cobertura) debe pasar.

## Agentes disponibles

- `qa-orchestrator`: agente autónomo; lleva una historia de punta a punta (decide tipos, delega, ejecuta, repara, informa en `reports/agent/`).
- `qa-test-designer`: historia → `.feature` con tags, riesgo y decisión manual/automatizado.
- `playwright-test-planner` / `playwright-test-generator` / `playwright-test-healer`: exploran la app con el navegador, verifican selectores y reparan pruebas.
- `qa-step-implementer`: convierte lo verificado por el generator en pasos y page objects reutilizables.
- Skills de k6 (`k6 x agent init claude-code`) y servidor MCP `k6` para validar y correr scripts de carga.
