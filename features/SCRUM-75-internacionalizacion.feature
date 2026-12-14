# language: es
@SCRUM-75 @i18n
Característica: Internacionalización de la tienda
  Historia técnica: montos, fechas, nombres, orden alfabético y correos en el idioma y formato del cliente.
  Historia de Jira: SCRUM-75

  @AC1 @happy @smoke @regression @critical-path @automated @equivalence @risk-medium
  Esquema del escenario: El total del recibo usa el formato regional de <cliente>
    Dado que el cliente "<cliente>" inició sesión en la tienda
    Y que el cliente tiene una orden pagada de 10 unidades de "reloj"
    Cuando consulto el recibo de la orden
    Entonces el total del recibo es el formato esperado para "<locale>"

    Ejemplos:
      | cliente | locale |
      | ana     | es-PA  |
      | bob     | en-US  |

  @AC2 @happy @regression @critical-path @automated @equivalence @risk-medium
  Esquema del escenario: La fecha del recibo está en la zona horaria de <cliente>
    Dado que el cliente "<cliente>" inició sesión en la tienda
    Y que el cliente tiene una orden pagada en la fecha de prueba
    Cuando consulto el recibo de la orden
    Entonces la fecha del recibo es la esperada para "<cliente>"

    Ejemplos:
      | cliente |
      | ana     |
      | bob     |
      | lucia   |

  @AC3 @happy @regression @non-critical @automated @equivalence @risk-low
  Esquema del escenario: Un nombre con caracteres especiales se guarda sin alterar: <nombre>
    Cuando registro un cliente con el nombre "<nombre>"
    Entonces el perfil devuelve el nombre sin alterar
    Y la base de datos guarda el nombre sin alterar

    Ejemplos:
      | nombre           |
      | nombre_tildes    |
      | nombre_emoji     |
      | nombre_compuesto |

  @AC4 @happy @regression @non-critical @automated @boundary @risk-low
  Escenario: Ordenar por nombre respeta acentos y la Ñ
    Cuando consulto los productos ordenados por nombre en "es"
    Entonces los productos vienen en el orden alfabético esperado

  @AC5 @happy @regression @non-critical @automated @equivalence @risk-low
  Esquema del escenario: El correo de confirmación llega en el idioma de <cliente>
    Dado que el cliente "<cliente>" inició sesión en la tienda
    Cuando el cliente compra 1 unidad de "camiseta" con la tarjeta "aprobada"
    Entonces el correo de confirmación está en "<idioma>" y sin textos sin traducir

    Ejemplos:
      | cliente | idioma |
      | ana     | es     |
      | bob     | en     |

  @AC5 @unhappy @regression @non-critical @automated @error-guessing @risk-low
  Escenario: Un cliente con un idioma sin traducción recibe el correo en español
    Dado que el cliente "joao" inició sesión en la tienda
    Cuando el cliente compra 1 unidad de "camiseta" con la tarjeta "aprobada"
    Entonces el correo de confirmación está en "es" y sin textos sin traducir
