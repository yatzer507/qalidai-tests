# language: es
@SCRUM-145
Característica: App móvil nativa: inicio de sesión, registro y formularios
  Como cliente que usa la app móvil (Android o iOS) quiero iniciar sesión, registrarme y completar
  formularios con validaciones claras, para usar la app sin errores ni pérdida de datos.
  Historia de Jira: SCRUM-145. Los escenarios @native los ejecuta WebdriverIO con Appium (native/).

  @AC1 @happy @smoke @regression @critical-path @automated @native @use-case @risk-high
  Escenario: Iniciar sesión en la app con credenciales válidas
    Dado que el cliente abre el inicio de sesión de la app
    Cuando inicia sesión en la app como "estandar"
    Entonces la app confirma con el mensaje "inicioCorrecto"

  @AC2 @unhappy @regression @critical-path @automated @native @equivalence @risk-high
  Escenario: Rechazar un correo con formato inválido en la app
    Dado que el cliente abre el inicio de sesión de la app
    Cuando inicia sesión en la app como "correo_invalido"
    Entonces la app muestra la validación "correoInvalido"

  @AC3 @unhappy @regression @critical-path @automated @native @boundary @risk-high
  Escenario: Rechazar una clave de 7 caracteres en la app
    Dado que el cliente abre el inicio de sesión de la app
    Cuando inicia sesión en la app como "clave_7_caracteres"
    Entonces la app muestra la validación "claveCorta"

  @AC3 @happy @regression @critical-path @automated @native @boundary @risk-high
  Escenario: Aceptar una clave de exactamente 8 caracteres en la app
    Dado que el cliente abre el inicio de sesión de la app
    Cuando inicia sesión en la app como "clave_8_caracteres"
    Entonces la app confirma con el mensaje "inicioCorrecto"

  @AC4 @unhappy @regression @non-critical @automated @native @equivalence @risk-medium
  Escenario: El registro en la app rechaza claves que no coinciden
    Dado que el cliente abre el registro de la app
    Cuando se registra en la app como "estandar" repitiendo otra clave
    Entonces la app muestra la validación "clavesDistintas"

  @AC5 @happy @regression @non-critical @automated @native @state-transition @risk-medium
  Escenario: Conservar lo escrito al pasar la app a segundo plano
    Dado que el cliente escribe "Prueba de formulario" en el formulario de la app
    Cuando la app pasa a segundo plano y vuelve
    Entonces el formulario de la app sigue mostrando "Prueba de formulario"
