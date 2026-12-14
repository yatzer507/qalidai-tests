import { randomBytes, randomUUID } from 'node:crypto';
import type { Connectors, Row } from '../connectors';
import { data } from '../data';
import type { ShopApi } from '../sut/shop-api';
import type { ShopResponse } from '../sut/shop-service';

/**
 * Ayudas de los pasos de integración (SCRUM-68..75). Todo pasa por ShopApi (memoria o http) y por los
 * conectores, nunca por el servicio directamente, salvo lo que solo existe en memoria (reloj, outbox).
 */
export const newTraceparent = () => {
  const traceId = randomBytes(16).toString('hex');
  return { traceId, header: `00-${traceId}-${randomBytes(8).toString('hex')}-01` };
};

export interface Purchase {
  res: ShopResponse;
  traceId: string;
  idempotencyKey: string;
  stockBefore: Record<string, number>;
  ordersBefore: number;
}

export async function userRow(connectors: Connectors, alias: string): Promise<Row> {
  const [user] = await connectors.db.select('users', { email: data.cliente(alias).email });
  if (!user) throw new Error(`El cliente "${alias}" no existe en la base de datos del ambiente`);
  return user;
}

export async function stockOf(connectors: Connectors, productAlias: string): Promise<number> {
  const [product] = await connectors.db.select('products', { sku: data.producto(productAlias).sku });
  if (!product) throw new Error(`El producto "${productAlias}" no existe en la base de datos del ambiente`);
  return Number(product.stock);
}

export async function buy(
  shop: ShopApi,
  connectors: Connectors,
  input: {
    token: string;
    client: string;
    product: string;
    quantity: number;
    card: string;
    extra?: Record<string, unknown>;
  },
): Promise<Purchase> {
  const trace = newTraceparent();
  const idempotencyKey = randomUUID();
  const user = await userRow(connectors, input.client);
  const ordersBefore = (await connectors.db.select('orders', { user_id: user.id })).length;
  const stockBefore = { [input.product]: await stockOf(connectors, input.product) };
  const res = await shop.request('POST', '/orders', {
    token: input.token,
    headers: { traceparent: trace.header, 'idempotency-key': idempotencyKey },
    body: {
      lines: [{ sku: data.producto(input.product).sku, quantity: input.quantity }],
      card: data.tarjeta(input.card),
      ...(input.extra ?? {}),
    },
  });
  return { res, traceId: trace.traceId, idempotencyKey, stockBefore, ordersBefore };
}

/** Cuerpo de la última respuesta con el tipo que espera el paso (el servicio no tiene tipos en tiempo de ejecución). */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- conversión de tipo deliberada
export const bodyOf = <T = Record<string, unknown>>(res: ShopResponse | undefined): T => {
  if (!res) throw new Error('El escenario no hizo ninguna petición a la tienda antes de validar');
  return (res.body ?? {}) as T;
};
