# De proyecto a plataforma empresarial de QA

Cómo escala esta plataforma de un equipo a toda una organización, qué ya está resuelto, qué falta y en qué orden hacerlo.
El análisis completo con el modelo de chapter está en el documento compartido "Plataforma QA a escala empresarial".

## Principios que la hacen escalable

1. **Configuración, no código, por equipo.** El tablero, los estados, los tipos de issue y el JQL viven en `config/qa-rules.json`
   y se generan con `npm run qa:init`. Las URLs van en `config/environments/` y los datos en `data/<ambiente>/`.
2. **Credenciales del usuario, nunca en el repo.** En local van en `.env` (no se versiona); en CI van como secrets del repo.
   secretlint bloquea commits con secretos.
3. **Reglas deterministas, agente intercambiable.** La calidad la garantizan `npm run check`, la cobertura y el CI, no el
   modelo. El agente (hoy Claude Code; cualquier otro que lea `AGENTS.md` en el futuro) solo propone `.feature`, pasos y page objects, y todo pasa
   por las mismas puertas.
4. **Un repo por equipo, una plantilla común.** Cada equipo crea su repo desde la plantilla del chapter. Las mejoras de la
   plantilla llegan por PR (o con un repo de "upstream" que los equipos sincronizan).
5. **Jira como fuente de verdad del trabajo.** Casos como subtareas `[Caso]`, ejecuciones como `[Ejecución]` y bugs con
   plantilla ISTQB. Sin plugins de pago (Xray es opcional a futuro).

## Niveles de madurez

| Nivel             | Alcance                    | Qué hay                                                                   | Estado          |
| ----------------- | -------------------------- | ------------------------------------------------------------------------- | --------------- |
| 1. Equipo         | 1 repo, 1 tablero          | qa:init, agente por estados, evidencia, bugs, dashboard                   | Listo           |
| 2. Varios equipos | N repos desde la plantilla | AGENTS.md, Claude Code, linters comunes, CODEOWNERS, Dependabot           | Listo (este PR) |
| 3. Organización   | chapter con gobierno       | paquete npm compartido de pasos y herramientas, dashboard multi-repo, SSO | Siguiente       |
| 4. Plataforma     | autoservicio               | portal de alta de equipos, runners propios, métricas DORA de calidad      | Futuro          |

## Arquitectura objetivo (nivel 3)

- **Paquete compartido** `@<org>/qa-core`: cliente de Jira, modelo de cobertura y riesgo, `jira:sync`, evidencia, onboarding.
  Los repos de equipo solo tienen features, pasos propios, page objects, datos y configuración. Se versiona con semver
  y Dependabot propone las subidas.
- **Pasos comunes** (login, navegación, API genérica) en el paquete; los específicos del producto en el repo del equipo.
- **Dashboard multi-repo**: el Worker de Cloudflare lee `qa/` de cada repo listado en una variable (`TESTS_REPOS`) y agrega por
  equipo. Hoy lee un solo repo (`TESTS_REPO`).
- **Autenticación**: hoy el dashboard usa una clave compartida; a escala, Cloudflare Access con el SSO de la empresa.
- **Ejecución**: GitHub-hosted runners por defecto; runners propios (self-hosted o grandes) para k6 de carga y ambientes
  internos. Las pruebas de carga reales se corren solo contra ambientes propios.
- **Secrets**: a nivel de organización en GitHub (`JIRA_BASE_URL`, clave del agente) y por repo el token de servicio de Jira.
  En empresa, usar una cuenta de servicio de Jira en lugar del token personal.
- **Evidencia**: hoy en Jira y en artefactos de Actions (30 días). A escala, un bucket (S3 o R2) con retención por política;
  el S3 simulado (`EVIDENCE_S3=mock`) ya usa la misma interfaz.

## Calidad del código del framework

- ESLint estricto con tipos + SonarJS (complejidad cognitiva ≤ 20, complejidad ciclomática ≤ 20, anidamiento ≤ 4, parámetros ≤ 5,
  regex sin backtracking), eslint-plugin-playwright, gherkin-lint, reglas propias de k6, markdownlint, prettier, typecheck,
  pruebas unitarias, secretlint, commitlint, actionlint y `npm audit` (críticos).
- Hooks (husky + lint-staged): pre-commit lint y formato de lo que cambia; commit-msg convencional; pre-push typecheck, unitarias,
  bddgen y cobertura.
- Deuda técnica registrada: `buildModel` y `checkTags` en `tools/quality/model.ts` superan la complejidad permitida y están
  exentos con comentario. Dividirlos es la primera tarea del paquete `qa-core`.
- gherkin-lint trae avisos altos de `npm audit` sin arreglo upstream (solo afecta a desarrollo). Alternativa a evaluar:
  reemplazarlo por reglas propias sobre `@cucumber/gherkin`, que ya se usa en la cobertura.

## Agnóstico de IA

| Agente                 | Reglas                          | Playbooks                                               | Herramientas (MCP)        | Automatización             | En CI                                   |
| ---------------------- | ------------------------------- | ------------------------------------------------------- | ------------------------- | -------------------------- | --------------------------------------- |
| Claude Code            | `CLAUDE.md` → `AGENTS.md`       | subagentes `.claude/agents/`, comando `/jira-a-pruebas` | `.mcp.json`               | hooks de git               | `anthropics/claude-code-action`         |
| Kiro                   | `AGENTS.md` + `.kiro/steering/` | steering manual `#qa-orquestador`, `#jira-a-pruebas`... | `.kiro/settings/mcp.json` | `.kiro/hooks/calidad.json` | No (informativo, ver `.kiro/README.md`) |
| Copilot, Codex, Cursor | `AGENTS.md`                     | los mismos Markdown de `.claude/agents/`                | según la herramienta      | hooks de git               | a definir                               |

El agente del CI es Claude Code. Kiro queda como referencia hasta que el chapter decida adoptarlo.

## Migración a otros proveedores

Llevar esta plataforma a AWS (Bedrock, AgentCore, S3 + CloudFront), Bitbucket, CircleCI, GitLab o CodeBuild, y el
endurecimiento de seguridad previo (repos privados, SSO en el dashboard, tokens mínimos), está documentado en
[docs/MIGRACION.md de qe-framework](https://github.com/yatzer507/qe-framework/blob/main/docs/MIGRACION.md). No está implementado:
hoy todo corre en GitHub Actions y Cloudflare.
