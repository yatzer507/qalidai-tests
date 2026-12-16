---
name: skl-kbs-baseline-update
description: Mezcla los hallazgos observados (recorrido, código, diseño, ejecuciones que pasaron) en la línea base de conocimiento; lo que contradice lo documentado va a borradores de bug. Úsala cuando algo coincide con lo esperado o después de un recorrido.
---

# Actualizar línea base (skl-kbs-baseline-update)

La línea base (`conocimiento/linea-base.json`) es lo que las sesiones siguientes leen para saber cómo funcionaba algo.

1. Junta hallazgos en `reports/conocimiento/*.json` (formato `{ "findings": [...] }`): `baseline:crawl`,
   `baseline:codigo`, `design:ingest` o los que escribas tú tras una ejecución que pasó (origen `observado`).
2. `npm run conocimiento:actualizar` → nuevas, confirmadas, actualizadas y conflictos (`reports/conocimiento/actualizacion.md`).
3. Conflicto = lo observado contradice algo `documentado` o de `diseno`. No se aprende: queda como borrador de bug.
   Si en realidad lo documentado está viejo, dilo a la persona; no lo cambies tú.
4. Haz commit de `conocimiento/linea-base.json` con el trabajo de la sesión.
5. Nunca guardes datos personales ni secretos en la línea base (solo estructura: títulos, nombres de botones, rutas).
