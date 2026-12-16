# Convención de nombres de agentes y skills

Todo agente (`.claude/agents/<id>.md`) y toda skill propia (`.claude/skills/<id>/SKILL.md`) se llama con la misma
gramática, pensada como un identificador de componente de una arquitectura por capas:

```text
<tipo>-<capa>-<función>
```

| Segmento    | Valores                                                    | Regla                                                                                        |
| ----------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `<tipo>`    | `agt` (agente: subagente con herramientas) · `skl` (skill) | Un agente decide y delega; una skill es un procedimiento con scripts que se invoca.          |
| `<capa>`    | `ctl` · `req` · `dsn` · `exe` · `dgn` · `kbs` · `gov`      | Una de las capas declaradas en `capas` de `config/flujo-qa.json`.                            |
| `<función>` | una o más palabras en minúsculas y kebab-case              | Rol del componente (`orchestrator`, `prd-analysis`...). En `exe`, empieza por la superficie. |

Las capas siguen el ciclo de vida de la verificación (de la gestión a la liberación):

| Capa  | Nombre       | Pregunta que responde                                          |
| ----- | ------------ | -------------------------------------------------------------- |
| `ctl` | Control      | ¿Quién coordina y dónde quedó la sesión?                       |
| `req` | Requisitos   | ¿Qué se pide y está claro para verificarlo?                    |
| `dsn` | Diseño       | ¿Qué escenarios, datos y conformidad de diseño se necesitan?   |
| `exe` | Ejecución    | ¿Se cumple, por superficie: `ui`, `dev` (dispositivos), `svc`? |
| `dgn` | Diagnóstico  | ¿Un fallo es del producto, de la prueba o del ambiente?        |
| `kbs` | Conocimiento | ¿Qué sabemos de la app y qué cambió?                           |
| `gov` | Gobierno     | ¿Está trazado, puede salir y quién lo firma?                   |

Ejemplos: `agt-exe-svc-api` (agente de la capa de ejecución, superficie servicios, función API) y `skl-req-intake`
(skill de requisitos que ingesta la historia).

## Cómo se hace cumplir

- `npm run flujo:check` (dentro de `npm run check`) falla si un agente o skill propio no cumple la gramática, si su capa
  no está declarada, si no está en el catálogo `equipo` o si no tiene lugar en un paso del flujo.
- Los pasos del flujo usan el mismo esquema sin el tipo (`exe-ui`, `gov-release`...): el paso `exe-ui` lo implementan
  los agentes `agt-exe-ui-*`.
- Los agentes de Playwright llegan con su nombre de fábrica al regenerarlos (`agents-refresh.yml`);
  `tools/setup/renombrar-agentes.mjs` los renombra con el catálogo.
- Los scripts de `package.json` y los tags de Gherkin conservan su vocabulario (`api:probe`, `@risk-high`...).

## Catálogo

### CTL · Control

Plano de control: orquestación y estado de sesión.

| Id                       | Tipo   | Responsabilidad                                           | Id anterior       |
| ------------------------ | ------ | --------------------------------------------------------- | ----------------- |
| `agt-ctl-orchestrator`   | agente | Orquesta una historia de punta a punta y delega           | `qa-orchestrator` |
| `skl-ctl-session-resume` | skill  | Retoma la sesión donde quedó y guarda el estado al cerrar | `qa-resume`       |

### REQ · Requisitos

Ingeniería de requisitos: de la historia a criterios verificables.

| Id                     | Tipo  | Responsabilidad                                            | Id anterior     |
| ---------------------- | ----- | ---------------------------------------------------------- | --------------- |
| `skl-req-intake`       | skill | Ingesta la historia de Jira como requirements/<CLAVE>.json | `qa-intake`     |
| `skl-req-prd-analysis` | skill | Analiza el PRD y formula las preguntas antes de diseñar    | `qa-prd-review` |

### DSN · Diseño

Diseño de pruebas y conformidad con el diseño de interfaz.

| Id                            | Tipo   | Responsabilidad                                              | Id anterior        |
| ----------------------------- | ------ | ------------------------------------------------------------ | ------------------ |
| `agt-dsn-scenario-architect`  | agente | Diseña los escenarios Gherkin con riesgo y técnica ISTQB     | `qa-test-designer` |
| `agt-dsn-adversarial-analyst` | agente | Análisis adversarial: busca lo que nadie está probando       | `qa-adversary`     |
| `agt-dsn-data-custodian`      | agente | Custodia los datos de prueba de cada ambiente                | `qa-data-steward`  |
| `skl-dsn-design-extract`      | skill  | Extrae el diseño de Figma a un digest de texto en tres capas | `qa-design-ingest` |
| `skl-dsn-design-conformance`  | skill  | Verifica la conformidad de la pantalla real con su diseño    | `qa-design-check`  |

### EXE · Ejecución

Verificación por superficie: ui, dev (dispositivos) y svc (servicios).

| Id                         | Tipo   | Responsabilidad                                                             | Id anterior                 |
| -------------------------- | ------ | --------------------------------------------------------------------------- | --------------------------- |
| `agt-exe-ui-planner`       | agente | Explora la app y planifica qué probar en la UI                              | `playwright-test-planner`   |
| `agt-exe-ui-synthesizer`   | agente | Sintetiza la prueba de navegador verificando cada selector                  | `playwright-test-generator` |
| `agt-exe-ui-step-engineer` | agente | Implementa pasos y page objects reutilizables                               | `qa-step-implementer`       |
| `agt-exe-ui-repair`        | agente | Repara pruebas de UI rotas sin esconder bugs                                | `playwright-test-healer`    |
| `agt-exe-ui-a11y`          | agente | Accesibilidad WCAG 2.2: teclado, foco y lector de pantalla                  | `qa-a11y-tester`            |
| `agt-exe-ui-exploratory`   | agente | Sesiones exploratorias con carta y tiempo fijo                              | `qa-exploratory`            |
| `agt-exe-dev-mobile`       | agente | Pruebas en dispositivos móviles reales (opcional) (opcional, aún no existe) | `qa-mobile-tester`          |
| `agt-exe-svc-api`          | agente | Prueba la API: contrato, errores y límites                                  | `qa-api-tester`             |
| `agt-exe-svc-integration`  | agente | Integraciones: base de datos, colas, correo y pagos                         | `qa-integration-tester`     |
| `agt-exe-svc-security`     | agente | Seguridad: acceso, sesión y alertas de ZAP                                  | `qa-security-tester`        |
| `agt-exe-svc-performance`  | agente | Rendimiento con k6 contra su línea base                                     | `qa-perf-engineer`          |

### DGN · Diagnóstico

Clasificación de fallos y defectos con evidencia.

| Id                       | Tipo   | Responsabilidad                                               | Id anterior          |
| ------------------------ | ------ | ------------------------------------------------------------- | -------------------- |
| `agt-dgn-failure-triage` | agente | Clasifica fallos: producto, prueba rota, ambiente o inestable | `qa-failure-triager` |
| `skl-dgn-defect-draft`   | skill  | Redacta defectos como borrador con capa y evidencia           | `qa-bug-report`      |

### KBS · Conocimiento

Línea base de conocimiento e impacto de cambios.

| Id                          | Tipo  | Responsabilidad                                      | Id anterior            |
| --------------------------- | ----- | ---------------------------------------------------- | ---------------------- |
| `skl-kbs-baseline-update`   | skill | Mantiene la línea base de conocimiento               | `qa-knowledge-update`  |
| `skl-kbs-ui-crawl`          | skill | Recorre las pantallas por rol de forma reanudable    | `qa-baseline-crawl`    |
| `skl-kbs-api-sourcemap`     | skill | Mapea contratos y código del backend en solo lectura | `qa-baseline-code-api` |
| `skl-kbs-regression-impact` | skill | Calcula la regresión que hace falta para un cambio   | `qa-regression-impact` |

### GOV · Gobierno

Trazabilidad, liberación y cierre con firma humana.

| Id                     | Tipo   | Responsabilidad                                     | Id anterior       |
| ---------------------- | ------ | --------------------------------------------------- | ----------------- |
| `skl-gov-tracker-sync` | skill  | Reconcilia casos, ejecuciones y bugs con Jira       | `qa-tracker`      |
| `agt-gov-release-gate` | agente | Semáforo de liberación por historia y sprint        | `qa-release-gate` |
| `agt-gov-pr-reviewer`  | agente | Revisa los PR de pruebas contra las reglas del repo | `qa-reviewer`     |
| `skl-gov-ship`         | skill  | Cierra el trabajo: check, commit y PR para revisión | `qa-ship`         |
