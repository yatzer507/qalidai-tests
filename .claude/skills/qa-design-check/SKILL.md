---
name: qa-design-check
description: Compara la pantalla real con su digest de Figma en contenido, tokens y estructura y deja las diferencias como borradores de bug de diseño. Úsala en historias con interfaz y diseño de referencia.
---

# Chequeo de diseño (qa-design-check)

1. Necesita el digest: `design/digests/<pantalla>.json` (skill `qa-design-ingest`).
2. `npm run design:check [-- <pantalla>] [--tolerancia 12]` abre la pantalla (con sesión si tiene rol), toma captura
   y compara: textos que faltan, colores fuera de paleta, tipografías y tamaños fuera del sistema y componentes que no
   están (por rol accesible y nombre).
3. Lee `reports/diseno/<pantalla>.md`. Separa ruido de diferencias reales: un color de foco del navegador o un texto
   dinámico no son bugs. Ajusta la tolerancia o el digest si el diseño está desactualizado (y dilo).
4. Las diferencias quedan como borrador de bug con capa `diseno`: una persona decide si es bug o cambio de diseño
   (`npm run bugs:aprobar`).
