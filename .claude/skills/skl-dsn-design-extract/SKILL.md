---
name: skl-dsn-design-extract
description: Lee el diseño de Figma (o el mock) y lo guarda como digest de texto en tres capas (contenido, tokens, estructura) para que las sesiones siguientes comparen sin imágenes. Úsala cuando una pantalla tenga diseño nuevo o actualizado.
---

# Ingesta de diseño (skl-dsn-design-extract)

1. Registra la pantalla en `design/pantallas.json` (nombre, ruta, rol si necesita sesión, `figma.nodo` y `mock`).
2. Driver: `memory` por defecto (lee `design/mock/*.figma.json`, sin cuenta). Para Figma real:
   `QA_CONNECTOR_DESIGN=figma` con `FIGMA_API_URL`, `FIGMA_TOKEN` (solo lectura) y `FIGMA_FILE_KEY` (ver docs/CONECTORES.md).
3. `npm run design:ingest [-- <pantalla>]` → `design/digests/<pantalla>.json` (va al repo) y hallazgos `diseno`
   en `reports/conocimiento/diseno.json`.
4. Revisa el digest: textos, colores, tipografías y componentes. Convención de capas en Figma: `Button/…`, `Input/…`,
   `Link/…`, `Heading/…` para que el tipo de componente se reconozca.
5. `npm run conocimiento:actualizar` para sumar el diseño a la línea base (origen `diseno`, manda sobre lo observado).
