# Onboarding: de cero a pruebas en tu tablero de Jira

Guía para cualquier QA o equipo. Al terminar, tu tablero de Jira genera casos de prueba como subtareas, el agente
(Claude o Kiro) los automatiza y cada ejecución deja evidencia y bugs en Jira. Tiempo estimado: 30 a 45 minutos la primera vez.

## Qué necesitas

| Necesitas                                                       | Para qué                             | Dónde se obtiene                                              |
| --------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------- |
| Cuenta de Jira Cloud con permiso de crear issues en el proyecto | casos, ejecuciones y bugs            | tu administrador de Jira                                      |
| API token de Atlassian                                          | que el framework hable con Jira      | <https://id.atlassian.com/manage-profile/security/api-tokens> |
| Cuenta de GitHub con acceso al repo del equipo                  | código de pruebas y CI               | tu organización                                               |
| Node 22 (ver `.nvmrc`)                                          | correr el framework                  | <https://nodejs.org>                                          |
| Claude Code o Kiro                                              | el agente que diseña y automatiza    | tu licencia de equipo                                         |
| (CI) `ANTHROPIC_API_KEY` o `KIRO_API_KEY`                       | el agente autónomo en GitHub Actions | consola de Anthropic o de Kiro                                |

## Paso a paso

### 1. Crea el repo de tu equipo

En GitHub, **Use this template** sobre el repo plantilla del chapter (o haz un fork). Un repo por equipo o producto
mantiene separados los datos, los secrets y el ritmo de cada equipo.

```bash
git clone https://github.com/<org>/<repo-de-tu-equipo>.git
cd <repo-de-tu-equipo>
npm ci                      # instala dependencias y los hooks de git (husky)
npx playwright install      # navegadores
```

### 2. Conecta tu tablero

```bash
npm run qa:init
```

Te pide la URL de Jira, tu email y el token; valida la conexión, te muestra tus proyectos y, con la clave que elijas,
lee los tipos de issue y estados del flujo. Ajusta `config/qa-rules.json` (proyecto, JQL, tipo de subtarea, estado de
diseño, estado de QA, estados de caso y tipo de bug). El token queda solo en `.env`, que no se versiona.

- Tablero Kanban (sin sprints): `npm run qa:init -- --kanban`.
- Sin preguntas (scripts o CI): `npm run qa:init -- --project PAY --yes` con las variables en `.env` o en el entorno.
- Para ver el resultado sin escribir nada: `--dry-run`.

### 3. Diagnostica

```bash
npm run qa:doctor
```

Revisa Node, dependencias, hooks, navegadores, k6, credenciales, que el tablero tenga los estados y tipos configurados,
que el JQL funcione y la clave del agente. Cada problema trae el comando que lo arregla.

### 4. Ambientes y datos

- URLs por ambiente en `config/environments/<dev|qa|staging>.json`, o `BASE_URL` / `API_BASE_URL` al ejecutar.
- Datos de prueba por alias en `data/<ambiente>/*.json`. Los secretos van como `${VARIABLE}` y se cargan desde `.env` o
  desde los secrets de CI.

### 5. Secrets y reglas de Jira (una vez por repo, lo hace el líder técnico)

```bash
gh secret set JIRA_EMAIL
gh secret set API_TOKEN_JIRA
gh variable set JIRA_BASE_URL --body "https://<sitio>.atlassian.net"
gh secret set ANTHROPIC_API_KEY                       # agente Claude (por defecto)
gh secret set KIRO_API_KEY                            # o agente Kiro
gh variable set QA_AI_PROVIDER --body kiro            # solo si el equipo usa Kiro
```

En Jira, crea las 2 reglas de Automation de [AGENTE-QA.md](AGENTE-QA.md): una para la fase de diseño (historia en el sprint y en
el estado inicial) y otra para la de automatización (historia pasa al estado de QA).
En **Settings → Actions → General**, activa "Allow GitHub Actions to create and approve pull requests".

### 6. Escribe historias que el agente entiende

En la descripción: secciones `Historia`, `Criterios de aceptación` (AC1, AC2...), `Riesgo` (Impacto y Probabilidad de 1 a 5)
y etiquetas `qa-ui`, `qa-api`, `qa-a11y`, `qa-visual`, `qa-perf` o `qa-mobile` según lo que haya que probar.
El formato completo está en el README.

### 7. Úsalo

| Quiero                            | En local                                                                                      | Automático                                             |
| --------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Diseñar los casos de una historia | Claude: `/jira-a-pruebas PAY-12 --fase diseno` · Kiro: `#jira-a-pruebas PAY-12 --fase diseno` | la historia entra al sprint                            |
| Automatizar y ejecutar            | `/jira-a-pruebas PAY-12 --fase automatizacion`                                                | la historia pasa a QA                                  |
| Regresión completa                | `npm test`                                                                                    | cada push a main, o "Run workflow" en Actions          |
| Smoke                             | `npm run test:smoke`                                                                          | dashboard → filtro Smoke                               |
| Una historia                      | `npm run test:story -- @PAY-12`                                                               | dashboard → botón Ejecutar                             |
| Rendimiento (k6)                  | `npm run perf -- perf/PAY-12-*.k6.js`                                                         | Actions con `perf_profile=completo` contra tu ambiente |
| Ver calidad                       | `npm run coverage && npm run results`                                                         | dashboard, pestaña Historias de Jira                   |

### 8. Antes de abrir un PR

`npm run check` corre lint (ESLint con SonarJS, gherkin-lint, k6, markdownlint), typecheck, prettier, pruebas unitarias y cobertura.
Los hooks de git lo hacen por partes en cada commit y push, y el CI lo repite completo con actionlint y `npm audit`.

## Problemas comunes

| Síntoma                    | Causa                                          | Arreglo                                                |
| -------------------------- | ---------------------------------------------- | ------------------------------------------------------ |
| `401` en `qa:doctor`       | token vencido o email distinto al de la cuenta | `npm run qa:init` con un token nuevo                   |
| "Estado de QA no existe"   | tu flujo no tiene un estado de QA              | créalo en el flujo de Jira o edita `workflow.qaStatus` |
| JQL rechazada              | tablero Kanban sin sprints                     | `npm run qa:init -- --kanban`                          |
| No se crean subtareas      | el proyecto no tiene tipo subtarea             | actívalo en la configuración del proyecto              |
| El agente no arranca en CI | falta `ANTHROPIC_API_KEY` / `KIRO_API_KEY`     | `gh secret set ...`                                    |
