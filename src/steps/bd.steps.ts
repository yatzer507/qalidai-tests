import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import { DbConstraintError, driverOf, type Connectors, type Row } from '../connectors';
import { data } from '../data';
import { bodyOf, buy, stockOf, userRow } from '../support/integracion';
import { Given, Then, When } from './fixtures';
import { clientOf, orderIdOf, paidOrder } from './integracion.steps';

/**
 * Pasos de base de datos (SCRUM-68). Las operaciones destructivas (migrar hacia atrás, restaurar respaldos) solo
 * corren en la BD en memoria o en una BD efímera marcada con QA_DB_EFIMERA=1 (Testcontainers, docker compose).
 */
function destructiveAllowed(): boolean {
  return driverOf('db') === 'memory' || process.env.QA_DB_EFIMERA === '1';
}

const orderSummary = (rows: Row[]) =>
  rows.map((r) => ({
    id: r.id,
    user_id: r.user_id,
    status: r.status,
    total: Number(r.total),
    key: r.idempotency_key,
  }));

async function anyOrder(connectors: Connectors, alias: string): Promise<Row> {
  const user = await userRow(connectors, alias);
  return connectors.db.insert('orders', {
    user_id: user.id,
    status: 'creada',
    total: 0,
    currency: data.integracion().reglas.moneda,
    idempotency_key: randomUUID(),
    created_at: Date.now(),
  });
}

async function productId(connectors: Connectors, alias: string): Promise<number> {
  const [p] = await connectors.db.select('products', { sku: data.producto(alias).sku });
  if (!p) throw new Error(`No existe el producto ${alias}`);
  return p.id;
}

const invalidRecords: Record<string, (c: Connectors, client: string) => Promise<Row>> = {
  correo_duplicado: async (c, client) =>
    c.db.insert('users', {
      email: data.cliente(client).email,
      name: 'Duplicado',
      password_hash: 'scrypt$x$y',
      role: 'customer',
      locale: 'es-PA',
      timezone: 'America/Panama',
    }),
  producto_inexistente: async (c, client) => {
    const order = await anyOrder(c, client);
    return c.db.insert('order_lines', {
      order_id: order.id,
      product_id: 999_999,
      quantity: 1,
      unit_price: 1,
    });
  },
  cantidad_cero: async (c, client) => {
    const order = await anyOrder(c, client);
    return c.db.insert('order_lines', {
      order_id: order.id,
      product_id: await productId(c, 'camiseta'),
      quantity: 0,
      unit_price: 1,
    });
  },
  cantidad_minima: async (c, client) => {
    const order = await anyOrder(c, client);
    return c.db.insert('order_lines', {
      order_id: order.id,
      product_id: await productId(c, 'camiseta'),
      quantity: 1,
      unit_price: 1,
    });
  },
  nombre_vacio: async (c) =>
    c.db.insert('users', {
      email: `vacio-${randomUUID()}@tienda.test`,
      name: null,
      password_hash: 'scrypt$x$y',
      role: 'customer',
      locale: 'es-PA',
      timezone: 'America/Panama',
    }),
};

When(
  'intento guardar en la base de datos el registro {string}',
  async ({ connectors, integ }, caso: string) => {
    const insert = invalidRecords[caso];
    if (!insert)
      throw new Error(`Caso desconocido: ${caso}. Opciones: ${Object.keys(invalidRecords).join(', ')}`);
    try {
      integ.values.dbRow = await insert(connectors, clientOf(integ));
    } catch (error) {
      integ.values.dbError = error;
    }
  },
);

Then('la base de datos lo rechaza por la restricción {string}', ({ integ }, constraint: string) => {
  const error = integ.values.dbError;
  expect(error, 'La base de datos aceptó el registro inválido').toBeInstanceOf(DbConstraintError);
  expect((error as DbConstraintError).constraint).toBe(constraint);
});

Then('la base de datos lo acepta', ({ integ }) => {
  expect(integ.values.dbError).toBeUndefined();
  expect(integ.values.dbRow).toBeTruthy();
});

Then(
  'la orden guardada en la base de datos coincide con la respuesta de la API',
  async ({ connectors, integ }) => {
    const api = bodyOf<{
      id: number;
      userId: number;
      status: string;
      total: number;
      currency: string;
      lines: { productId: number; quantity: number; unitPrice: number }[];
    }>(integ.last);
    const [order] = await connectors.db.select('orders', { id: api.id });
    expect(order, 'La orden no está en la base de datos').toBeTruthy();
    expect({
      userId: order?.user_id,
      status: order?.status,
      total: Number(order?.total),
      currency: order?.currency,
    }).toEqual({
      userId: api.userId,
      status: api.status,
      total: api.total,
      currency: api.currency,
    });
    const lines = await connectors.db.select('order_lines', { order_id: api.id });
    expect(
      lines.map((l) => ({ productId: l.product_id, quantity: l.quantity, unitPrice: Number(l.unit_price) })),
    ).toEqual(api.lines);
  },
);

Given('que la pasarela de pago está caída', async ({ connectors }) => {
  await connectors.faults.inject('payments', 'down');
});

When(
  '{string} y {string} compran a la vez la última unidad de {string}',
  async ({ shop, connectors, integ }, a: string, b: string, product: string) => {
    expect(await stockOf(connectors, product), 'El producto debe tener exactamente 1 unidad').toBe(1);
    const purchases = await Promise.all(
      [a, b].map((client) => {
        const token = integ.tokens[client];
        if (!token) throw new Error(`Falta iniciar sesión como "${client}"`);
        return buy(shop, connectors, { token, client, product, quantity: 1, card: 'aprobada' });
      }),
    );
    integ.responses = purchases.map((p) => p.res);
  },
);

Then('solo una de las dos compras se confirma y la otra responde {int}', ({ integ }, status: number) => {
  expect(integ.responses.map((r) => r.status).sort((a, b) => a - b)).toEqual(
    [201, status].sort((a, b) => a - b),
  );
});

Then('el stock de {string} queda en {int}', async ({ connectors }, product: string, stock: number) => {
  expect(await stockOf(connectors, product)).toBe(stock);
});

When('revierto la última migración y la vuelvo a aplicar', async ({ connectors, integ, $test }) => {
  $test.skip(!destructiveAllowed(), 'Solo en BD en memoria o efímera (QA_DB_EFIMERA=1)');
  integ.values.ordersBefore = orderSummary(await connectors.db.select('orders'));
  await connectors.db.migrate('down', 1);
  await connectors.db.migrate('up');
});

Then('las órdenes existentes siguen iguales', async ({ connectors, integ }) => {
  expect(orderSummary(await connectors.db.select('orders'))).toEqual(integ.values.ordersBefore);
});

Then(
  'la columna {string} existe en la tabla {string}',
  async ({ connectors }, column: string, table: string) => {
    expect(await connectors.db.columns(table)).toContain(column);
  },
);

When('aplico otra vez las migraciones pendientes', async ({ connectors, integ }) => {
  integ.values.applied = await connectors.db.migrate('up');
});

Then('no se aplica ninguna migración nueva', ({ integ }) => {
  expect(integ.values.applied).toEqual([]);
});

Given('que tomo un respaldo de la base de datos', async ({ connectors, integ, $test }) => {
  $test.skip(!destructiveAllowed(), 'Solo en BD en memoria o efímera (QA_DB_EFIMERA=1)');
  integ.values.backupId = await connectors.db.backup();
  integ.values.ordersAtBackup = orderSummary(await connectors.db.select('orders'));
});

Given('que el cliente compra otra orden después del respaldo', async ({ shop, connectors, integ }) => {
  await paidOrder({ shop, connectors, integ }, clientOf(integ));
});

When('restauro el respaldo', async ({ connectors, integ }) => {
  await connectors.db.restore(String(integ.values.backupId));
});

Then(
  'la base de datos tiene solo las órdenes que había al tomar el respaldo',
  async ({ connectors, integ }) => {
    expect(orderSummary(await connectors.db.select('orders'))).toEqual(integ.values.ordersAtBackup);
  },
);

When('reviso los datos sensibles guardados en la base de datos', async ({ connectors, integ }) => {
  integ.values.snapshot = await connectors.db.snapshot();
});

Then('la contraseña del cliente no está en texto plano', async ({ connectors, integ }) => {
  const client = data.cliente(clientOf(integ));
  const user = await userRow(connectors, clientOf(integ));
  expect(String(user.password_hash)).not.toContain(client.password);
  expect(String(user.password_hash)).toMatch(/^(scrypt|\$2[aby]|\$argon2)/);
});

Then('el número completo de la tarjeta no aparece en ninguna tabla', ({ integ }) => {
  expect(JSON.stringify(integ.values.snapshot)).not.toContain(data.tarjeta('aprobada'));
});

Then('la orden guarda solo los últimos 4 dígitos de la tarjeta', async ({ connectors, integ }) => {
  const [order] = await connectors.db.select('orders', { id: orderIdOf(integ) });
  expect(String(order?.card_last4)).toBe(data.tarjeta('aprobada').slice(-4));
});
