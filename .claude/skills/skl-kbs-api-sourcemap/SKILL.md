---
name: skl-kbs-api-sourcemap
description: Lee en solo lectura contratos OpenAPI, colecciones de Postman y rutas del backend para la línea base, y reporta endpoints sin documentar o sin implementar. Úsala para reglas que la interfaz no muestra o antes de probar una API.
---

# Código y API (skl-kbs-api-sourcemap)

1. Fuentes en `config/linea-base.json` → `codigo`. Para el repo del backend: `BACKEND_DIR=../backend`. Nunca lo modifiques.
2. `npm run baseline:codigo` → `reports/conocimiento/codigo-api.md`: endpoints del contrato (documentado), del código
   y colecciones (codigo), sin documentar y documentados sin implementar.
3. Lee el código de los endpoints que toca la historia para encontrar reglas ocultas (validaciones, roles, límites,
   códigos de error) y conviértelas en preguntas (`skl-req-prd-analysis`) o escenarios `@api` (`agt-exe-svc-api`).
4. `npm run conocimiento:actualizar` para sumarlo a la línea base.
