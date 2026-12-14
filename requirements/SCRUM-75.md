# SCRUM-75: [Técnica] Internacionalización de la tienda

## Historia

Como cliente de otro país quiero ver montos, fechas, nombres y correos en mi idioma y formato, para entender mi compra sin confusiones.

## Criterios de aceptación

- AC1: Los montos se muestran con el formato de la configuración regional del cliente (es-PA y en-US).
- AC2: Las fechas de la orden se muestran en la zona horaria del cliente.
- AC3: Los nombres con tildes, ñ y emoji se guardan y se devuelven sin alterar.
- AC4: Ordenar productos por nombre respeta los acentos (Á va con la A y Ñ después de la N).
- AC5: El correo de confirmación llega en el idioma del cliente y sin textos sin traducir.

## Riesgo

- Impacto: 3
- Probabilidad: 2

## Notas

Se prueba contra el servicio de referencia simulado (conectores en memoria). Con conectores reales (Postgres, AWS, Mailpit, Stripe, Jaeger...) las mismas pruebas corren contra el sistema real: ver docs/CONECTORES.md en qalidai-tests.
