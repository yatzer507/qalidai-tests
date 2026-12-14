# language: es
@SCRUM-74 @observability
Característica: Trazas, logs y alertas
  Historia técnica: cada orden se sigue de punta a punta con el traceparent (W3C Trace Context), los logs son
  JSON sin datos personales y la alerta de errores se dispara solo al superar el umbral. Lee la telemetría del
  conector activo (memoria, o Jaeger/Tempo y CloudWatch/Loki).
  Historia de Jira: SCRUM-74

  Antecedentes:
    Dado que el cliente "ana" inició sesión en la tienda

  @AC1 @happy @smoke @regression @critical-path @automated @use-case @risk-medium
  Escenario: Una orden deja una traza con API, base de datos, pago y cola bajo el mismo trace id
    Cuando el cliente compra 1 unidad de "camiseta" con la tarjeta "aprobada"
    Entonces la traza de la orden tiene pasos de "api, db, pagos, cola" con el trace id enviado

  @AC1 @unhappy @regression @non-critical @automated @error-guessing @risk-low
  Escenario: Un traceparent mal formado no se propaga y se crea una traza nueva
    Cuando consulto la lista de productos de la tienda con el traceparent "mal_formado"
    Entonces la respuesta trae un traceparent válido con un trace id nuevo

  @AC2 @happy @regression @critical-path @automated @checklist @risk-medium
  Escenario: Los logs son JSON con nivel, trace id y evento
    Cuando el cliente compra 1 unidad de "camiseta" con la tarjeta "aprobada"
    Entonces cada línea de log es JSON con nivel, evento y trace id

  @AC2 @unhappy @regression @critical-path @automated @checklist @risk-medium
  Escenario: Los logs no contienen datos personales
    Cuando el cliente compra 1 unidad de "camiseta" con la tarjeta "rechazada"
    Entonces los logs no contienen el correo, la contraseña ni el número de tarjeta del cliente

  @AC3 @unhappy @regression @critical-path @automated @error-guessing @risk-medium
  Escenario: Un pago fallido queda registrado con nivel error y el trace id de la orden
    Cuando el cliente compra 1 unidad de "camiseta" con la tarjeta "rechazada"
    Entonces hay un log de nivel error "payment.failed" con el trace id enviado

  @AC4 @happy @regression @critical-path @automated @boundary @risk-medium
  Esquema del escenario: Alerta de tasa de errores con <errores> errores en 100 peticiones
    Dado que en la ventana hubo 100 peticiones con <errores> errores del servidor
    Cuando evalúo la regla de alerta de tasa de errores
    Entonces la alerta <resultado>

    Ejemplos:
      | errores | resultado     |
      | 5       | no se dispara |
      | 6       | se dispara    |
      | 0       | no se dispara |
