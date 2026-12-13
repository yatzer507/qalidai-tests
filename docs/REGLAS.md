# Reglas y buenas prácticas

Todas se aplican automáticamente (hooks locales y CI). Fuentes: documentación oficial de Playwright
([best practices](https://playwright.dev/docs/best-practices), [test agents](https://playwright.dev/docs/test-agents)),
k6 ([thresholds](https://grafana.com/docs/k6/latest/using-k6/thresholds/), [assertions](https://grafana.com/docs/k6/latest/using-k6/assertions/),
[k6 2.0](https://grafana.com/blog/k6-2-0-release/)), eslint-plugin-playwright y typescript-eslint.

## Hooks (husky)

- **pre-commit** (lint-staged): ESLint con autofix y cero avisos, Prettier, gherkin-lint y cobertura si cambian `.feature` o historias,
  reglas de k6 si cambia `perf/`, y secretlint sobre todo lo que se commitea.
- **commit-msg**: commits convencionales (`feat|fix|test|docs|chore|ci(alcance): ...`).
- **pre-push**: typecheck, generación de pruebas (bddgen falla si falta un paso) y cobertura.

## Todo el código TypeScript

- `typescript-eslint` strict + stylistic con tipos: sin promesas sin `await` (`no-floating-promises`), sin `any` implícito, imports de tipos consistentes.
- `tsconfig` estricto con `noUncheckedIndexedAccess` y `noImplicitOverride`.
- Sin URLs escritas en código (regla `no-restricted-syntax`): van en `config/environments` o variables de entorno.

## UI (Playwright + playwright-bdd)

- Selectores solo en page objects; en los pasos `playwright/no-raw-locators` es error. Preferir `getByRole`, `getByLabel`, `getByTestId`.
- Aserciones web-first (`prefer-web-first-assertions`), `toHaveCount`/`toHaveLength` en lugar de comparar números a mano.
- Prohibidos: `waitForTimeout`, `waitForSelector`, `networkidle`, `force: true`, `page.pause()`, `$eval`, element handles, `test.only`.
- Cada escenario es independiente (sesión nueva por escenario); la preparación va en `Antecedentes` o pasos `Dado que`.
- Captura en todos los casos; trazas y video al fallar (`EVIDENCE_LEVEL=completa` para siempre); reintentos solo en CI; `forbidOnly` en CI.
- Evidencia por caso: consola, red, API (enmascarada), snapshot de BD simulada y copia a S3 simulado; se sube a la subtarea `[Caso]` en Jira.
- playwright-bdd adjunta al reporte un prompt para que un agente proponga el arreglo cuando una prueba falla (`aiFix`).

## Accesibilidad

- axe-core con WCAG 2.1 A/AA; fallan las violaciones `critical` y `serious`. El resultado completo se adjunta al reporte.

## Visual

- `toHaveScreenshot` con animaciones desactivadas y caret oculto, tolerancia 1 %. Líneas base solo de Linux (las genera el CI en el PR).

## API

- Contratos con zod para cada respuesta; status explícito en cada escenario; datos de entrada por alias.

## Gherkin (gherkin-lint + cobertura)

- Español, un archivo por historia, nombres únicos, un solo `Cuando` por escenario, `Y` en lugar de repetir palabras clave,
  orden Dado → Cuando → Entonces, máximo 8 pasos por escenario, sin selectores, clics ni URLs en los pasos, sin `@only/@wip/@debug`.
- Tags obligatorios y coherencia de riesgo validados por `npm run coverage` (ver README).
- Técnica ISTQB por escenario (`@equivalence`, `@boundary`, `@decision-table`, `@state-transition`, `@use-case`, `@error-guessing`, `@checklist`, `@exploratory`).
- Features compartidos entre historias en `features/compartidos/` con criterios calificados (`@SCRUM-7.AC1`).

## Pruebas unitarias

- `npm run test:unit` (node:test + tsx) cubre parser de Jira, modelo de cobertura y riesgo, formato de bugs y evidencia, datos y máscaras. Corre en `npm run check` y en CI.

## Bugs (plantilla ISTQB)

- Resumen, clasificación (severidad por riesgo y camino crítico, prioridad), ambiente, trazabilidad (HU, criterio, caso), precondiciones,
  pasos para reproducir, resultado esperado y obtenido, evidencia adjunta. Un bug por caso fallido; se reutiliza si sigue abierto.

## Rendimiento (k6 2.x)

- Un script por historia: `perf/<CLAVE>-<tema>.k6.js` con cabecera `@story` y `@ac`.
- `thresholds` obligatorios (sin umbrales la prueba nunca falla) y `handleSummary` que escribe el resultado por criterio.
- `expect()` de k6 2.x para validar el contrato en `setup()` (falla rápido); `check()` + thresholds durante la carga.
- URL y perfiles de carga desde config/data; perfil `ci` liviano en PRs y `completo` bajo demanda contra tu propia API.
- Agentes: `k6 x agent init claude-code` instala las skills de k6 y `k6 x mcp` deja al agente validar y ejecutar scripts.
