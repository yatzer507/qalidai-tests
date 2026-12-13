# language: es
@SCRUM-6
Característica: Inicio de sesión de clientes
  Como cliente registrado quiero iniciar sesión con mi usuario y contraseña
  para acceder al catálogo y comprar.
  Historia de Jira: SCRUM-6

  Antecedentes:
    Dado que el cliente está en la página de inicio de sesión

  @AC1 @happy @smoke @regression @critical-path @automated @ui @use-case @risk-high
  Escenario: Iniciar sesión con credenciales válidas
    Cuando inicia sesión como "estandar"
    Entonces ve el catálogo de productos

  @AC2 @unhappy @regression @critical-path @automated @ui @equivalence @risk-high
  Escenario: Rechazar una contraseña incorrecta
    Cuando inicia sesión como "clave_incorrecta"
    Entonces ve el texto "login.credencialesInvalidas"
    Y permanece en la página de inicio de sesión

  @AC2 @unhappy @regression @critical-path @automated @ui @error-guessing @risk-high
  Escenario: El usuario distingue mayúsculas y minúsculas
    Cuando inicia sesión como "mayusculas"
    Entonces ve el texto "login.credencialesInvalidas"
    Y permanece en la página de inicio de sesión

  @AC3 @unhappy @regression @critical-path @automated @ui @equivalence @risk-high
  Escenario: Impedir el acceso a un usuario bloqueado
    Cuando inicia sesión como "bloqueado"
    Entonces ve el texto "login.usuarioBloqueado"
    Y permanece en la página de inicio de sesión

  @AC4 @unhappy @regression @non-critical @automated @ui @boundary @risk-medium
  Esquema del escenario: Indicar el campo obligatorio vacío: <caso>
    Cuando inicia sesión como "<usuario>"
    Entonces ve el texto "<mensaje>"
    Y permanece en la página de inicio de sesión

    Ejemplos:
      | caso        | usuario     | mensaje                 |
      | sin usuario | sin_usuario | login.usuarioRequerido  |
      | sin clave   | sin_clave   | login.claveRequerida    |

  @AC5 @happy @regression @critical-path @automated @ui @state-transition @risk-high
  Escenario: Cerrar sesión y no volver al catálogo con el botón atrás
    Dado que inicia sesión como "estandar"
    Cuando cierra sesión desde el menú e intenta volver con el botón atrás
    Entonces permanece en la página de inicio de sesión

  @AC6 @happy @regression @non-critical @automated @a11y @checklist @risk-medium
  Escenario: La página de inicio de sesión cumple WCAG 2.1 AA
    Entonces la página no tiene violaciones de accesibilidad críticas ni serias

  @AC7 @happy @regression @non-critical @automated @visual @checklist @risk-medium
  Escenario: La página de inicio de sesión mantiene su diseño aprobado
    Entonces la página coincide con la línea base visual "login"
