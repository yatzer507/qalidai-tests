# language: es
@SCRUM-72 @events
Característica: Eventos y colas de órdenes
  Historia técnica: los eventos de órdenes se publican con su contexto de traza y se procesan una sola vez,
  sin bloquear la cola. Corre contra la cola del conector activo (memoria o SQS).
  Historia de Jira: SCRUM-72

  Antecedentes:
    Dado que el cliente "ana" inició sesión en la tienda

  @AC1 @happy @smoke @regression @critical-path @automated @use-case @risk-high
  Escenario: Confirmar una orden publica el evento order.created
    Cuando el cliente compra 1 unidad de "camiseta" con la tarjeta "aprobada"
    Entonces se publicó el evento "order.created" con el id de la orden, el total y el traceparent

  @AC2 @unhappy @regression @critical-path @automated @error-guessing @risk-high
  Escenario: Un evento entregado dos veces se procesa una sola vez
    Dado que el cliente tiene una orden pagada
    Y que el evento de la orden se entregó dos veces
    Cuando se procesan los eventos pendientes
    Entonces la orden se procesó una sola vez

  @AC3 @unhappy @regression @critical-path @automated @error-guessing @risk-high
  Escenario: Un mensaje inválido va a la cola de mensajes muertos sin bloquear a los demás
    Dado que el cliente tiene una orden pagada
    Y que hay un mensaje inválido en la cola junto al evento de la orden
    Cuando se procesan los eventos pendientes
    Entonces el mensaje inválido está en la cola de mensajes muertos con 3 intentos
    Y la orden queda en estado "preparando"

  @AC3 @happy @regression @non-critical @automated @boundary @risk-medium
  Escenario: Un evento que falla 2 veces y luego funciona no va a la cola de mensajes muertos
    Dado que el cliente tiene una orden pagada
    Y que la base de datos falla 2 veces al procesar el evento
    Cuando se procesan los eventos pendientes
    Entonces la cola de mensajes muertos está vacía
    Y la orden queda en estado "preparando"

  @AC4 @happy @regression @critical-path @automated @state-transition @risk-high
  Escenario: La orden pasa a preparando dentro del tiempo límite
    Dado que el cliente tiene una orden pagada
    Cuando se procesan los eventos pendientes
    Entonces la orden llega al estado "preparando" dentro del tiempo límite

  @AC4 @unhappy @regression @non-critical @automated @state-transition @risk-medium
  Escenario: Antes de procesar los eventos la orden sigue pagada
    Cuando el cliente compra 1 unidad de "camiseta" con la tarjeta "aprobada"
    Entonces la orden queda en estado "pagada"
