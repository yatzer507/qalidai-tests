---
name: skl-dgn-defect-draft
description: Prepara bugs como borrador con severidad, capa que falla (app, web, backend, datos, diseño, rendimiento) y evidencia, para que una persona los apruebe antes de crearlos en Jira. Úsala cuando un resultado no coincide con lo esperado.
---

# Reporte de bug (skl-dgn-defect-draft)

Borrador primero; una persona confirma. El bug va a la capa que falla, no a la que lo mostró.

1. Parte del triage: `npm run triage` clasifica el fallo (producto, prueba, ambiente, inestable) y propone la capa.
   Solo `producto` (o `desconocido` revisado) es bug. Prueba rota → healer; ambiente → reintentar.
2. Confirma la capa con evidencia: en el trace mira la red. Si la pantalla falló porque la API respondió 5xx o con un
   contrato roto, la capa es `backend` aunque la prueba sea `@ui`. Datos corruptos → `datos`. Diferencia con Figma → `diseno`.
3. `npm run jira:sync -- --fase ejecucion` deja los bugs nuevos en `reports/bugs/borradores.json/.md` (con
   `rules.bugs.draftFirst`). Comentar un bug que ya está abierto no necesita aprobación.
4. Muestra `reports/bugs/borradores.md` a la persona. Ajusta el borrador si hace falta (resumen, pasos, capa).
5. Con su OK: `npm run bugs:aprobar -- <id>` (o `--todos`); si no es bug: `--descartar <id> --nota "motivo"`.
   En CI, el workflow "Aprobar bugs" hace lo mismo sobre los borradores publicados en el dashboard.
6. Nunca crees un bug sin evidencia (captura, y trace y video si falló).
