---
inclusion: fileMatch
fileMatchPattern: ['src/**/*.ts', 'tools/**/*.ts', 'unit/**/*.ts']
---

# Pasos, page objects y herramientas

- Selectores solo en `src/pages/`; los pasos (`src/steps/`) usan page objects y lenguaje de negocio.
- Aserciones web-first; prohibidos `waitForTimeout`, `force: true`, `networkidle`, `page.pause()`.
- Datos por alias en `data/<ambiente>/*.json` y URLs en `config/environments/`: nunca en el código.
- Respuestas de API validadas con zod (`src/api/schemas`).
- Todo helper de `tools/`, `src/support` o `src/data` lleva prueba unitaria en `unit/` (`npm run test:unit`).
- Antes de terminar: `npm run check`.
