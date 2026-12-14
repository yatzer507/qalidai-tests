# language: es
@SCRUM-73 @email @payments
Característica: Correos de confirmación y pagos
  Historia técnica: confirmación por correo, código de verificación, tarjetas de prueba, reembolsos y webhooks.
  Corre contra el buzón (memoria o Mailpit) y la pasarela (memoria o Stripe en modo test) del ambiente.
  Historia de Jira: SCRUM-73

  Antecedentes:
    Dado que el cliente "ana" inició sesión en la tienda

  @AC1 @happy @smoke @regression @critical-path @automated @use-case @risk-high
  Escenario: El cliente recibe la confirmación con número, total y seguimiento, sin datos de tarjeta
    Cuando el cliente compra 2 unidades de "camiseta" con la tarjeta "aprobada"
    Entonces el cliente "ana" recibe el correo de confirmación de la orden
    Y el correo no contiene el número de la tarjeta

  @AC2 @happy @regression @critical-path @automated @boundary @risk-high
  Escenario: El código de verificación funciona justo antes de vencer
    Dado que "ana" pidió un código de verificación hace 299 segundos
    Cuando "ana" usa el código de verificación
    Entonces la respuesta de la tienda tiene estado 200

  @AC2 @unhappy @regression @critical-path @automated @boundary @risk-high
  Escenario: El código de verificación vencido se rechaza
    Dado que "ana" pidió un código de verificación hace 301 segundos
    Cuando "ana" usa el código de verificación
    Entonces la respuesta de la tienda tiene estado 400

  @AC2 @unhappy @regression @critical-path @automated @state-transition @risk-high
  Escenario: El código de verificación no se puede usar dos veces
    Dado que "ana" ya usó su código de verificación
    Cuando "ana" usa el código de verificación
    Entonces la respuesta de la tienda tiene estado 400

  @AC3 @happy @regression @critical-path @automated @decision-table @risk-high
  Esquema del escenario: Resultado del pago con la tarjeta <tarjeta>
    Cuando el cliente compra 1 unidad de "camiseta" con la tarjeta "<tarjeta>"
    Entonces la respuesta de la tienda tiene estado 201
    Y la orden queda en estado "<estado>"

    Ejemplos:
      | tarjeta      | estado                  |
      | aprobada     | pagada                  |
      | requiere_3ds | pendiente_autenticacion |

  @AC3 @unhappy @regression @critical-path @automated @decision-table @risk-high
  Esquema del escenario: Pago rechazado con la tarjeta <tarjeta>
    Cuando el cliente compra 1 unidad de "camiseta" con la tarjeta "<tarjeta>"
    Entonces la respuesta de la tienda tiene estado 402
    Y la respuesta de la tienda trae el error "<error>"
    Y no quedó ninguna orden nueva del cliente en la base de datos

    Ejemplos:
      | tarjeta    | error                |
      | rechazada  | tarjeta_rechazada    |
      | sin_fondos | fondos_insuficientes |

  @AC4 @happy @regression @critical-path @automated @boundary @risk-high
  Esquema del escenario: Reembolso válido: <caso>
    Dado que el cliente tiene una orden pagada de 2 unidades de "camiseta"
    Cuando administración reembolsa <monto> de la orden
    Entonces la respuesta de la tienda tiene estado 200

    Ejemplos:
      | caso                 | monto |
      | parcial              | 10    |
      | total exacto         | 31.98 |
      | mínimo de un centavo | 0.01  |

  @AC4 @unhappy @regression @critical-path @automated @boundary @risk-high
  Escenario: No se puede reembolsar más de lo cobrado
    Dado que el cliente tiene una orden pagada de 2 unidades de "camiseta"
    Cuando administración reembolsa 31.99 de la orden
    Entonces la respuesta de la tienda tiene estado 400
    Y la respuesta de la tienda trae el error "reembolso_invalido"

  @AC5 @unhappy @regression @critical-path @automated @error-guessing @risk-high
  Escenario: Un webhook de pago con firma inválida se rechaza
    Dado que el cliente tiene una orden pendiente de autenticación 3DS
    Cuando llega el webhook de pago aprobado con una firma inválida
    Entonces la respuesta de la tienda tiene estado 401
    Y la orden queda en estado "pendiente_autenticacion"

  @AC5 @happy @regression @critical-path @automated @state-transition @risk-high
  Escenario: Un webhook repetido no cambia la orden dos veces
    Dado que el cliente tiene una orden pendiente de autenticación 3DS
    Y que llegó el webhook de pago aprobado con una firma válida
    Cuando llega otra vez el mismo webhook
    Entonces la orden queda en estado "pagada"
    Y el webhook se procesó una sola vez
