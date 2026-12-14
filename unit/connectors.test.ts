import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { MemoryFaults } from '../src/connectors/faults';
import { MemoryDatabase } from '../src/connectors/memory/database';
import {
  MemoryPayments,
  PaymentTimeoutError,
  PaymentUnavailableError,
} from '../src/connectors/memory/payments';
import { MemoryQueue } from '../src/connectors/memory/queue';
import { DbUnavailableError, type DbConstraintError } from '../src/connectors/types';
import { CircuitBreaker, CircuitOpenError, withRetry } from '../src/sut/resilience';
import { TokenService } from '../src/sut/tokens';

const user = (email: string) => ({
  email,
  name: 'Ana',
  password_hash: 'x',
  role: 'customer',
  locale: 'es-PA',
  timezone: 'America/Panama',
});

async function db(guard?: () => void) {
  const d = new MemoryDatabase(undefined, guard);
  await d.migrate('up');
  return d;
}

describe('MemoryDatabase', () => {
  test('aplica y revierte migraciones en orden', async () => {
    const d = new MemoryDatabase();
    assert.deepEqual(await d.migrate('up'), ['001_tienda_base', '002_codigo_seguimiento']);
    assert.ok((await d.columns('orders')).includes('tracking_code'));
    assert.deepEqual(await d.migrate('down', 1), ['002_codigo_seguimiento']);
    assert.ok(!(await d.columns('orders')).includes('tracking_code'));
    assert.deepEqual(await d.appliedMigrations(), ['001_tienda_base']);
    assert.deepEqual(await d.migrate('up'), ['002_codigo_seguimiento']);
  });

  test('restricciones: única, no nula, clave foránea y check', async () => {
    const d = await db();
    const u = await d.insert('users', user('a@x.test'));
    assert.equal(u.id, 1);
    await assert.rejects(
      d.insert('users', user('a@x.test')),
      (e: DbConstraintError) => e.constraint === 'unique',
    );
    await assert.rejects(
      d.insert('users', { ...user('b@x.test'), name: null }),
      (e: DbConstraintError) => e.constraint === 'not_null',
    );
    await assert.rejects(
      d.insert('products', { sku: 'S', name: 'P', price: -1, stock: 1, version: 1 }),
      (e: DbConstraintError) => e.constraint === 'check',
    );
    await assert.rejects(
      d.insert('orders', {
        user_id: 99,
        status: 'pagada',
        total: 1,
        currency: 'USD',
        idempotency_key: 'k',
        created_at: '2026-01-01',
      }),
      (e: DbConstraintError) => e.constraint === 'foreign_key',
    );
  });

  test('una transacción fallida no deja nada y una exitosa confirma', async () => {
    const d = await db();
    await assert.rejects(
      d.transaction(async (tx) => {
        await tx.insert('users', user('t@x.test'));
        throw new Error('falla a mitad');
      }),
      /falla a mitad/,
    );
    assert.equal((await d.select('users')).length, 0);
    await d.transaction((tx) => tx.insert('users', user('ok@x.test')));
    assert.equal((await d.select('users', { email: 'ok@x.test' })).length, 1);
  });

  test('update y delete devuelven cuántas filas tocaron', async () => {
    const d = await db();
    await d.insert('users', user('u@x.test'));
    assert.equal(await d.update('users', { email: 'u@x.test' }, { name: 'Bea' }), 1);
    assert.equal((await d.select('users'))[0]?.name, 'Bea');
    assert.equal(await d.update('users', { email: 'nadie' }, { name: 'x' }), 0);
    assert.equal(await d.delete('users', { email: 'u@x.test' }), 1);
  });

  test('respaldo y restauración recuperan los datos', async () => {
    const d = await db();
    await d.insert('users', user('r@x.test'));
    const id = await d.backup();
    await d.delete('users', { email: 'r@x.test' });
    await d.restore(id);
    assert.equal((await d.select('users')).length, 1);
    assert.equal((await d.snapshot()).users?.length, 1);
  });

  test('el guard simula la base caída', async () => {
    let down = false;
    const d = await db(() => {
      if (down) throw new DbUnavailableError();
    });
    down = true;
    await assert.rejects(d.select('users'), DbUnavailableError);
  });
});

describe('MemoryQueue', () => {
  test('reintenta y manda a la DLQ tras los intentos máximos', async () => {
    const q = new MemoryQueue();
    let calls = 0;
    q.subscribe(
      't',
      (m) => {
        calls++;
        if (m.payload.ok === false) throw new Error('no se puede procesar');
        return Promise.resolve();
      },
      { maxAttempts: 3 },
    );
    await q.publish('t', { id: '1', type: 'orden', payload: { ok: false }, headers: {} });
    await q.publish('t', { id: '2', type: 'orden', payload: { ok: true }, headers: {} });
    await q.drain();
    assert.equal(calls, 4);
    const dead = await q.deadLetters('t');
    const [first] = dead;
    assert.equal(dead.length, 1);
    assert.ok(first);
    assert.equal(first.attempts, 3);
    assert.equal(first.error, 'no se puede procesar');
    assert.equal((await q.published('t')).length, 2);
  });

  test('sin suscriptores los mensajes esperan', async () => {
    const q = new MemoryQueue();
    await q.publish('t', { id: '1', type: 'orden', payload: {}, headers: {} });
    await q.drain();
    assert.deepEqual(await q.deadLetters('t'), []);
  });
});

describe('MemoryPayments y MemoryFaults', () => {
  test('la misma clave de idempotencia no cobra dos veces', async () => {
    const p = new MemoryPayments('s');
    const input = { amount: 10, currency: 'USD', card: '4242424242424242', idempotencyKey: 'k1' };
    const a = await p.charge(input);
    const b = await p.charge(input);
    assert.equal(a.id, b.id);
    assert.equal((await p.charges()).length, 1);
    assert.equal(a.status, 'succeeded');
  });

  test('reembolsos parciales hasta el total y nunca más', async () => {
    const p = new MemoryPayments('s');
    const c = await p.charge({ amount: 10, currency: 'USD', card: '4242424242424242', idempotencyKey: 'k' });
    assert.equal((await p.refund(c.id, 4)).refunded, 4);
    await assert.rejects(p.refund(c.id, 6.01), /supera lo disponible/);
    await assert.rejects(p.refund(c.id, 0), /supera lo disponible/);
    await assert.rejects(p.refund('nada', 1), /No existe/);
  });

  test('los fallos inyectados: timeout cobra y falla, error no cobra', async () => {
    const faults = new MemoryFaults();
    const p = new MemoryPayments('s', () => faults.check('payments'));
    await faults.inject('payments', 'timeout');
    await assert.rejects(
      p.charge({ amount: 1, currency: 'USD', card: '4242424242424242', idempotencyKey: 'a' }),
      PaymentTimeoutError,
    );
    assert.equal((await p.charges()).length, 1);
    await faults.inject('payments', 'error', 2);
    await assert.rejects(
      p.charge({ amount: 1, currency: 'USD', card: '4242424242424242', idempotencyKey: 'b' }),
      PaymentUnavailableError,
    );
    await assert.rejects(
      p.charge({ amount: 1, currency: 'USD', card: '4242424242424242', idempotencyKey: 'b' }),
      PaymentUnavailableError,
    );
    assert.ok(await p.charge({ amount: 1, currency: 'USD', card: '4242424242424242', idempotencyKey: 'b' }));
  });

  test('down dura hasta clear; la firma es HMAC estable', async () => {
    const faults = new MemoryFaults();
    await faults.inject('db', 'down');
    assert.equal(faults.check('db'), 'down');
    assert.equal(faults.check('db'), 'down');
    await faults.clear('db');
    assert.equal(faults.check('db'), undefined);
    await faults.inject('mail', 'error');
    await faults.clear();
    assert.equal(faults.check('mail'), undefined);
    const p = new MemoryPayments('secreto');
    assert.equal(p.sign('a'), p.sign('a'));
    assert.notEqual(p.sign('a'), new MemoryPayments('otro').sign('a'));
  });
});

describe('Resiliencia y tokens', () => {
  test('withRetry reintenta solo lo reintentable', async () => {
    let n = 0;
    const ok = await withRetry(
      () => (++n < 3 ? Promise.reject(new Error('temporal')) : Promise.resolve('listo')),
      { attempts: 3, retryOn: () => true },
    );
    assert.equal(ok, 'listo');
    n = 0;
    await assert.rejects(
      withRetry(() => Promise.reject(new Error(`x${String(++n)}`)), { attempts: 3, retryOn: () => false }),
      /x1/,
    );
    await assert.rejects(
      withRetry(() => Promise.reject(new Error('siempre')), { attempts: 2, retryOn: () => true }),
      /siempre/,
    );
  });

  test('el circuit breaker abre, deja pasar una prueba tras el enfriamiento y se cierra', async () => {
    let now = 0;
    const cb = new CircuitBreaker(2, 1000, () => now);
    const fail = () => Promise.reject(new Error('caída'));
    await assert.rejects(cb.call(fail), /caída/);
    assert.equal(cb.state, 'cerrado');
    await assert.rejects(cb.call(fail), /caída/);
    assert.equal(cb.state, 'abierto');
    await assert.rejects(
      cb.call(() => Promise.resolve(1)),
      CircuitOpenError,
    );
    now = 1000;
    assert.equal(cb.state, 'semiabierto');
    await assert.rejects(cb.call(fail), /caída/);
    assert.equal(cb.state, 'abierto');
    now = 2000;
    assert.equal(await cb.call(() => Promise.resolve(7)), 7);
    assert.equal(cb.state, 'cerrado');
  });

  test('tokens: válido, vencido, revocado, alterado y alg none', () => {
    let now = 0;
    const t = new TokenService('clave', () => now, 1000);
    const token = t.issue(5, 'customer');
    assert.equal(t.verify(token)?.sub, 5);
    assert.equal(t.verify(undefined), undefined);
    const [h, p] = token.split('.');
    assert.equal(t.verify(`${h ?? ''}.${p ?? ''}.firma`), undefined);
    const none = Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url');
    assert.equal(t.verify(`${none}.${p ?? ''}.`), undefined);
    now = 999;
    assert.ok(t.verify(token));
    now = 1000;
    assert.equal(t.verify(token), undefined);
    now = 0;
    t.revoke(token);
    assert.equal(t.verify(token), undefined);
  });
});
