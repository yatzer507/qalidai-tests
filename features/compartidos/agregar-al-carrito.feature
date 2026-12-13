# language: es
@SCRUM-7 @SCRUM-11
Característica: Agregar productos al carrito
  Funcionalidad reutilizada por varias historias: el carrito (SCRUM-7) y el detalle de producto (SCRUM-11).
  Cada bloque de Ejemplos indica qué criterio de qué historia cubre (@SCRUM-7.AC1, @SCRUM-11.AC2).

  @happy @smoke @regression @critical-path @automated @ui @equivalence @risk-high
  Esquema del escenario: Agregar un producto al carrito desde el <origen>
    Dado que el cliente inició sesión como "estandar"
    Cuando agrega el producto "<producto>" al carrito desde el <origen>
    Entonces el contador del carrito muestra 1
    Y el producto "<producto>" figura como agregado

    @SCRUM-7.AC1
    Ejemplos: Desde el catálogo
      | origen   | producto |
      | catálogo | mochila  |

    @SCRUM-11.AC2
    Ejemplos: Desde el detalle del producto
      | origen  | producto      |
      | detalle | luz_bicicleta |
