# Agente autónomo de QA

Una historia pasa a **Control de calidad** en Jira y, sin que nadie haga nada más, el agente genera sus pruebas, las ejecuta, abre
un PR y comenta en la historia. Al fusionar el PR, el CI publica los Tests y la ejecución en Xray y abre bugs de lo que falle.

```text
Jira: HU → "Control de calidad"
  └─ Jira Automation → GitHub repository_dispatch (jira-qa)
       └─ generate-from-jira.yml → Claude Code → agente qa-orchestrator
            ├─ analiza la HU y decide tipos (web, mobile, API, a11y, visual, k6)
            ├─ qa-test-designer → .feature con tags y riesgo (≥ 90 % automatizado)
            ├─ playwright-test-planner / generator → selectores verificados en el navegador
            ├─ qa-step-implementer → pasos y page objects;  skills de k6 → perf/*.k6.js
            ├─ ejecuta, repara con playwright-test-healer, npm run check
            └─ informe reports/agent/<CLAVE>.md
       └─ PR + comentario en la HU (enlace al PR e informe)
Revisión humana del PR → merge → ci.yml en main
  ├─ Xray: Test por escenario (enlazado a la HU) + Sub Test Execution hija de la HU con evidencias
  ├─ Bug automático por cada fallo (con captura y trace), enlazado a la HU y al Test
  └─ comentario [qalidai-cobertura] + dashboard
```

## Configuración (una sola vez)

### 1. Xray

1. Jira → **Aplicaciones → Explorar más aplicaciones** → "Xray Test Management" → instalar.
2. Configuración del proyecto SCRUM → activa los tipos de Xray (Test, Precondition, Test Set, Test Plan, Test Execution y
   **Sub Test Execution**).
3. Jira → **Aplicaciones → Xray → API Keys** → crea una clave. Guarda `XRAY_CLIENT_ID` y `XRAY_CLIENT_SECRET` como secrets de
   qalidai-tests (Settings → Secrets and variables → Actions).
4. Opcional: agrega el tipo **Bug** al proyecto para los bugs automáticos (si no existe, se crean como Tarea con la etiqueta
   `qalidai-bug`).

### 2. Token de GitHub para Jira

Crea un token _fine-grained_ en GitHub (Settings → Developer settings → Fine-grained tokens) con acceso solo a
`qalidai-tests` y el permiso **Contents: Read and write** (lo exige `repository_dispatch`). Puedes reutilizar el del dashboard si ya
tiene ese permiso.

### 3. Regla de Jira Automation

Configuración del proyecto → **Automatización** → Crear regla:

- **Disparador**: _Issue transitioned_ → a **Control de calidad**. (Alternativa: _Issue updated_ con la condición "Labels contains
  `qa-auto`", para lanzarlo con una etiqueta).
- **Condición**: _Issue fields condition_ → Issue type = Historia (o Tarea, si quieres incluir historias técnicas).
- **Acción**: _Send web request_
  - URL: `https://api.github.com/repos/yatzer507/qalidai-tests/dispatches`
  - Método: `POST`
  - Encabezados: `Authorization: Bearer <token del paso 2>` (márcalo como oculto), `Accept: application/vnd.github+json`,
    `X-GitHub-Api-Version: 2022-11-28`
  - Cuerpo (_Custom data_):

    ```json
    { "event_type": "jira-qa", "client_payload": { "issue_keys": "{{issue.key}}", "test_types": "" } }
    ```

    `test_types` vacío = el agente decide (mínimo las etiquetas `qa-*`). Puedes agregar `"model": "claude-opus-5-5"` para
    historias complejas.

Prueba la regla moviendo una historia a "Control de calidad": en GitHub → Actions aparece **Agente QA · SCRUM-n**.

## Qué recibe cada lado

| Dónde            | Qué                                                                                                       |
| ---------------- | --------------------------------------------------------------------------------------------------------- |
| Historia en Jira | Comentario del agente (PR e informe), luego Tests de Xray enlazados, Sub Test Executions y bugs           |
| GitHub           | PR `qa/jira-<clave>-<run>` con el `.feature`, pasos, page objects, k6 y el informe; artefacto `agente-qa` |
| Xray             | Cobertura de la HU (OK / NOK / NOT RUN), historial de ejecuciones por ambiente, evidencias por Test       |

## Límites y salvaguardas

- El agente nunca publica en Jira/Xray ni fusiona: todo pasa por el PR y la revisión humana.
- Si la historia no tiene criterios de aceptación o son ambiguos, el agente no inventa: comenta las preguntas en la HU.
- Manual solo para exploratorio y usabilidad. Riesgo alto siempre automatizado.
- Tope de 200 turnos y 60 minutos por ejecución (en `generate-from-jira.yml`).
