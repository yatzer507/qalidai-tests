# SCRUM-69: [Técnica] Contratos de API con OpenAPI y consumidor

## Historia

Como equipo de la tienda queremos que la API cumpla el contrato publicado y que un cambio que rompe se detecte antes de desplegar, para que la tienda web no falle por cambios del proveedor.

## Criterios de aceptación

- AC1: Las respuestas de productos y órdenes cumplen la especificación OpenAPI publicada por el proveedor, incluidos los errores.
- AC2: Al comparar dos versiones de la especificación, quitar un campo de respuesta, cambiar su tipo, agregar un parámetro obligatorio o quitar una ruta se marca como cambio que rompe; agregar un campo opcional no.
- AC3: Todas las interacciones que espera el consumidor (tienda web) se cumplen contra el proveedor.

## Riesgo

- Impacto: 4
- Probabilidad: 3

## Notas

Se prueba contra el servicio de referencia simulado (conectores en memoria). Con conectores reales (Postgres, AWS, Mailpit, Stripe, Jaeger...) las mismas pruebas corren contra el sistema real: ver docs/CONECTORES.md en qalidai-tests.
