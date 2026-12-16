---
name: skl-gov-tracker-sync
description: Reconcilia escenarios, ejecuciones y bugs con Jira, publica cobertura y dashboard y atiende los retest de bugs corregidos. Úsala después de cada ejecución y cuando el desarrollo marque un bug como corregido.
---

# Tracker (skl-gov-tracker-sync)

1. `npm run results` y `npm run triage` después de ejecutar.
2. `npm run jira:sync -- --fase ejecucion <CLAVE>`: casos `[Caso]`, ejecución `[Ejecución]` con evidencia y bugs
   (como borrador, ver `skl-dgn-defect-draft`). `npm run jira:publish` deja el comentario `[qalidai-cobertura]`.
3. Retest: `npm run retest` lista los bugs que el desarrollo dejó en `rules.bugs.retestStatus`. Con
   `npm run retest -- --ejecutar` se vuelven a correr sus escenarios; si pasan, el bug avanza con comentario; si no,
   vuelve con el error. Nunca cierres un bug sin ejecutar.
4. `npm run estabilidad` para la cuarentena `@flaky`. El dashboard se actualiza en el CI (rama dashboard-data).
