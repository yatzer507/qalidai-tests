import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { compareEnvironments, requiredVars, shape } from '../tools/lib/data-check';

describe('shape', () => {
  test('recorre objetos anidados y trata los arreglos como hoja', () => {
    assert.deepEqual(
      [...shape({ a: { b: 1 }, c: [1, 2] })],
      [
        ['a', 'object'],
        ['a.b', 'number'],
        ['c', 'array'],
      ],
    );
  });
});

describe('requiredVars', () => {
  test('solo cuenta las variables sin defecto', () => {
    assert.deepEqual(requiredVars({ u: '${API_USER:-emilys}', p: '${API_PASSWORD}', x: 'texto' }), [
      'API_PASSWORD',
    ]);
  });
});

describe('compareEnvironments', () => {
  test('ambientes iguales no tienen hallazgos', () => {
    const users = { estandar: { user: 'a' } };
    assert.deepEqual(compareEnvironments({ dev: { 'users.json': users }, qa: { 'users.json': users } }), []);
  });
  test('detecta claves y archivos que faltan y tipos distintos', () => {
    const f = compareEnvironments({
      dev: { 'users.json': { estandar: { user: 'a' }, extra: 1 }, 'api.json': {} },
      qa: { 'users.json': { estandar: { user: 2 } } },
    });
    assert.deepEqual(
      f.map((x) => `${x.file} ${x.path} ${x.message}`),
      [
        'api.json  falta en el ambiente qa',
        'users.json estandar.user tipo distinto (dev=string, qa=number)',
        'users.json extra falta en qa',
      ],
    );
  });
});
