# SCRUM-74: [Técnica] Trazas, logs y alertas

## Historia

Como equipo de soporte queremos seguir cada orden de punta a punta con trazas y logs sin datos personales, y enterarnos cuando suben los errores, para diagnosticar rápido.

## Criterios de aceptación

- AC1: Una orden genera una traza con los pasos de API, base de datos, pago y cola bajo el mismo trace id recibido en el traceparent.
- AC2: Los logs son JSON con nivel, trace id y evento, y no contienen datos personales (correo enmascarado, sin tarjeta ni contraseña).
- AC3: Un pago fallido queda registrado con nivel error y el trace id de la orden.
- AC4: La alerta de tasa de errores se dispara cuando los errores superan el 5 % de las peticiones de la ventana, y no antes.

## Riesgo

- Impacto: 3
- Probabilidad: 3

## Notas

Se prueba contra el servicio de referencia simulado (conectores en memoria). Con conectores reales (Postgres, AWS, Mailpit, Stripe, Jaeger...) las mismas pruebas corren contra el sistema real: ver docs/CONECTORES.md en qalidai-tests.
