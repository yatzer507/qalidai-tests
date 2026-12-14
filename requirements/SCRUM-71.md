# SCRUM-71: [Técnica] Resiliencia ante fallos de dependencias

## Historia

Como responsable de la tienda quiero que una falla de la pasarela de pago, del correo o de la base de datos no duplique cobros ni deje al cliente sin respuesta, para mantener la confianza en la tienda.

## Criterios de aceptación

- AC1: Si la pasarela de pago no responde a tiempo, la orden se reintenta con la misma clave de idempotencia y se cobra una sola vez.
- AC2: Tras 3 fallos seguidos de la pasarela, el circuito se abre y las órdenes responden 503 de inmediato; después del tiempo de enfriamiento vuelve a intentar.
- AC3: Si falla el envío del correo, la orden se confirma igual y el correo queda pendiente de reintento.
- AC4: Si la base de datos no está disponible, la API responde 503 con un mensaje amable y sin detalles internos.

## Riesgo

- Impacto: 4
- Probabilidad: 3

## Notas

Se prueba contra el servicio de referencia simulado (conectores en memoria). Con conectores reales (Postgres, AWS, Mailpit, Stripe, Jaeger...) las mismas pruebas corren contra el sistema real: ver docs/CONECTORES.md en qalidai-tests.
