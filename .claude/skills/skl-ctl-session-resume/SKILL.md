---
name: skl-ctl-session-resume
description: Retoma una sesión del agente de QA desde el repo (estado/STATE.json y HANDOFF.md), muestra qué cambió y qué sigue y revalida el entorno. Úsala al empezar cualquier sesión de QA y antes de cerrarla para guardar el estado.
---

# Retomar sesión (skl-ctl-session-resume)

El repo es la memoria. Nunca confíes en lo que creías de la sesión anterior: compruébalo.

## Al empezar

1. `npm run qa:retomar -- --red` (sin `--red` si no hay red hacia el ambiente).
2. Lee la salida: "Cambió desde entonces" (historias nuevas o que cambiaron de estado en Jira, commits nuevos,
   ejecuciones nuevas, borradores de bug) y "Qué sigue".
3. Si una línea del entorno dice `NO`, arréglala antes de probar (el comando sugiere cómo: `npm ci`,
   `npx playwright install chromium`, `npm run qa:init`). Si la app no responde, es ambiente: no abras bugs.
4. Lee `estado/HANDOFF.md` y, si hay historias en curso, `reports/prd/<CLAVE>.md` y `reports/bugs/borradores.md`.
5. Antes de seguir un paso del handoff, confirma que sigue vigente (la historia pudo cambiar en Jira: `npm run jira:pull -- <CLAVE>`).

## Al terminar

```bash
npm run qa:estado -- --resumen "Qué hice" --siguiente "Paso 1" --siguiente "Paso 2" [--nota "algo que la próxima sesión debe saber"]
```

- `--siguiente` reemplaza la lista de pasos; las notas se acumulan (últimas 20).
- Haz commit de `estado/` junto con el trabajo: así la próxima sesión (local o en CI) parte de aquí.
