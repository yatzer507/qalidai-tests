# language: es
@SCRUM-10 @api
Característica: API de catálogo de productos
  Historia técnica: la API de productos responde con el contrato acordado
  para que la tienda y las apps móviles muestren el catálogo.
  Historia de Jira: SCRUM-10

  @AC1 @happy @smoke @regression @critical-path @automated @equivalence @risk-high
  Escenario: Listar productos con el contrato acordado
    Cuando consulto la lista de productos
    Entonces la respuesta tiene estado 200
    Y la lista cumple el contrato de productos

  @AC2 @happy @regression @non-critical @automated @equivalence @risk-medium
  Esquema del escenario: Respetar la paginación: página <pagina>
    Cuando consulto la página de productos "<pagina>"
    Entonces la respuesta tiene estado 200
    Y la paginación coincide con lo solicitado

    Ejemplos:
      | pagina     |
      | primera    |
      | intermedia |

  @AC2 @unhappy @regression @non-critical @automated @boundary @risk-medium
  Esquema del escenario: Paginación en los valores límite: <pagina>
    Cuando consulto la página de productos "<pagina>"
    Entonces la respuesta tiene estado 200
    Y la paginación coincide con lo solicitado

    Ejemplos:
      | pagina         |
      | un_elemento    |
      | fuera_de_rango |

  @AC3 @happy @regression @non-critical @automated @equivalence @risk-medium
  Esquema del escenario: Buscar productos por texto: <termino>
    Cuando busco productos con el término "<termino>"
    Entonces la respuesta tiene estado 200
    Y todos los resultados contienen el término buscado

    Ejemplos:
      | termino  |
      | telefono |
      | laptop   |

  @AC4 @unhappy @regression @non-critical @automated @boundary @risk-medium
  Escenario: Pedir un producto inexistente
    Cuando consulto un producto que no existe
    Entonces la respuesta tiene estado 404
    Y la respuesta trae un mensaje de error

  @AC5 @happy @smoke @regression @critical-path @automated @equivalence @risk-high
  Escenario: Obtener un token con credenciales válidas
    Cuando inicio sesión en la API como "valido"
    Entonces la respuesta tiene estado 200
    Y recibo un token de acceso

  @AC5 @unhappy @regression @critical-path @automated @equivalence @risk-high
  Escenario: Rechazar credenciales inválidas en la API
    Cuando inicio sesión en la API como "invalido"
    Entonces la respuesta tiene estado 400

  @AC6 @happy @regression @critical-path @automated @perf @k6 @checklist @risk-high
  Escenario: Mantener el p95 bajo carga
    Dado un perfil de carga de 20 usuarios virtuales durante 1 minuto
    Cuando se consulta el listado de productos de forma continua
    Entonces el p95 de respuesta es menor a 800 ms
    Y la tasa de error es menor a 1 %
