# SCRUM-10: [Técnica] API de catálogo de productos

## Historia

Como equipo de integración necesitamos que la API de productos responda con el contrato acordado para que la tienda y las apps móviles muestren el catálogo.

## Criterios de aceptación

- AC1: GET /products devuelve 200 con `products`, `total`, `skip` y `limit`, y cada producto cumple el esquema (id, title, price > 0, category).
- AC2: GET /products?limit=N&skip=M respeta la paginación indicada.
- AC3: GET /products/search?q=texto devuelve solo productos cuyo título o descripción contienen el texto.
- AC4: GET /products/{id} con un id inexistente devuelve 404 con un mensaje de error.
- AC5: POST /auth/login con credenciales válidas devuelve un accessToken; con credenciales inválidas devuelve 400.
- AC6: Con 20 usuarios virtuales durante 1 minuto, el p95 de GET /products es menor a 800 ms y la tasa de error menor a 1 %.

## Riesgo

- Impacto: 4
- Probabilidad: 3

## Notas

Historia técnica: sin interfaz. AC6 se cubre con k6; el resto con pruebas de API de Playwright.
