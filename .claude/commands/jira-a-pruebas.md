---
description: Lee historias de Jira y genera, implementa y ejecuta sus pruebas (Gherkin + Playwright + k6)
argument-hint: <CLAVES separadas por espacio> [tipos: ui,api,a11y,visual,perf,mobile,native] [--fase diseno|automatizacion]
---

Historias: $ARGUMENTS

Si trabajas en modo autónomo (GitHub Actions o disparado desde Jira), delega cada historia en el agente `qa-orchestrator` con la fase indicada (`--fase`, por defecto las dos seguidas)
y termina con el resumen de `reports/agent/*.md`. Si no, sigue el flujo completo de `AGENTS.md`, en orden, sin saltarte validaciones:

1. **Leer Jira**: `npm run jira:pull -- <CLAVES>`. Si una historia no tiene criterios de aceptación, detente y repórtalo
   (no inventes criterios). Si se indicaron tipos, deben estar en `testTypes`; si no están, agrégalos al diseño y avísalo.
2. **Diseñar casos**: usa el agente `qa-test-designer` para cada historia. Debe terminar con `npx gherkin-lint && npm run coverage` sin errores.
3. **Explorar y verificar (UI)**: para escenarios @ui/@a11y/@visual/@mobile con pasos faltantes, usa `playwright-test-planner`
   con el `.feature` como PRD y la semilla `tests/seed.spec.ts` (guarda el plan en `specs/<CLAVE>.md`). Luego
   `playwright-test-generator` por escenario, guardando en `tests/generated/<CLAVE>/`.
4. **Implementar pasos**: usa `qa-step-implementer` (UI y API). Para @perf usa las skills de k6 (k6-load-test / k6-test-planner) y
   escribe `perf/<CLAVE>-<tema>.k6.js` cumpliendo `npm run lint:k6`; valídalo con el MCP de k6 si está disponible.
5. **Ejecutar**: `npx bddgen && npx playwright test --grep @<CLAVE>` (y `npm run perf -- perf/<CLAVE>-*.k6.js` si hay @perf).
   Si algo falla por la prueba, usa `playwright-test-healer`. Si falla por la aplicación, deja el escenario y anótalo como defecto.
6. **Calidad**: `npm run check` debe pasar.
7. **Trazabilidad**: `npm run results` (Jira se actualiza desde el workflow: subtareas `[Caso]`, `[Ejecución]` y bugs).
8. **Resumen final**: tabla por historia con criterios cubiertos, escenarios (auto/manual), riesgo cubierto, resultado y defectos encontrados.
