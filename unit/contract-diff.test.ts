import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { diffSpecs, hasBreaking, resolveRefs } from '../src/support/contract-diff';

const spec = (props: Record<string, unknown>, required: string[], extra: Record<string, unknown> = {}) => ({
  paths: {
    '/orders/{id}': {
      get: {
        parameters: [{ in: 'path', name: 'id', required: true }],
        responses: {
          '200': { content: { 'application/json': { schema: { $ref: '#/components/schemas/Order' } } } },
          '404': {},
        },
        ...extra,
      },
    },
    '/products': { get: { responses: { '200': {} } } },
  },
  components: { schemas: { Order: { type: 'object', properties: props, required } } },
});
const base = spec({ id: { type: 'integer' }, total: { type: 'number' } }, ['id', 'total']);

describe('resolveRefs', () => {
  test('reemplaza los $ref locales', () => {
    const resolved = resolveRefs({ a: { $ref: '#/components/schemas/Order' } }, base) as {
      a: { type: string };
    };
    assert.equal(resolved.a.type, 'object');
  });
});

describe('diffSpecs', () => {
  test('sin cambios no hay diferencias', () => {
    assert.deepEqual(diffSpecs(base, base), []);
  });

  test('un campo nuevo en la respuesta es compatible', () => {
    const changes = diffSpecs(
      base,
      spec({ id: { type: 'integer' }, total: { type: 'number' }, x: {} }, ['id', 'total']),
    );
    assert.equal(changes.length, 1);
    assert.equal(hasBreaking(changes), false);
  });

  test('quitar un campo, cambiar su tipo o dejar de exigirlo rompe', () => {
    const removed = diffSpecs(base, spec({ id: { type: 'integer' } }, ['id']));
    assert.ok(removed.some((c) => c.breaking && c.message === 'se quitó el campo'));
    const retyped = diffSpecs(
      base,
      spec({ id: { type: 'string' }, total: { type: 'number' } }, ['id', 'total']),
    );
    assert.ok(retyped.some((c) => c.breaking && c.message.startsWith('cambió el tipo')));
    const optional = diffSpecs(base, spec({ id: { type: 'integer' }, total: { type: 'number' } }, ['id']));
    assert.ok(optional.some((c) => c.breaking && c.message === 'el campo dejó de ser obligatorio'));
  });

  test('quitar una operación o una respuesta rompe', () => {
    const noProducts = { ...base, paths: { '/orders/{id}': base.paths['/orders/{id}'] } };
    assert.ok(diffSpecs(base, noProducts).some((c) => c.where === 'GET /products' && c.breaking));
    const no404 = structuredClone(base);
    delete (no404.paths['/orders/{id}'].get.responses as Record<string, unknown>)['404'];
    assert.ok(diffSpecs(base, no404).some((c) => c.message === 'se quitó la respuesta'));
  });

  test('un parámetro o campo de petición obligatorio nuevo rompe', () => {
    const withParam = spec({ id: { type: 'integer' }, total: { type: 'number' } }, ['id', 'total'], {
      parameters: [
        { in: 'path', name: 'id', required: true },
        { in: 'query', name: 'tienda', required: true },
      ],
    });
    assert.ok(diffSpecs(base, withParam).some((c) => c.message === 'parámetro obligatorio nuevo'));
    const body = (required: string[]) =>
      spec({ id: { type: 'integer' }, total: { type: 'number' } }, ['id', 'total'], {
        requestBody: {
          content: {
            'application/json': { schema: { type: 'object', required, properties: { a: {}, b: {} } } },
          },
        },
      });
    const changes = diffSpecs(body(['a']), body(['a', 'b']));
    assert.ok(changes.some((c) => c.breaking && c.message === 'la petición exige un campo nuevo'));
    assert.equal(hasBreaking(diffSpecs(body(['a', 'b']), body(['a']))), false);
  });
});
