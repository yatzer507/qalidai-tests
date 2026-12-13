---
inclusion: fileMatch
fileMatchPattern: ['perf/**/*.js']
---

# Scripts de k6

`perf/<CLAVE>-<tema>.k6.js` con cabecera `@story`/`@ac`, `thresholds`, `handleSummary`, datos y URL desde config/data.
Valida con el servidor MCP `k6` (`k6 x mcp`) y `npm run lint:k6`. Carga pesada solo contra un ambiente propio.
