import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { z } from 'zod';
import { inferZod } from '../tools/lib/json-shape';

/** Evalúa el código generado para comprobar que es un esquema zod válido que acepta la muestra. */
function compile(code: string): z.ZodType {
  // eslint-disable-next-line @typescript-eslint/no-implied-eval, sonarjs/code-eval -- solo en la prueba, con código generado por nosotros
  const build = new Function('z', `return ${code};`) as (zod: typeof z) => z.ZodType;
  return build(z);
}

describe('inferZod', () => {
  test('primitivos', () => {
    assert.equal(inferZod(1), 'z.number().int()');
    assert.equal(inferZod(1.5), 'z.number()');
    assert.equal(inferZod('hola'), 'z.string()');
    assert.equal(inferZod(true), 'z.boolean()');
    assert.equal(inferZod(null), 'z.null()');
    assert.equal(inferZod('https://x.dev/a.png'), 'z.url()');
    assert.equal(inferZod('2026-12-13'), 'z.iso.date()');
    assert.equal(
      compile(inferZod('2026-12-13T03:00:00.000Z')).safeParse('2026-12-13T03:00:00.000Z').success,
      true,
    );
  });
  test('objeto anidado con arreglo de objetos y claves opcionales', () => {
    const sample = { carts: [{ id: 1, tags: ['a'] }, { id: 2 }], total: 2, 'x-y': 'z' };
    const code = inferZod(sample);
    assert.match(code, /tags: z\.array\(z\.string\(\)\)\.optional\(\)/);
    assert.match(code, /"x-y": z\.string\(\)/);
    assert.equal(compile(code).safeParse(sample).success, true);
  });
  test('arreglo vacío y arreglo mixto', () => {
    assert.equal(inferZod([]), 'z.array(z.unknown())');
    assert.equal(inferZod([1, 'a']), 'z.array(z.union([z.number().int(), z.string()]))');
  });
  test('el esquema generado rechaza una forma distinta', () => {
    const schema = compile(inferZod({ id: 1, title: 'x' }));
    assert.equal(schema.safeParse({ id: 'uno', title: 'x' }).success, false);
  });
});
