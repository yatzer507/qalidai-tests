# SCRUM-70: [Técnica] Seguridad OWASP: autorización, inyección y sesión

## Historia

Como responsable de la tienda quiero que la API controle quién accede a qué, resista entradas maliciosas y proteja la sesión, para cumplir OWASP Top 10:2025 y API Security Top 10.

## Criterios de aceptación

- AC1: Un cliente no puede ver ni cancelar las órdenes de otro cliente: la API responde 404 sin revelar que la orden existe (BOLA/IDOR).
- AC2: Un cliente sin rol de administrador recibe 403 en las funciones de administración (BFLA).
- AC3: La API ignora los campos que el cliente no puede fijar (precio, estado, rol), calcula el total en el servidor y rechaza cantidades fuera del rango 1 a 10.
- AC4: Las entradas con inyección SQL o XSS se guardan como texto y se devuelven escapadas, sin errores 500.
- AC5: Un token alterado, vencido o sin firma (alg none) responde 401, y cerrar sesión invalida el token.
- AC6: Después de 5 intentos de inicio de sesión fallidos en un minuto, la API responde 429.
- AC7: Todas las respuestas llevan cabeceras de seguridad (CSP, HSTS, nosniff) y los errores no exponen trazas internas.

## Riesgo

- Impacto: 5
- Probabilidad: 3

## Notas

Se prueba contra el servicio de referencia simulado (conectores en memoria). Con conectores reales (Postgres, AWS, Mailpit, Stripe, Jaeger...) las mismas pruebas corren contra el sistema real: ver docs/CONECTORES.md en qalidai-tests.
