# language: es
@SCRUM-69 @contract
Característica: Contratos de API con OpenAPI y consumidor
  Historia técnica: la API cumple el contrato publicado (contracts/openapi/tienda-ref.json) y los cambios que
  rompen se detectan antes de desplegar. Las expectativas de la tienda web están en contracts/consumers/.
  Historia de Jira: SCRUM-69

  @AC1 @happy @smoke @regression @critical-path @automated @equivalence @risk-high
  Esquema del escenario: La respuesta de <operacion> cumple la especificación OpenAPI
    Dado que el cliente "ana" inició sesión en la tienda
    Cuando llamo a la operación "<operacion>" de la tienda
    Entonces la respuesta cumple la especificación OpenAPI de la operación

    Ejemplos:
      | operacion        |
      | listar_productos |
      | crear_orden      |
      | consultar_orden  |

  @AC1 @happy @regression @non-critical @automated @boundary @risk-medium
  Escenario: Una orden con la cantidad máxima permitida cumple el contrato
    Dado que el cliente "ana" inició sesión en la tienda
    Cuando llamo a la operación "crear_orden_cantidad_maxima" de la tienda
    Entonces la respuesta cumple la especificación OpenAPI de la operación

  @AC1 @unhappy @regression @critical-path @automated @error-guessing @risk-high
  Esquema del escenario: El error de <operacion> también cumple la especificación
    Dado que el cliente "ana" inició sesión en la tienda
    Cuando llamo a la operación "<operacion>" de la tienda
    Entonces la respuesta cumple la especificación OpenAPI de la operación

    Ejemplos:
      | operacion                   |
      | consultar_orden_inexistente |
      | crear_orden_sin_sesion      |
      | crear_orden_cantidad_cero   |

  @AC2 @unhappy @regression @critical-path @automated @decision-table @risk-high
  Esquema del escenario: Un cambio que rompe el contrato se detecta: <cambio>
    Dado que parto de la especificación publicada de la tienda
    Cuando comparo con una versión que aplica el cambio "<cambio>"
    Entonces el cambio se marca como cambio que rompe

    Ejemplos:
      | cambio                   |
      | quitar_campo_respuesta   |
      | cambiar_tipo_campo       |
      | parametro_obligatorio    |
      | quitar_ruta              |
      | campo_obligatorio_cuerpo |

  @AC2 @happy @regression @non-critical @automated @decision-table @risk-medium
  Escenario: Agregar un campo opcional a la respuesta no rompe el contrato
    Dado que parto de la especificación publicada de la tienda
    Cuando comparo con una versión que aplica el cambio "campo_opcional_respuesta"
    Entonces el cambio no rompe el contrato

  @AC3 @happy @smoke @regression @critical-path @automated @use-case @risk-high
  Escenario: El proveedor cumple todas las interacciones que espera la tienda web
    Dado que cargo el contrato del consumidor "tienda-web"
    Cuando verifico cada interacción del contrato contra el proveedor
    Entonces todas las interacciones del contrato se cumplen

  @AC3 @unhappy @regression @non-critical @automated @error-guessing @risk-medium
  Escenario: Una interacción que el proveedor no cumple se reporta como fallida
    Dado que cargo el contrato del consumidor "ejemplo-roto"
    Cuando verifico cada interacción del contrato contra el proveedor
    Entonces el contrato reporta la interacción "orden con campo que el proveedor no envía" como fallida
