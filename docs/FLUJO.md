# Flujo completo: de una historia de Jira a la evidencia de pruebas

Este documento explica cómo funciona la plataforma de calidad de punta a punta, cómo se activa cada parte y qué
evidencias quedan después de cada ejecución.

## Las piezas

| Pieza                                | Qué es                                                                                                                                                 |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Jira (proyecto SCRUM, "qalidai")** | Fuente de los requisitos: historias de usuario y técnicas con criterios de aceptación (AC1, AC2…), riesgo (impacto y probabilidad) y etiquetas `qa-*`. |
| **qalidai-tests** (este repo)        | Pruebas generadas desde Jira: Gherkin en español, pasos y page objects de Playwright, scripts k6, datos por ambiente, cobertura y riesgo.              |
| **qe-framework**                     | El framework base (suites propias, k6, Allure) y el **dashboard web** en Cloudflare, con la pestaña "Historias de Jira".                               |
| **GitHub Actions**                   | Ejecuta todo: genera pruebas con Claude, corre las suites, calcula la cobertura, publica en Jira y en el dashboard.                                    |

## Paso a paso

### 1. Escribir la historia en Jira

Cada historia (tipo Historia o Tarea técnica) sigue esta plantilla en la descripción:

```text
## Historia
Como <rol> quiero <acción> para <beneficio>.

## Criterios de aceptación
AC1: ...
AC2: ...

## Riesgo
Impacto: 1-5
Probabilidad: 1-5

## Notas
(opcional)
```

Las etiquetas indican qué tipos de prueba hacen falta: `qa-ui`, `qa-api`, `qa-a11y`, `qa-visual`, `qa-perf`, `qa-mobile`.
Una historia técnica lleva además `historia-tecnica`. Si falta el bloque de riesgo, se toma de la prioridad de Jira.

### 2. Generar las pruebas (automático con Claude o manual en local)

**Opción A: desde el dashboard o desde GitHub Actions (recomendado).**
Pestaña "Historias de Jira" del dashboard → "Generar pruebas" → claves (ej. `SCRUM-11 SCRUM-12`) y tipos. También se puede lanzar
en GitHub: _Actions → Generar pruebas desde Jira → Run workflow_.

El workflow `generate-from-jira.yml` arranca Claude Code con los agentes del repo y hace esto:

1. `npm run jira:pull` baja las historias a `requirements/<CLAVE>.json` (y una copia legible `.md`).
2. El agente **qa-test-designer** escribe `features/<CLAVE>-<tema>.feature` en español, con un escenario por caso, tags y la
   decisión de manual o automatizado.
3. Los agentes **playwright-test-planner / generator** abren la app en un navegador real y verifican los selectores.
4. El agente **qa-step-implementer** escribe los pasos y page objects que falten, reutilizando los existentes.
5. Para `qa-perf`, se escribe un script k6 en `perf/` con umbrales.
6. `npm run check` valida todo (lint, gherkin-lint, tipos, cobertura). Si una prueba falla, el agente **playwright-test-healer**
   la repara.
7. Se abre un **Pull Request** con la rama `qa/jira-<claves>` para que lo revises.

**Opción B: en local con Claude Code.** En el repo, ejecuta `/jira-a-pruebas SCRUM-11 ui,api` y se recorren los mismos pasos.

**Opción C: automático desde Jira.** Al pasar una historia a "Control de calidad", una regla de Jira Automation lanza el agente
autónomo (ver [AGENTE-QA.md](AGENTE-QA.md)).

### 3. Revisar el PR

El CI corre en el PR (ver paso 4) y deja el resumen de cobertura en la pestaña _Summary_. Si hay escenarios visuales nuevos, el CI
genera sus líneas base y las sube al PR en un commit. Al fusionar a `main` se activa la publicación.

### 4. Ejecutar las pruebas (CI)

El workflow `ci.yml` se activa de cuatro formas:

| Disparador         | Cuándo                                   | Publica en Jira | Publica en el dashboard |
| ------------------ | ---------------------------------------- | --------------- | ----------------------- |
| Pull request       | Cada push a un PR                        | No              | No                      |
| Push a `main`      | Al fusionar                              | Sí              | Sí                      |
| Programado         | Lunes a viernes, 5:00 hora de Panamá     | Sí              | Sí                      |
| Manual / dashboard | Botón "Ejecutar" del dashboard o Actions | Opcional        | Sí                      |

En la ejecución manual eliges el ambiente (`qa`, `dev`, `staging`), los proyectos, un filtro por tags (ej. `@SCRUM-8`, `@smoke`,
`@risk-high`), URLs alternativas y el perfil de k6 (`ci` o `completo`).

Los jobs son:

1. **Calidad y cobertura**: lint, gherkin-lint, typecheck, secretlint y la trazabilidad Jira → Gherkin. Falla si un criterio de
   aceptación no tiene escenario, si un tag de riesgo no coincide con el cálculo o si un criterio de riesgo alto no tiene prueba
   automatizada.
2. **Pruebas** en paralelo: `ui-chromium`, `ui-firefox`, `ui-webkit`, `mobile` (Pixel 7 e iPhone 15), `a11y` (axe, WCAG 2.1 AA),
   `visual` y `api`. Los escenarios `@manual` no se ejecutan.
3. **k6 (rendimiento)**: corre los scripts de `perf/` con los umbrales de `data/<ambiente>/perf.json`.
4. **Trazabilidad, Jira y dashboard**: junta todos los resultados, calcula el estado de cada criterio y el riesgo mitigado, genera
   Allure, comenta en Jira, publica en Xray, abre los bugs de lo que falló y publica los datos para el dashboard.

### 5. Ver los resultados

- **En Jira**: cada historia recibe un comentario marcado con `[qalidai-cobertura]` (se actualiza, no se duplica) con la tabla de
  criterios, los escenarios que los cubren, su estado (pasó, falló, manual, sin ejecutar) y el riesgo.
- **En el dashboard** (https://qe-dashboard.pintakids.workers.dev, pestaña "Historias de Jira"): KPIs de cobertura y riesgo
  mitigado, mapa de calor de riesgo, hallazgos, la tabla de historias con botones para volver a ejecutar cada una, el formulario
  para generar pruebas y el historial de ejecuciones.
- **En Xray** (dentro de Jira): cada escenario del `.feature` es un issue **Test** enlazado a su historia ("tests"); los automatizados
  son de tipo Cucumber y los manuales de tipo Manual con sus pasos. Cada corrida crea una **Sub Test Execution** hija de la historia
  con el estado de cada Test, el ambiente, el error y las evidencias de los que fallaron. La historia muestra su estado de
  cobertura de Xray (OK / NOK / NOT RUN).
- **Bugs automáticos**: cada escenario automatizado que falla abre un Bug (o lo reutiliza si ya hay uno abierto para ese escenario)
  enlazado a la historia y al Test, con los pasos, el error, la captura y el trace adjuntos.
- **En GitHub Actions**: resumen de la ejecución y los artefactos descargables.

## Evidencias que se suben

| Evidencia                                 | Dónde queda                      | Contenido                                                                                                                              | Retención             |
| ----------------------------------------- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| `coverage`                                | Artefacto del job de calidad     | `coverage.json`, `coverage.md`, `manual-cases.md` (casos manuales a ejecutar), `traceability.csv`                                      | 90 días (por defecto) |
| `results-<proyecto>`                      | Artefacto de cada job de pruebas | Resultados JSON, `allure-results`, reporte HTML de Playwright y `test-results/` con **capturas, video y trace** de cada prueba fallida | 14 días               |
| `results-perf`                            | Artefacto del job k6             | Resumen de k6 por script (p95, tasa de errores, umbrales)                                                                              | 90 días (por defecto) |
| `qa-report`                               | Artefacto del job final          | Cobertura con resultados por criterio y el **reporte Allure** completo                                                                 | 30 días               |
| Sub Test Execution (Xray)                 | Hija de cada historia en Jira    | Estado por Test, ambiente, error, **capturas y trace** de los fallos, bug vinculado                                                    | Permanente            |
| Bug automático                            | Jira, enlazado a la historia     | Pasos Gherkin, error, ambiente, enlace a la ejecución, captura y trace adjuntos                                                        | Permanente            |
| `xray`                                    | Artefacto del job final          | Lo que se envió a Xray por historia (`reports/xray/<CLAVE>.json`, sin el binario de las evidencias)                                    | 30 días               |
| Comentario `[qalidai-cobertura]`          | Cada historia de Jira            | Matriz criterio → escenario → estado, riesgo y riesgo mitigado                                                                         | Permanente            |
| Carpeta `qa/` de la rama `dashboard-data` | Este repo                        | `coverage.json`, `results.json`, `history.json` (últimas 200 ejecuciones) y `runs/<id>/` por ejecución                                 | Permanente            |
| Líneas base visuales                      | `snapshots/` en el repo          | Imágenes de referencia por proyecto                                                                                                    | Versionadas           |

Las capturas, videos y traces solo se guardan cuando una prueba falla (`retain-on-failure`), para no llenar los artefactos.
El trace se abre con `npx playwright show-trace trace.zip` o en https://trace.playwright.dev.

## Cómo se decide qué probar y con qué prioridad

- **Tags obligatorios** por escenario: `@ACn`, `@happy`/`@unhappy`, `@smoke`/`@regression`, `@critical-path`/`@non-critical`,
  `@automated`/`@manual`, tipo (`@ui @api @a11y @visual @perf @mobile`) y `@risk-high|medium|low`.
- **Riesgo** = impacto × probabilidad. `@critical-path` sube el impacto 1 y `@non-critical` lo baja 1. Alto ≥ 15, medio ≥ 8.
- **Manual** solo si es exploratorio o de usabilidad (`@exploratory`, `@usability`). Esos casos salen en `manual-cases.md`.
- **Riesgo mitigado** = suma del riesgo de los criterios cuyas pruebas pasaron, dividida por el riesgo total.

## Ejecutar en cualquier ambiente

- Ambientes en `config/environments/<ambiente>.json` y datos en `data/<ambiente>/*.json`. Se elige con `TEST_ENV=staging`.
- `BASE_URL` y `API_BASE_URL` sobrescriben las URLs sin tocar archivos.
- Los secretos van como `${VARIABLE:-defecto}` dentro de los JSON de datos y se leen de variables de entorno o de `.env`.

```bash
npm ci && npx playwright install --with-deps
TEST_ENV=qa npm test                       # todo
npm run test:smoke                         # solo smoke
npm run test:story -- @SCRUM-8             # una historia
npm run perf -- perf/SCRUM-10-productos.k6.js  # k6
npm run coverage && npm run results        # trazabilidad y riesgo
```

## Configuración necesaria (una sola vez)

| Dónde                    | Nombre                                                                                                                           |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| Secrets de qalidai-tests | `API_TOKEN_JIRA`, `JIRA_EMAIL`, `ANTHROPIC_API_KEY`, `JIRA_BASE_URL`, `XRAY_CLIENT_ID`, `XRAY_CLIENT_SECRET`                     |
| Jira                     | Xray instalado y sus tipos (Test, Sub Test Execution…) activos en el proyecto; tipo **Bug** en el proyecto (si no, se usa Tarea) |
| Repo qalidai-tests       | _Settings → Actions → General → Allow GitHub Actions to create and approve pull requests_ (para el PR que abre la generación)    |
| Worker del dashboard     | El token `DASHBOARD_GITHUB_TOKEN` debe incluir qalidai-tests con permiso de Actions (lectura y escritura) y Contents (lectura)   |

## Notas sobre Xray

- Xray reconoce cada Test por su **resumen** (`<CLAVE> · <nombre del escenario>`). Si renombras un escenario, se crea un Test nuevo;
  cambia también el resumen del Test viejo en Jira o ciérralo.
- Los `.feature` siguen siendo la fuente de verdad: Xray guarda una copia del escenario para verlo y ejecutarlo desde Jira.
- `npm run xray:publish -- --dry-run` escribe `reports/xray/` sin llamar a Jira ni a Xray, para revisar qué se enviaría.
- Región: `XRAY_BASE_URL` (por defecto la de `config/qa-rules.json`).
