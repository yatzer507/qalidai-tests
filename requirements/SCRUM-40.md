# SCRUM-40: [Técnica] API de carritos de compra

## Historia

Como equipo de integración necesitamos que la API de carritos responda con el contrato acordado y con totales consistentes para que el checkout de la tienda y de las apps cobre el monto correcto.

## Criterios de aceptación

- AC1: GET /carts devuelve 200 con `carts`, `total`, `skip` y `limit`, y cada carrito cumple el esquema (id, userId, products, total, discountedTotal, totalProducts, totalQuantity).
- AC2: En GET /carts/{id}, el total del carrito es la suma de los totales de sus productos, cada total de producto es precio x cantidad y totalProducts y totalQuantity coinciden con la lista (tolerancia de 0,01 por redondeo).
- AC3: GET /carts/{id} con un id inexistente devuelve 404 y con un id no numérico devuelve un error 4xx; en ambos casos con un mensaje de error.
- AC4: GET /carts/user/{userId} devuelve solo carritos de ese usuario; un usuario sin carritos devuelve una lista vacía.
- AC5: POST /carts/add con un userId y productos válidos devuelve 201 con el carrito creado y sus totales calculados; sin userId devuelve 400.
- AC6: Con 20 usuarios virtuales durante 1 minuto, el p95 de GET /carts/{id} es menor a 800 ms y la tasa de error menor a 1 %.

## Riesgo

- Impacto: 5
- Probabilidad: 3

## Notas

Historia técnica de ejemplo para los agentes qa-api-tester (AC1 a AC5) y qa-perf-engineer (AC6). Sin interfaz.
