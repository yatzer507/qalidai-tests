# language: es
@SCRUM-7
Característica: Carrito de compras
  Como cliente quiero agregar y quitar productos del carrito
  para decidir qué voy a comprar.
  Historia de Jira: SCRUM-7

  Antecedentes:
    Dado que el cliente inició sesión como "estandar"

  @AC1 @happy @smoke @regression @critical-path @automated @ui @risk-high
  Escenario: Agregar un producto desde el catálogo
    Cuando agrega el producto "mochila" al carrito
    Entonces el contador del carrito muestra 1
    Y el botón del producto "mochila" cambia a "Remove"

  @AC2 @happy @regression @critical-path @automated @ui @risk-high
  Escenario: Quitar un producto del carrito
    Dado que agregó los productos "mochila, luz_bicicleta" al carrito
    Y que abre el carrito
    Cuando quita el producto "mochila" desde el carrito
    Entonces el contador del carrito muestra 1
    Y el carrito contiene solo los productos "luz_bicicleta"

  @AC3 @happy @regression @non-critical @automated @ui @risk-medium
  Escenario: Ver nombre, cantidad y precio de cada producto
    Dado que agregó los productos "mochila, camiseta_bolt" al carrito
    Cuando abre el carrito
    Entonces cada producto del carrito muestra nombre, cantidad y precio

  @AC4 @happy @regression @non-critical @automated @ui @risk-medium
  Escenario: El carrito se mantiene al navegar
    Dado que agregó los productos "mochila" al carrito
    Cuando pasa por el detalle del producto "luz_bicicleta" y luego abre el carrito
    Entonces el carrito contiene solo los productos "mochila"

  @AC5 @unhappy @regression @non-critical @automated @ui @risk-medium
  Escenario: Sin productos no se muestra contador
    Dado que agregó los productos "mochila" al carrito
    Cuando quita el producto "mochila" desde el catálogo
    Entonces no se muestra el contador del carrito
