# SCRUM-76: [Técnica] Accesibilidad avanzada WCAG 2.2

## Historia

Como cliente que usa teclado o lector de pantalla quiero iniciar sesión sin ratón y con un orden de foco lógico, para usar la tienda en igualdad de condiciones.

## Criterios de aceptación

- AC1: Se puede iniciar sesión usando solo el teclado (Tab y Enter).
- AC2: El foco en el inicio de sesión sigue el orden lógico: usuario, contraseña y botón.
- AC3: La pantalla de inicio de sesión no tiene violaciones críticas ni serias de WCAG 2.2 AA.

## Riesgo

- Impacto: 4
- Probabilidad: 2

## Notas

Pruebas de UI en la tienda web (saucedemo) con teclado y axe-core (etiquetas wcag22aa). El checklist manual con lector de pantalla lo propone el agente qa-a11y-tester.
