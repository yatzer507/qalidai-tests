# language: es
@SCRUM-8
Característica: Checkout y confirmación de la orden
  Como cliente quiero completar mis datos y confirmar la compra
  para recibir mi pedido.
  Historia de Jira: SCRUM-8

  Antecedentes:
    Dado que el cliente inició sesión como "estandar"
    Y que agregó los productos "mochila, luz_bicicleta" al carrito
    Y que abre el checkout

  @AC1 @happy @smoke @regression @critical-path @automated @ui @use-case @risk-high
  Escenario: Pasar al resumen con datos válidos
    Cuando completa sus datos como el cliente "valido"
    Entonces ve el resumen de la orden

  @AC2 @unhappy @regression @critical-path @automated @ui @boundary @risk-high
  Esquema del escenario: Exigir los datos obligatorios: <caso>
    Cuando completa sus datos como el cliente "<cliente>"
    Entonces ve el texto "<mensaje>"
    Y no avanza al resumen de la orden

    Ejemplos:
      | caso              | cliente           | mensaje                        |
      | sin nombre        | sin_nombre        | checkout.nombreRequerido       |
      | sin apellido      | sin_apellido      | checkout.apellidoRequerido     |
      | sin código postal | sin_codigo_postal | checkout.codigoPostalRequerido |

  @AC3 @happy @smoke @regression @critical-path @automated @ui @equivalence @risk-high
  Escenario: Calcular subtotal, impuesto y total
    Cuando completa sus datos como el cliente "valido"
    Entonces el subtotal es la suma de los precios de los productos
    Y el impuesto corresponde a la tasa configurada
    Y el total es el subtotal más el impuesto

  @AC4 @happy @smoke @regression @critical-path @automated @ui @use-case @risk-high
  Escenario: Finalizar la compra
    Dado que completó sus datos como el cliente "valido"
    Cuando finaliza la compra
    Entonces ve el texto "checkout.ordenCompleta"
    Y no se muestra el contador del carrito

  @AC5 @unhappy @regression @non-critical @automated @ui @state-transition @risk-high
  Escenario: Cancelar en el resumen conserva el carrito
    Dado que completó sus datos como el cliente "valido"
    Cuando cancela en el resumen de la orden
    Entonces ve el catálogo de productos
    Y el contador del carrito muestra 2

  @AC6 @happy @regression @non-critical @automated @a11y @checklist @risk-high
  Escenario: El formulario de checkout cumple WCAG 2.1 AA
    Entonces la página no tiene violaciones de accesibilidad críticas ni serias
