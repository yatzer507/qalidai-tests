# Agente autónomo de QA por estados de Jira

El agente trabaja en dos momentos de la historia (HU), cada uno disparado por una regla de Jira Automation:

```text
HU en el sprint, en "Por hacer"  ──►  Fase de DISEÑO
  agt-ctl-orchestrator: lee la HU, analiza testabilidad, decide tipos (web, mobile, API, a11y, visual, k6)
  agt-dsn-scenario-architect: .feature con tags, riesgo y manual/automatizado (≥ 90 % automatizado), marcado @pendiente
  Jira: una subtarea "[Caso] <escenario>" por caso (Por hacer), con criterios, riesgo y Gherkin
  GitHub: rama qa/<clave> + PR "diseño, falta automatizar"; comentario en la HU con el informe

HU pasa a "Control de calidad"  ──►  Fase de AUTOMATIZACIÓN (misma rama)
  agt-exe-ui-planner / generator: verifican selectores en el ambiente de QA
  agt-exe-ui-step-engineer: pasos y page objects; skills de k6: perf/<clave>-*.k6.js; quita @pendiente
  agt-exe-ui-repair: repara lo que falle por la prueba
  El workflow ejecuta las pruebas de la HU en el ambiente de QA (todos los navegadores, mobile, API, a11y, visual y k6)
  Jira: cada [Caso] pasa a Finalizado (pasó) o En curso (falló); subtarea "[Ejecución] qa · <fecha>" con la
        tabla de resultados y la evidencia adjunta; Bug por cada fallo (con captura y trace) enlazado a la HU y al caso;
        comentario de cobertura y riesgo mitigado
  GitHub: el PR queda listo para revisar → al fusionar, las pruebas entran en la regresión diaria
```

Los casos manuales (exploratorio, usabilidad) quedan como subtareas `[Caso]` para que QA los ejecute y los mueva a Finalizado.

## Configuración (una sola vez)

### 1. Token de GitHub para Jira

Crea un token _fine-grained_ en GitHub (Settings → Developer settings → Fine-grained tokens) con acceso solo a `qalidai-tests` y el
permiso **Contents: Read and write** (lo exige `repository_dispatch`). Sirve el del dashboard si ya tiene ese permiso.

### 2. Reglas de Jira Automation

Configuración del proyecto SCRUM → **Automatización** → **Crear regla**. Las dos usan la misma acción **Send web request**:

- URL: `https://api.github.com/repos/yatzer507/qalidai-tests/dispatches`
- Método: `POST`
- Encabezados: `Authorization: Bearer <token>` (márcalo como oculto), `Accept: application/vnd.github+json`,
  `X-GitHub-Api-Version: 2022-11-28`
- Cuerpo: _Custom data_ (cambia solo `phase`)

**Regla A: diseño cuando la HU entra al sprint**

- Disparador: **Sprint started** (cubre las HU que ya estaban en el sprint), y una segunda regla igual con el disparador
  **Field value changed → Sprint** (cubre las HU que se agregan con el sprint en curso).
- Para "Sprint started": agrega **Branch rule / related issues → Issues in the sprint** y dentro la condición y la acción.
- Condición: **JQL** `issuetype = Historia AND status = "Por hacer" AND sprint in openSprints()`
- Cuerpo:

  ```json
  {
    "event_type": "jira-qa",
    "client_payload": { "issue_keys": "{{issue.key}}", "phase": "diseno", "test_types": "" }
  }
  ```

**Regla B: automatización cuando la HU pasa a QA**

- Disparador: **Issue transitioned** → a **Control de calidad**
- Condición: **Issue fields condition** → Issue type = Historia (o Tarea, para historias técnicas)
- Cuerpo:

  ```json
  {
    "event_type": "jira-qa",
    "client_payload": { "issue_keys": "{{issue.key}}", "phase": "automatizacion", "test_env": "qa" }
  }
  ```

Opcional en el payload: `"model": "claude-opus-5-5"` para historias complejas y `"test_types": "ui,api"` para forzar tipos.

Para probar: agrega una HU con criterios de aceptación al sprint activo. En GitHub → Actions aparece
**Agente QA · diseno · SCRUM-n**. Muévela a "Control de calidad" y aparece **Agente QA · automatizacion · SCRUM-n**.

### 3. Tipos de issue (opcional)

Las subtareas usan el tipo **Subtask**. Para los bugs se usa el primer tipo que exista entre **Bug** y **Error**; si no, Tarea con
la etiqueta `qalidai-bug`. Los nombres de estados (Por hacer, En curso, Finalizado, Control de calidad) están en
`config/qa-rules.json` (`subtasks.status` y `workflow`).

## Qué queda en Jira

| Subtarea / issue         | Cuándo                                                     | Contenido                                                                                          |
| ------------------------ | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `[Caso] <escenario>`     | Diseño (se actualiza siempre)                              | Criterios, tags (happy/unhappy, smoke/regression, crítico, tipo, riesgo), manual/auto, Gherkin     |
| `[Ejecución] qa · fecha` | Cada fase de automatización y cada ejecución manual del CI | Tabla caso → resultado → bug, riesgo mitigado, enlace a la corrida, evidencia adjunta              |
| Bug                      | Cuando falla un caso automatizado                          | Pasos, error, ambiente, captura y trace; enlazado a la HU y al caso; se reutiliza si sigue abierto |
| Comentario de cobertura  | Automatización y regresión                                 | Matriz de criterios, riesgo y último resultado (`[qalidai-cobertura]`)                             |

La regresión diaria (CI en `main`) actualiza el estado de los `[Caso]` y abre o comenta bugs, sin crear una `[Ejecución]` nueva
cada día. Una ejecución manual del CI desde Actions o el dashboard sí crea la `[Ejecución]`.

## Regresión nocturna que se repara sola

La regresión programada del CI (`ci.yml`, días hábiles 5:00 hora de Panamá) corre todo y luego:

1. `npm run triage` clasifica cada fallo en producto, prueba, ambiente, inestable o desconocido (`reports/triage/`).
2. `jira:sync` prepara bugs solo de producto y desconocido, **como borrador** con su capa (app, web, backend, datos,
   diseño, rendimiento) en `qa/bugs-borrador.json`; los fallos con la misma firma comparten bug. Una persona los crea en
   Jira con el workflow **Aprobar bugs** (o `npm run bugs:aprobar`). Comentar un bug ya abierto no necesita aprobación.
3. Si hay pruebas rotas, el job **Autorreparación** corre `agt-dgn-failure-triage`: confirma cada clase con trace, consola y red,
   repara con `agt-exe-ui-repair` y abre un PR `qa/autoreparacion-<ejecución>`. Si reclasifica algo como producto,
   abre ese bug (`--solo-reclasificados`).
4. `agt-gov-pr-reviewer` comenta el PR antes de que lo revise una persona.

Desde Actions también se puede pedir con "Run workflow" y la casilla `self_heal`.

## Convención de nombres y capas

Agentes y skills se llaman `<tipo>-<capa>-<función>` (`agt-exe-svc-api`, `skl-req-intake`) y se agrupan en siete capas:
`ctl` (control), `req` (requisitos), `dsn` (diseño), `exe` (ejecución: `ui`, `dev`, `svc`), `dgn` (diagnóstico),
`kbs` (conocimiento) y `gov` (gobierno). La gramática, el catálogo completo y cómo se valida están en
`docs/CONVENCION-NOMBRES.md`.

## Flujo de 17 pasos, línea base y diseño

El flujo completo del agente vive en `config/flujo-qa.json` y se ve en el dashboard (vista **Flujo QA**) o con
`npm run flujo:generar` (`reports/flujo/flujo.html`). Lo nuevo respecto del flujo base:

| Paso             | Cómo se usa                                                                                                                 |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Retomar sesión   | `npm run qa:retomar` al empezar (hook de Claude Code) y `npm run qa:estado` al terminar: `estado/STATE.json` y `HANDOFF.md` |
| Revisión del PRD | `npm run prd:revisar -- <CLAVE>`: preguntas y borrador de comentario; `--publicar` solo con aprobación                      |
| Bugs en borrador | `reports/bugs/borradores.md`; `npm run bugs:aprobar -- <id>`, `--todos` o `--descartar <id>`                                |
| Retest           | `npm run retest -- --ejecutar`: vuelve a probar los bugs que el desarrollo dejó en "Control de calidad"                     |
| Línea base       | `npm run baseline:crawl -- --rol <rol>`, `npm run baseline:codigo` y `npm run conocimiento:actualizar`                      |
| Diseño           | `npm run design:ingest` y `npm run design:check` (Figma o mock, ver `docs/CONECTORES.md`)                                   |

Para volver a crear los bugs sin borrador, pon `"draftFirst": false` en el bloque `bugs` de `config/qa-rules.json`.

## Inestables y cuarentena

En cada ejecución, `npm run estabilidad` compara el resultado de cada escenario con las últimas 10 ejecuciones del
historial del dashboard (`qa/history.json`). Un escenario que alterna pasa y falla 2 veces, o que pasa al reintentar
2 veces, es inestable (umbrales en `config/qa-rules.json`, bloque `stability`).

1. El escenario recibe `@flaky`: deja de bloquear los PR (`grepInvert` en `playwright.config.ts`) y sigue en la regresión
   nocturna (`QA_CUARENTENA=incluir`), así no se pierde de vista.
2. `agt-dgn-failure-triage` busca la causa y lo repara; al repararlo se quita `@flaky`.
3. El dashboard lo lista en "Inestables" y el semáforo de salida lo cuenta como amarillo.

## Semáforo de salida

`npm run release:gate` responde "¿podemos salir?" por historia y para el conjunto (rojo, amarillo o verde, con los
motivos). Corre en cada ejecución del CI y el dashboard lo muestra en "Salida". Al cerrar el sprint, el agente
`agt-gov-release-gate` lo arma con datos frescos, escribe `reports/agent/salida.md` y lo publica en la épica de Jira
(`npm run release:publish`).

## Agentes por tipo de prueba

| Tipo         | Agente                                                                                          | Herramientas                                             |
| ------------ | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Web y mobile | `agt-exe-ui-planner`, `agt-exe-ui-synthesizer`, `agt-exe-ui-step-engineer`, `agt-exe-ui-repair` | MCP `playwright-test`                                    |
| API          | `agt-exe-svc-api`                                                                               | `npm run api:probe`, zod, `request` de Playwright        |
| Rendimiento  | `agt-exe-svc-performance`                                                                       | MCP `k6`, skills de k6, `npm run perf:compare`           |
| Seguridad    | `agt-exe-svc-security`                                                                          | proyecto `security`, job ZAP baseline                    |
| Exploratoria | `agt-exe-ui-exploratory`                                                                        | MCP `playwright-test`, `npm run jira:exploracion`        |
| Fallos       | `agt-dgn-failure-triage`                                                                        | `npm run triage`, traces, healer                         |
| Salida       | `agt-gov-release-gate`                                                                          | `npm run release:gate`, `npm run release:publish`        |
| Revisión     | `agt-gov-pr-reviewer`                                                                           | `gh pr diff`, `gh pr comment` (workflow `qa-review.yml`) |

Ejemplo de API y k6 de punta a punta: SCRUM-40 (`features/SCRUM-40-api-carritos.feature`, `perf/SCRUM-40-carritos.k6.js`).

## Pruebas afectadas, datos y mutation testing

- **Pruebas afectadas por PR:** en un pull request el CI corre `npm run afectadas`, que mira los archivos cambiados y
  ejecuta solo las historias tocadas (features, requisitos y los pasos que usan sus escenarios). Page objects, datos,
  configuración o dependencias corren todo; solo documentación no corre pruebas. La etiqueta `qa-completo` en el PR
  fuerza la suite completa. La regresión programada y las ejecuciones manuales siempre corren todo.
- **Datos:** `npm run data:check` falla si un archivo o una clave de `data/` no existe en los tres ambientes o cambia de
  tipo, y lista las variables `${VAR}` sin defecto que deben existir como secreto. El agente `agt-dsn-data-custodian` los mantiene.
- **Mutation testing:** `npm run test:mutation` (Stryker) cambia la lógica de los helpers y comprueba que las unitarias lo
  detecten. Corre los lunes en `mutation.yml` (o a pedido); informe en el artefacto `mutation` y tabla en el resumen.
  Puntaje inicial 75 %; el job falla por debajo de 65 %.

## Seguridad y pruebas exploratorias

- **Seguridad funcional:** los escenarios `@security` corren en el proyecto `security` de Playwright
  (`npx playwright test --project=security`). Ejemplo: SCRUM-58 (`features/SCRUM-58-seguridad-autenticacion.feature`).
- **ZAP baseline:** el job `seguridad` del CI hace un escaneo pasivo (no ataca) de `baseUrl` del ambiente con OWASP ZAP.
  El informe queda en el artefacto `results-zap` y la tabla de alertas en el resumen del job. Solo las alertas altas fallan.
- **Exploratorias:** `agt-exe-ui-exploratory` escribe cartas desde los criterios y el riesgo, explora en sesiones de 30 minutos y
  deja la nota en `reports/exploratorio/`. Con `npm run jira:exploracion -- SCRUM-n --sesion <nota.md>` la nota queda como
  subtarea `[Exploración]` de la historia. Los hallazgos van como viñetas `- Bug:`, `- Pregunta:` o `- Idea:` bajo `## Hallazgos`.

## Límites y salvaguardas

- El agente no hace commit ni publica en Jira: lo hace el workflow, y el merge siempre es humano. `agt-gov-pr-reviewer` solo comenta.
- La autorreparación nunca relaja aserciones ni sube umbrales; `agt-gov-pr-reviewer` lo verifica en el PR.
- Si la HU no tiene criterios de aceptación o son ambiguos, el agente no inventa: comenta las preguntas en la HU.
- Tope de 200 turnos y 90 minutos por fase (`generate-from-jira.yml`). Una sola ejecución a la vez por historia.
- `npm run jira:sync -- --fase diseno --dry-run SCRUM-n` muestra en `reports/jira/` lo que se crearía, sin tocar Jira.
