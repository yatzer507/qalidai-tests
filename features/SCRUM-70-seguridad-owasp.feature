# language: es
@SCRUM-70 @security
Característica: Seguridad OWASP de la API de la tienda
  Historia técnica: autorización por objeto y por función, asignación masiva, inyección, tokens, límite de
  intentos y cabeceras (OWASP Top 10:2025 y API Security Top 10). Pruebas activas solo contra ambientes propios.
  Historia de Jira: SCRUM-70

  Antecedentes:
    Dado que el cliente "ana" inició sesión en la tienda

  @AC1 @unhappy @regression @critical-path @automated @error-guessing @risk-high
  Escenario: Un cliente no puede ver la orden de otro cliente
    Dado que el cliente "bob" tiene una orden pagada
    Cuando "ana" consulta la orden de "bob"
    Entonces la respuesta de la tienda tiene estado 404
    Y la respuesta no revela datos de la orden

  @AC1 @unhappy @regression @critical-path @automated @error-guessing @risk-high
  Escenario: Un cliente no puede cancelar la orden de otro cliente
    Dado que el cliente "bob" tiene una orden pagada
    Cuando "ana" cancela la orden de "bob"
    Entonces la respuesta de la tienda tiene estado 404
    Y la orden de "bob" sigue en estado "pagada"

  @AC1 @happy @smoke @regression @critical-path @automated @use-case @risk-high
  Escenario: El dueño sí puede ver su propia orden
    Dado que el cliente "ana" tiene una orden pagada
    Cuando "ana" consulta la orden de "ana"
    Entonces la respuesta de la tienda tiene estado 200

  @AC2 @unhappy @regression @critical-path @automated @equivalence @risk-high
  Escenario: Un cliente recibe 403 en la lista de usuarios de administración
    Cuando "ana" consulta la lista de usuarios de administración
    Entonces la respuesta de la tienda tiene estado 403

  @AC2 @happy @smoke @regression @critical-path @automated @equivalence @risk-high
  Escenario: Un administrador sí puede ver la lista de usuarios
    Dado que el cliente "admin" también inició sesión en la tienda
    Cuando "admin" consulta la lista de usuarios de administración
    Entonces la respuesta de la tienda tiene estado 200

  @AC3 @unhappy @regression @critical-path @automated @error-guessing @risk-high
  Escenario: La API ignora precio, estado y rol enviados por el cliente
    Cuando el cliente compra 2 unidades de "camiseta" enviando precio, estado y rol manipulados
    Entonces la respuesta de la tienda tiene estado 201
    Y el total de la orden lo calcula el servidor con el precio del catálogo

  @AC3 @unhappy @regression @critical-path @automated @boundary @risk-high
  Esquema del escenario: Se rechaza una cantidad fuera de rango: <cantidad>
    Cuando el cliente compra <cantidad> unidades de "taza" con la tarjeta "aprobada"
    Entonces la respuesta de la tienda tiene estado 400
    Y la respuesta de la tienda trae el error "cantidad_invalida"

    Ejemplos:
      | cantidad |
      | 0        |
      | 11       |
      | -1       |

  @AC3 @happy @regression @critical-path @automated @boundary @risk-high
  Esquema del escenario: Se acepta la cantidad en el límite del rango: <cantidad>
    Cuando el cliente compra <cantidad> unidades de "taza" con la tarjeta "aprobada"
    Entonces la respuesta de la tienda tiene estado 201

    Ejemplos:
      | cantidad |
      | 1        |
      | 10       |

  @AC4 @unhappy @regression @critical-path @automated @error-guessing @risk-high
  Esquema del escenario: Una entrada maliciosa se guarda como texto y vuelve escapada: <entrada>
    Cuando el cliente compra con la nota "<entrada>"
    Entonces la respuesta de la tienda tiene estado 201
    Y la nota se guarda tal cual en la base de datos
    Y la respuesta devuelve la nota escapada

    Ejemplos:
      | entrada       |
      | inyeccion_sql |
      | xss_script    |
      | xss_imagen    |

  @AC5 @unhappy @regression @critical-path @automated @equivalence @risk-high
  Esquema del escenario: Un token inválido se rechaza: <token>
    Dado que tengo un token "<token>" del cliente
    Cuando consulto el perfil con ese token
    Entonces la respuesta de la tienda tiene estado 401

    Ejemplos:
      | token                |
      | alterado             |
      | vencido              |
      | sin_firma            |
      | de_la_sesion_cerrada |

  @AC6 @unhappy @regression @critical-path @automated @boundary @risk-high
  Esquema del escenario: Límite de intentos de inicio de sesión: intento <intento>
    Dado que el cliente "bob" falló <previos> veces la contraseña en el último minuto
    Cuando "bob" intenta iniciar sesión con una contraseña incorrecta
    Entonces la respuesta de la tienda tiene estado <estado>

    Ejemplos:
      | intento | previos | estado |
      | 5       | 4       | 401    |
      | 6       | 5       | 429    |

  @AC7 @happy @regression @critical-path @automated @checklist @risk-high
  Escenario: Las respuestas llevan las cabeceras de seguridad
    Cuando consulto la lista de productos de la tienda
    Entonces la respuesta trae las cabeceras de seguridad

  @AC7 @unhappy @regression @critical-path @automated @error-guessing @risk-high
  Escenario: Un error no expone trazas internas
    Cuando envío a la tienda un cuerpo que no es JSON
    Entonces la respuesta de la tienda tiene estado 400
    Y la respuesta trae las cabeceras de seguridad
    Y el error no expone trazas internas
