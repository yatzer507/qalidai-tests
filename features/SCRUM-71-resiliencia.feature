# language: es
@SCRUM-71 @resilience
Característica: Resiliencia ante fallos de dependencias
  Historia técnica: una falla de la pasarela de pago, del correo o de la base de datos no duplica cobros ni deja
  al cliente sin respuesta. Los fallos se inyectan con el conector de fallos (memoria o Toxiproxy).
  Historia de Jira: SCRUM-71

  Antecedentes:
    Dado que el cliente "ana" inició sesión en la tienda

  @AC1 @happy @smoke @regression @critical-path @automated @error-guessing @risk-high
  Escenario: Un timeout de la pasarela se reintenta y se cobra una sola vez
    Dado que la pasarela de pago no responde a tiempo 1 vez
    Cuando el cliente compra 1 unidad de "camiseta" con la tarjeta "aprobada"
    Entonces la respuesta de la tienda tiene estado 201
    Y la pasarela registró un solo cobro para la orden

  @AC2 @unhappy @regression @critical-path @automated @state-transition @risk-high
  Escenario: Tras 3 fallos seguidos el circuito se abre y responde 503 de inmediato
    Dado que la pasarela de pago falló 3 veces seguidas
    Cuando el cliente compra 1 unidad de "camiseta" con la tarjeta "aprobada"
    Entonces la respuesta de la tienda tiene estado 503
    Y la respuesta de la tienda trae el error "circuito_abierto"

  @AC2 @happy @regression @critical-path @automated @boundary @risk-high
  Escenario: Con 2 fallos seguidos el circuito sigue cerrado
    Dado que la pasarela de pago falló 2 veces seguidas
    Cuando el cliente compra 1 unidad de "camiseta" con la tarjeta "aprobada"
    Entonces la respuesta de la tienda tiene estado 201

  @AC2 @happy @regression @critical-path @automated @state-transition @risk-high
  Escenario: Pasado el enfriamiento el circuito deja pasar la compra
    Dado que la pasarela de pago falló 3 veces seguidas
    Y que pasó el tiempo de enfriamiento del circuito
    Cuando el cliente compra 1 unidad de "camiseta" con la tarjeta "aprobada"
    Entonces la respuesta de la tienda tiene estado 201

  @AC3 @happy @regression @critical-path @automated @error-guessing @risk-high
  Escenario: Si falla el correo la orden se confirma y el correo queda pendiente
    Dado que el servidor de correo no responde
    Cuando el cliente compra 1 unidad de "camiseta" con la tarjeta "aprobada"
    Entonces la respuesta de la tienda tiene estado 201
    Y la orden queda en estado "pagada"
    Y hay 1 correo pendiente de reintento

  @AC3 @happy @regression @non-critical @automated @state-transition @risk-medium
  Escenario: Al recuperarse el correo el pendiente llega al cliente
    Dado que quedó un correo pendiente porque el servidor de correo no respondía
    Cuando se reintentan los correos pendientes
    Entonces el cliente "ana" recibe el correo de confirmación de la orden

  @AC4 @unhappy @regression @critical-path @automated @error-guessing @risk-high
  Escenario: Con la base de datos caída la API responde 503 con un mensaje amable
    Dado que la base de datos no está disponible
    Cuando consulto la lista de productos de la tienda
    Entonces la respuesta de la tienda tiene estado 503
    Y el error no expone trazas internas
