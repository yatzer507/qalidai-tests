# SCRUM-58: [Técnica] Seguridad básica de autenticación

## Historia

Como responsable de la tienda quiero que la autenticación rechace accesos sin credenciales válidas y no revele información, para proteger las cuentas de los clientes.

## Criterios de aceptación

- AC1: Consultar el usuario actual de la API (GET /auth/me) sin token responde 401 con el mensaje "Access Token is required" y sin datos de usuario.
- AC2: Consultar el usuario actual con un token mal formado responde 401 y no devuelve datos de usuario.
- AC3: Iniciar sesión en la API con una contraseña incorrecta o con un usuario inexistente responde 400 con el mismo mensaje "Invalid credentials" (no revela si el usuario existe).
- AC4: Con un token válido, el usuario actual que devuelve la API es el mismo que inició sesión.
- AC5: En la tienda web, abrir el catálogo directamente sin haber iniciado sesión lleva a la pantalla de inicio de sesión con un mensaje que pide iniciar sesión.

## Riesgo

- Impacto: 5
- Probabilidad: 3

## Notas

Pruebas de API con Playwright (request) y de UI. El análisis pasivo con OWASP ZAP (baseline) corre aparte en el CI como informe; no es un criterio de esta historia.
