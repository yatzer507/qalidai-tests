# SCRUM-8: Checkout y confirmación de la orden

## Historia

Como cliente quiero completar mis datos y confirmar la compra para recibir mi pedido.

## Criterios de aceptación

- AC1: Con nombre, apellido y código postal válidos, el cliente pasa al resumen de la orden.
- AC2: Si falta nombre, apellido o código postal, se muestra el error del campo faltante y no se avanza.
- AC3: El resumen muestra el subtotal igual a la suma de los productos, el impuesto y el total = subtotal + impuesto.
- AC4: Al finalizar, se muestra "Thank you for your order!" y el carrito queda vacío.
- AC5: Cancelar en el resumen regresa al catálogo sin perder el carrito.
- AC6: El formulario de checkout cumple WCAG 2.1 AA.

## Riesgo

- Impacto: 5
- Probabilidad: 4

## Notas

Es el paso que genera ingresos: camino crítico, debe estar en smoke. El cálculo de impuestos es la parte con más probabilidad de fallar.
