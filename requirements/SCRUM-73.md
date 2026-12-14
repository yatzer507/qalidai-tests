# SCRUM-73: [Técnica] Correos de confirmación y pagos

## Historia

Como cliente quiero recibir la confirmación de mi compra y que los cobros, rechazos y reembolsos sean correctos, para confiar en la tienda.

## Criterios de aceptación

- AC1: El cliente recibe un correo de confirmación con el número de orden, el total y el enlace de seguimiento, sin datos de la tarjeta.
- AC2: El código de verificación (OTP) se puede usar una sola vez y vence a los 5 minutos.
- AC3: Con las tarjetas de prueba: la aprobada deja la orden pagada; la rechazada y la sin fondos la dejan sin pagar con un mensaje claro; la que pide 3DS queda pendiente de autenticación.
- AC4: Se puede reembolsar parcial o totalmente, pero nunca más de lo cobrado.
- AC5: Un webhook de pago con firma inválida se rechaza y uno repetido no cambia la orden dos veces.

## Riesgo

- Impacto: 5
- Probabilidad: 3

## Notas

Se prueba contra el servicio de referencia simulado (conectores en memoria). Con conectores reales (Postgres, AWS, Mailpit, Stripe, Jaeger...) las mismas pruebas corren contra el sistema real: ver docs/CONECTORES.md en qalidai-tests.
