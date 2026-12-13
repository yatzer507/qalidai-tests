# language: es
@SCRUM-11
Característica: Detalle de producto
  Como cliente quiero ver el detalle de un producto y agregarlo al carrito desde ahí
  para decidir mi compra con toda la información.
  Historia de Jira: SCRUM-11
  (AC2, agregar desde el detalle, está en features/compartidos/agregar-al-carrito.feature)

  Antecedentes:
    Dado que el cliente inició sesión como "estandar"

  @AC1 @happy @regression @non-critical @automated @ui @equivalence @risk-low
  Escenario: Ver nombre, precio y descripción del producto
    Cuando abre el detalle del producto "chaqueta"
    Entonces ve el nombre, el precio y la descripción del producto "chaqueta"

  @AC3 @happy @regression @non-critical @automated @ui @state-transition @risk-low
  Escenario: Volver al catálogo conserva el carrito
    Dado que agregó los productos "mochila" al carrito
    Y que abre el detalle del producto "luz_bicicleta"
    Cuando vuelve al catálogo
    Entonces ve el catálogo de productos
    Y el contador del carrito muestra 1

  @AC4 @unhappy @regression @non-critical @automated @ui @boundary @risk-low
  Escenario: Abrir un producto que no existe
    Cuando abre el detalle de un producto inexistente
    Entonces ve el texto "catalogo.productoNoEncontrado"
