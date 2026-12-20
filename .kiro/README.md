# Kiro (línea Kiro)

En la rama `claude/project-thread-dmas0c` Kiro CLI es un agente **soportado** (local y en Jenkins), no solo informativo.
Los agentes y skills se instalan con `npm run kiro:instalar` desde el repo `qalidai-agents`; ver
[docs/JENKINS-KIRO.md](../docs/JENKINS-KIRO.md).

- `settings/mcp.json`: servidores MCP (Playwright y k6) que Kiro arranca.
- `steering/` y `hooks/`: ayudas para usar Kiro en el IDE con las mismas reglas de `AGENTS.md`.
- `agents/`, `prompts/`, `skills/` y `agents-version.json`: generados por `npm run kiro:instalar` (no se versionan).

Kiro exige `bubblewrap` en Linux para arrancar los servidores MCP en modo headless.
