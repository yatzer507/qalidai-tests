# language: es
@SCRUM-76
Característica: Accesibilidad avanzada WCAG 2.2
  Historia técnica: iniciar sesión solo con teclado, orden de foco lógico y escaneo WCAG 2.2 AA con axe-core.
  El checklist manual con lector de pantalla lo propone el agente agt-exe-ui-a11y.
  Historia de Jira: SCRUM-76

  Antecedentes:
    Dado que el cliente está en la página de inicio de sesión

  @AC1 @happy @smoke @regression @critical-path @automated @ui @a11y @use-case @risk-medium
  Escenario: Iniciar sesión usando solo el teclado
    Cuando inicia sesión con el teclado como "estandar"
    Entonces ve el catálogo de productos

  @AC1 @unhappy @regression @critical-path @automated @ui @a11y @error-guessing @risk-medium
  Escenario: Con el teclado y una contraseña incorrecta se muestra el error
    Cuando inicia sesión con el teclado como "clave_incorrecta"
    Entonces ve el texto "login.credencialesInvalidas"
    Y permanece en la página de inicio de sesión

  @AC2 @happy @regression @critical-path @automated @a11y @state-transition @risk-medium
  Escenario: El foco sigue el orden usuario, contraseña y botón
    Cuando recorre el formulario de inicio de sesión con Tab
    Entonces el foco pasa por usuario, contraseña y botón en ese orden

  @AC3 @happy @regression @critical-path @automated @a11y @checklist @risk-medium
  Escenario: La pantalla de inicio de sesión cumple WCAG 2.2 AA
    Cuando reviso la página con las reglas de WCAG 2.2 AA
    Entonces la página no tiene violaciones de accesibilidad críticas ni serias
