# Kiro (informativo)

Esta carpeta es **solo de referencia**. El agente soportado del proyecto, en local y en GitHub Actions, es Claude Code.
Nada del CI ni de `npm run qa:init` / `qa:doctor` depende de Kiro.

Sirve para quien quiera evaluar Kiro en su máquina con las mismas reglas:

- `steering/`: carga `AGENTS.md` y los playbooks de `.claude/agents/` (`#qa-orquestador`, `#qa-disenador`, `#jira-a-pruebas`...).
- `settings/mcp.json`: los mismos servidores MCP que `.mcp.json` (Playwright y k6).
- `hooks/calidad.json`: lint al guardar y `npm run check` al terminar.

Si el chapter decide adoptarlo, el paso pendiente es agregar al workflow `generate-from-jira.yml` un paso con
`kiro-cli chat --no-interactive` y el secret `KIRO_API_KEY` (no probado todavía).
