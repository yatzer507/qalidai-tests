# language: es
@SCRUM-68 @db
Característica: Integridad y consistencia de la base de datos
  Historia técnica: la base de datos guarda órdenes completas y coherentes aunque haya fallos o compras
  simultáneas. Corre contra la base del conector activo (memoria por defecto, Postgres con QA_CONNECTOR_DB).
  Historia de Jira: SCRUM-68

  Antecedentes:
    Dado que el cliente "ana" inició sesión en la tienda

  @AC1 @happy @smoke @regression @critical-path @automated @use-case @risk-high
  Escenario: La orden confirmada por la API queda igual en la base de datos
    Cuando el cliente compra 2 unidades de "camiseta" con la tarjeta "aprobada"
    Entonces la respuesta de la tienda tiene estado 201
    Y la orden guardada en la base de datos coincide con la respuesta de la API

  @AC2 @unhappy @regression @critical-path @automated @equivalence @risk-high
  Esquema del escenario: La base de datos rechaza un registro inválido: <caso>
    Cuando intento guardar en la base de datos el registro "<caso>"
    Entonces la base de datos lo rechaza por la restricción "<restriccion>"

    Ejemplos:
      | caso                 | restriccion |
      | correo_duplicado     | unique      |
      | producto_inexistente | foreign_key |
      | cantidad_cero        | check       |
      | nombre_vacio         | not_null    |

  @AC2 @happy @regression @non-critical @automated @boundary @risk-medium
  Escenario: La base de datos acepta una línea con la cantidad mínima de 1
    Cuando intento guardar en la base de datos el registro "cantidad_minima"
    Entonces la base de datos lo acepta

  @AC3 @unhappy @regression @critical-path @automated @state-transition @risk-high
  Escenario: Si la pasarela de pago falla durante la orden no queda nada a medias
    Dado que la pasarela de pago está caída
    Cuando el cliente compra 1 unidad de "taza" con la tarjeta "aprobada"
    Entonces la respuesta de la tienda tiene estado 503
    Y no quedó ninguna orden nueva del cliente en la base de datos
    Y el stock de "taza" no cambió

  @AC4 @unhappy @regression @critical-path @automated @boundary @risk-high
  Escenario: Dos compras simultáneas de la última unidad confirman solo una
    Dado que el cliente "bob" también inició sesión en la tienda
    Cuando "ana" y "bob" compran a la vez la última unidad de "ultima_unidad"
    Entonces solo una de las dos compras se confirma y la otra responde 409
    Y el stock de "ultima_unidad" queda en 0

  @AC5 @happy @regression @critical-path @automated @state-transition @risk-high
  Escenario: Revertir y volver a aplicar la última migración conserva las órdenes
    Dado que el cliente tiene una orden pagada
    Cuando revierto la última migración y la vuelvo a aplicar
    Entonces las órdenes existentes siguen iguales
    Y la columna "tracking_code" existe en la tabla "orders"

  @AC5 @happy @regression @non-critical @automated @boundary @risk-medium
  Escenario: Aplicar las migraciones dos veces no cambia nada
    Cuando aplico otra vez las migraciones pendientes
    Entonces no se aplica ninguna migración nueva

  @AC6 @happy @regression @critical-path @automated @use-case @risk-high
  Escenario: Restaurar un respaldo deja exactamente las órdenes del momento del respaldo
    Dado que el cliente tiene una orden pagada
    Y que tomo un respaldo de la base de datos
    Y que el cliente compra otra orden después del respaldo
    Cuando restauro el respaldo
    Entonces la base de datos tiene solo las órdenes que había al tomar el respaldo

  @AC7 @happy @regression @critical-path @automated @checklist @risk-high
  Escenario: La contraseña se guarda con hash y de la tarjeta solo los últimos 4 dígitos
    Dado que el cliente tiene una orden pagada
    Cuando reviso los datos sensibles guardados en la base de datos
    Entonces la contraseña del cliente no está en texto plano
    Y el número completo de la tarjeta no aparece en ninguna tabla
    Y la orden guarda solo los últimos 4 dígitos de la tarjeta
