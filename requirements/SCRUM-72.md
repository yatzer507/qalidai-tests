# SCRUM-72: [Técnica] Eventos y colas de órdenes

## Historia

Como equipo de la tienda queremos que los eventos de órdenes se publiquen y procesen una sola vez y sin bloquear la cola, para que preparación y envío trabajen con datos correctos.

## Criterios de aceptación

- AC1: Confirmar una orden publica el evento order.created con el id de la orden, el total y el traceparent.
- AC2: Un evento entregado dos veces se procesa una sola vez (consumidor idempotente).
- AC3: Un mensaje que falla 3 veces va a la cola de mensajes muertos sin bloquear los demás mensajes.
- AC4: Tras procesar los eventos, el estado de la orden pasa a "preparando" dentro del tiempo límite (consistencia eventual).

## Riesgo

- Impacto: 4
- Probabilidad: 3

## Notas

Se prueba contra el servicio de referencia simulado (conectores en memoria). Con conectores reales (Postgres, AWS, Mailpit, Stripe, Jaeger...) las mismas pruebas corren contra el sistema real: ver docs/CONECTORES.md en qalidai-tests.
