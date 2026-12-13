# SCRUM-6: Inicio de sesión de clientes

## Historia

Como cliente registrado quiero iniciar sesión con mi usuario y contraseña para acceder al catálogo y comprar.

## Criterios de aceptación

- AC1: Con usuario y contraseña válidos, el cliente entra y ve el catálogo de productos.
- AC2: Con contraseña incorrecta, se muestra el mensaje "Username and password do not match any user in this service" y no se entra.
- AC3: Un usuario bloqueado ve el mensaje "Sorry, this user has been locked out." y no entra.
- AC4: Si el usuario o la contraseña están vacíos, se indica cuál campo es obligatorio.
- AC5: Al cerrar sesión desde el menú, el cliente vuelve a la pantalla de inicio de sesión y no puede volver al catálogo con el botón atrás.
- AC6: La pantalla de inicio de sesión cumple WCAG 2.1 AA (sin violaciones críticas o serias de axe).
- AC7: La pantalla de inicio de sesión no cambia visualmente sin aprobación (comparación visual).

## Riesgo

- Impacto: 5
- Probabilidad: 3

## Notas

Es la puerta de entrada al flujo de compra: camino crítico. Usuarios de prueba por ambiente en datos externos, nunca en el código.
