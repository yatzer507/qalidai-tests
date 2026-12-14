# SCRUM-68: [Técnica] Integridad y consistencia de la base de datos

## Historia

Como responsable de la tienda quiero que la base de datos guarde las órdenes completas y coherentes aunque haya fallos o compras simultáneas, para no perder ventas ni vender stock que no existe.

## Criterios de aceptación

- AC1: Al confirmar una orden por la API, la base de datos guarda la orden con el mismo usuario, total, estado y líneas que devolvió la API.
- AC2: La base de datos rechaza datos inválidos: correo de usuario duplicado, línea con producto inexistente, cantidad menor que 1 y campos obligatorios vacíos.
- AC3: Si el cobro falla durante la orden, la transacción se revierte: no queda la orden ni se descuenta el stock.
- AC4: Si dos clientes compran a la vez la última unidad, solo una orden se confirma y el stock nunca queda negativo.
- AC5: Las migraciones se aplican y se revierten sin perder los datos existentes, y aplicarlas dos veces no cambia nada.
- AC6: Al restaurar un respaldo, la base contiene exactamente las órdenes que había al momento del respaldo.
- AC7: Las contraseñas se guardan con hash y de la tarjeta solo se guardan los últimos 4 dígitos.

## Riesgo

- Impacto: 5
- Probabilidad: 3

## Notas

Se prueba contra el servicio de referencia simulado (conectores en memoria). Con conectores reales (Postgres, AWS, Mailpit, Stripe, Jaeger...) las mismas pruebas corren contra el sistema real: ver docs/CONECTORES.md en qalidai-tests.
