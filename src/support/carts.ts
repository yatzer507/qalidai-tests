/** Reglas de negocio de los carritos (SCRUM-40) como funciones puras: se prueban en unit/carts.test.ts. */
export interface CartLike {
  products: { price: number; quantity: number; total: number }[];
  total: number;
  totalProducts: number;
  totalQuantity: number;
}

const off = (a: number, b: number, tolerance: number) => Math.abs(a - b) > tolerance + Number.EPSILON;
const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Inconsistencias de totales de un carrito: total de cada producto = precio x cantidad, total del carrito = suma de
 * totales, y conteos de productos y unidades. Lista vacía = consistente. La tolerancia absorbe el redondeo a centavos.
 */
export function cartInconsistencies(cart: CartLike, tolerance: number): string[] {
  const issues: string[] = [];
  cart.products.forEach((p, i) => {
    const expected = round2(p.price * p.quantity);
    if (off(p.total, expected, tolerance))
      issues.push(
        `producto ${String(i + 1)}: total ${String(p.total)} ≠ ${String(expected)} (precio x cantidad)`,
      );
  });
  const sum = round2(cart.products.reduce((acc, p) => acc + p.total, 0));
  if (off(cart.total, sum, tolerance * Math.max(1, cart.products.length)))
    issues.push(`total del carrito ${String(cart.total)} ≠ ${String(sum)} (suma de productos)`);
  if (cart.totalProducts !== cart.products.length)
    issues.push(`totalProducts ${String(cart.totalProducts)} ≠ ${String(cart.products.length)}`);
  const units = cart.products.reduce((acc, p) => acc + p.quantity, 0);
  if (cart.totalQuantity !== units)
    issues.push(`totalQuantity ${String(cart.totalQuantity)} ≠ ${String(units)}`);
  return issues;
}

/** Primer id de usuario entre 1 y `totalUsers` que no aparece en `withCarts`; undefined si todos tienen carrito. */
export function firstUserWithoutCarts(withCarts: Iterable<number>, totalUsers: number): number | undefined {
  const used = new Set(withCarts);
  for (let id = 1; id <= totalUsers; id++) if (!used.has(id)) return id;
  return undefined;
}
