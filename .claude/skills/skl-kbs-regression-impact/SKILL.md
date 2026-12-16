---
name: skl-kbs-regression-impact
description: Elige la regresión que hace falta para un cambio y consulta cómo funcionaban antes las pantallas y endpoints afectados. Úsala antes de ejecutar una regresión o al revisar un PR.
---

# Impacto en regresión (skl-kbs-regression-impact)

1. `npm run afectadas` (en PR lo corre el CI): qué escenarios toca el cambio por archivos, pasos y page objects.
   La etiqueta `qa-completo` en el PR fuerza la regresión completa.
2. Para cada pantalla o endpoint afectado: `npm run conocimiento:buscar -- <ruta|endpoint>` y compara con lo que
   espera la historia. Si la línea base dice otra cosa, pregunta antes de cambiar la prueba.
3. Suma los `@smoke` del camino crítico siempre, y los `@flaky` solo en la regresión nocturna.
4. Para medir si las pruebas detectan fallos de verdad: `npm run test:mutation` (helpers) y `npm run mutacion:sistema`.
