import { z } from 'zod';

/** Contratos de la API de carritos (SCRUM-40). Generados con `npm run api:probe` y revisados a mano. */
export const CartProductSchema = z.object({
  id: z.number().int().positive(),
  title: z.string().min(1),
  price: z.number().nonnegative(),
  quantity: z.number().int().positive(),
  total: z.number().nonnegative(),
  discountedTotal: z.number().nonnegative(),
});

export const CartSchema = z.object({
  id: z.number().int().positive(),
  userId: z.number().int().positive(),
  products: z.array(CartProductSchema),
  total: z.number().nonnegative(),
  discountedTotal: z.number().nonnegative(),
  totalProducts: z.number().int().nonnegative(),
  totalQuantity: z.number().int().nonnegative(),
});

export const CartListSchema = z.object({
  carts: z.array(CartSchema),
  total: z.number().int().nonnegative(),
  skip: z.number().int().nonnegative(),
  limit: z.number().int().nonnegative(),
});

/**
 * Respuesta de POST /carts/add. Hallazgo de contrato: cada producto trae `discountedPrice` en lugar del `discountedTotal`
 * de GET /carts/{id} (mismo dato, otro nombre). Se valida tal como responde la API y queda anotado para el equipo.
 */
export const CreatedCartSchema = CartSchema.extend({
  products: z.array(
    CartProductSchema.omit({ discountedTotal: true }).extend({ discountedPrice: z.number().nonnegative() }),
  ),
});

export type Cart = z.infer<typeof CartSchema>;
export type CartList = z.infer<typeof CartListSchema>;
