# language: es
@SCRUM-40 @api
Característica: API de carritos de compra
  Historia técnica: la API de carritos responde con el contrato acordado y con totales
  consistentes para que el checkout cobre el monto correcto.
  Historia de Jira: SCRUM-40

  @AC1 @happy @smoke @regression @critical-path @automated @equivalence @risk-high
  Escenario: Listar carritos con el contrato acordado
    Cuando consulto la lista de carritos
    Entonces la respuesta tiene estado 200
    Y la lista cumple el contrato de carritos

  @AC2 @happy @regression @critical-path @automated @decision-table @risk-high
  Escenario: Los totales de un carrito existente son consistentes
    Cuando consulto el carrito "existente"
    Entonces la respuesta tiene estado 200
    Y los totales del carrito son consistentes

  @AC3 @unhappy @regression @non-critical @automated @boundary @risk-medium
  Escenario: Pedir un carrito que no existe
    Cuando consulto el carrito "inexistente"
    Entonces la respuesta tiene estado 404
    Y la respuesta trae un mensaje de error

  @AC3 @unhappy @regression @non-critical @automated @error-guessing @risk-medium
  Escenario: Pedir un carrito con un id no numérico
    Cuando consulto el carrito "no_numerico"
    Entonces la respuesta es un error del cliente
    Y la respuesta trae un mensaje de error

  @AC4 @happy @regression @non-critical @automated @equivalence @risk-medium
  Escenario: Listar los carritos de un usuario que tiene carritos
    Dado que elijo un usuario con carritos
    Cuando consulto los carritos del usuario
    Entonces la respuesta tiene estado 200
    Y todos los carritos son del usuario elegido

  @AC4 @happy @regression @non-critical @automated @boundary @risk-medium
  Escenario: Un usuario sin carritos recibe una lista vacía
    Dado que elijo un usuario sin carritos
    Cuando consulto los carritos del usuario
    Entonces la respuesta tiene estado 200
    Y la lista de carritos está vacía

  @AC5 @happy @smoke @regression @critical-path @automated @equivalence @risk-high
  Escenario: Crear un carrito con productos válidos
    Dado que preparo el carrito nuevo "valido"
    Cuando creo el carrito
    Entonces la respuesta tiene estado 201
    Y el carrito creado conserva los productos pedidos
    Y los totales del carrito son consistentes

  @AC5 @unhappy @regression @critical-path @automated @equivalence @risk-high
  Escenario: Rechazar un carrito sin usuario
    Dado que preparo el carrito nuevo "sin_usuario"
    Cuando creo el carrito
    Entonces la respuesta tiene estado 400
    Y la respuesta trae un mensaje de error

  @AC6 @happy @regression @critical-path @automated @perf @k6 @checklist @risk-high
  Escenario: Mantener el p95 del detalle de carrito bajo carga
    Dado un perfil de carga de 20 usuarios virtuales durante 1 minuto
    Cuando se consulta el detalle de carritos de forma continua
    Entonces el p95 de respuesta es menor a 800 ms
    Y la tasa de error es menor a 1 %
