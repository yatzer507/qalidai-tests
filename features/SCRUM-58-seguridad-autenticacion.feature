# language: es
@SCRUM-58
Característica: Seguridad básica de autenticación
  Como responsable de la tienda quiero que la autenticación rechace accesos sin credenciales válidas
  y no revele información, para proteger las cuentas de los clientes.
  Historia de Jira: SCRUM-58

  @AC1 @unhappy @smoke @regression @critical-path @automated @security @error-guessing @risk-high
  Escenario: Consultar el usuario actual sin token se rechaza
    Cuando consulto el usuario actual de la API sin token
    Entonces la respuesta tiene estado 401
    Y el error de autenticación dice "sinToken"
    Y la respuesta no trae datos de usuario

  @AC2 @unhappy @regression @critical-path @automated @security @equivalence @risk-high
  Escenario: Un token mal formado se rechaza
    Cuando consulto el usuario actual de la API con el token "mal_formado"
    Entonces la respuesta tiene estado 401
    Y la respuesta no trae datos de usuario

  @AC3 @unhappy @regression @critical-path @automated @security @equivalence @risk-high
  Esquema del escenario: El inicio de sesión fallido no revela si el usuario existe (<caso>)
    Cuando inicio sesión en la API como "<credenciales>"
    Entonces la respuesta tiene estado 400
    Y el error de autenticación dice "credencialesInvalidas"

    Ejemplos:
      | caso                 | credenciales     |
      | contraseña incorrecta | clave_incorrecta |
      | usuario inexistente  | invalido         |

  @AC4 @happy @smoke @regression @critical-path @automated @security @use-case @risk-high
  Escenario: Con un token válido la API devuelve al mismo usuario
    Dado que inicié sesión en la API como "valido"
    Cuando consulto el usuario actual de la API con mi token
    Entonces la respuesta tiene estado 200
    Y el usuario actual es el que inició sesión

  @AC5 @unhappy @regression @critical-path @automated @security @state-transition @risk-high
  Escenario: Abrir el catálogo sin sesión lleva al inicio de sesión
    Cuando abre el catálogo directamente sin iniciar sesión
    Entonces permanece en la página de inicio de sesión
    Y ve el texto "login.sesionRequerida"
