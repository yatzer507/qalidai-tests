# language: es
@SCRUM-9
Característica: Ordenar el catálogo de productos
  Como cliente quiero ordenar el catálogo por nombre o precio
  para encontrar productos más rápido.
  Historia de Jira: SCRUM-9

  Antecedentes:
    Dado que el cliente inició sesión como "estandar"

  @happy @regression @non-critical @automated @ui @decision-table @risk-low
  Esquema del escenario: Ordenar por <criterio> <sentido>
    Cuando ordena el catálogo por "<opcion>"
    Entonces los productos quedan ordenados por <criterio> <sentido>

    @AC1
    Ejemplos: Nombre de la A a la Z
      | opcion        | criterio | sentido     |
      | Name (A to Z) | nombre   | ascendente  |

    @AC2
    Ejemplos: Nombre de la Z a la A
      | opcion        | criterio | sentido     |
      | Name (Z to A) | nombre   | descendente |

    @AC3
    Ejemplos: Precio de menor a mayor
      | opcion              | criterio | sentido     |
      | Price (low to high) | precio   | ascendente  |

    @AC4
    Ejemplos: Precio de mayor a menor
      | opcion              | criterio | sentido     |
      | Price (high to low) | precio   | descendente |

  @AC5 @happy @regression @non-critical @manual @exploratory @mobile @risk-low
  Escenario: Revisar la experiencia de ordenamiento en móviles
    Dado que el cliente usa un teléfono en vertical
    Cuando cambia el orden del catálogo varias veces
    Entonces el control de orden es fácil de usar con el dedo
    Y la lista se ve completa y legible

  @AC3 @happy @regression @non-critical @automated @visual @checklist @risk-low
  Escenario: El catálogo ordenado por precio mantiene su diseño aprobado
    Cuando ordena el catálogo por "Price (low to high)"
    Entonces la página coincide con la línea base visual "catalogo-precio-ascendente"

  @AC3 @AC4 @happy @regression @non-critical @automated @ui @boundary @risk-low
  Esquema del escenario: Los extremos de precio quedan en los bordes al ordenar <sentido>
    Dado que el cliente ve el catálogo en su orden inicial
    Cuando ordena el catálogo por "<opcion>"
    Entonces el primer precio es el <primero> y el último el <ultimo> del catálogo
    Y el catálogo conserva los mismos productos

    Ejemplos:
      | opcion              | sentido     | primero | ultimo  |
      | Price (low to high) | ascendente  | mínimo  | máximo  |
      | Price (high to low) | descendente | máximo  | mínimo  |

  @AC1 @AC4 @unhappy @regression @non-critical @automated @ui @error-guessing @risk-low
  Escenario: Cambiar el orden dos veces seguidas deja el último orden elegido
    Dado que el cliente ve el catálogo en su orden inicial
    Cuando cambia el orden del catálogo por "Name (Z to A)" y enseguida por "Price (high to low)"
    Entonces los productos quedan ordenados por precio descendente
    Y el catálogo conserva los mismos productos
