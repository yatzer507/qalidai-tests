import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { classify, errorSignature } from '../tools/lib/triage';

const run = (error: string, project = 'ui-chromium', status = 'failed') => ({ project, status, error });

describe('classify', () => {
  test('inestable si pasó al reintentar', () => {
    assert.equal(classify('flaky', [run('x')]).category, 'inestable');
  });
  test('ambiente: sin conexión o 503', () => {
    assert.equal(classify('failed', [run('Error: connect ECONNREFUSED 127.0.0.1:443')]).category, 'ambiente');
    assert.equal(classify('failed', [run('Expected: 200\nReceived: 503')]).category, 'ambiente');
  });
  test('prueba: selector o paso faltante', () => {
    assert.equal(
      classify('failed', [run("Error: strict mode violation: getByRole('button')")]).category,
      'prueba',
    );
    assert.equal(classify('failed', [run("waiting for locator('#x')")]).category, 'prueba');
    assert.equal(classify('failed', [run('Missing step: Dado que algo')]).category, 'prueba');
  });
  test('producto: aserción o contrato', () => {
    const r = classify('failed', [run('expect(received).toEqual(expected)\nExpected: 10\nReceived: 12')]);
    assert.equal(r.category, 'producto');
    assert.equal(classify('failed', [run('ZodError: [{"code": "invalid_type"}]')]).category, 'producto');
  });
  test('producto en un solo navegador lo dice', () => {
    const r = classify('failed', [
      run('Expected: "a"\nReceived: "b"', 'ui-webkit'),
      { project: 'ui-chromium', status: 'passed' },
    ]);
    assert.match(r.reason, /solo en ui-webkit/);
  });
  test('desconocido sin patrón', () => {
    assert.equal(classify('failed', [run('algo raro')]).category, 'desconocido');
  });
});

describe('errorSignature', () => {
  test('agrupa errores que solo difieren en números', () => {
    assert.equal(errorSignature('Expected 10 got 12\nstack'), errorSignature('Expected 3 got 4'));
  });
  test('quita colores ANSI y líneas vacías', () => {
    assert.equal(errorSignature('\n\u001b[31mError: x\u001b[39m'), 'Error: x');
  });
  test('valor límite: sin error', () => {
    assert.equal(errorSignature(undefined), '');
  });
});
