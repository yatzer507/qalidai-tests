import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { mutantFromEnv } from '../src/sut/shop-service';
import {
  classify,
  countResults,
  detectionRate,
  mergeRuns,
  mutationReport,
} from '../tools/lib/system-mutation';

const spec = (title: string, ...statuses: string[]) => ({
  title,
  tests: [{ results: statuses.map((status) => ({ status })) }],
});

describe('countResults', () => {
  test('cuenta pruebas anidadas y usa el último intento', () => {
    const report = {
      suites: [
        {
          specs: [spec('pasa', 'passed'), spec('se omite', 'skipped')],
          suites: [
            {
              specs: [
                spec('falla', 'failed'),
                spec('reintento verde', 'failed', 'passed'),
                spec('timeout', 'timedOut'),
              ],
            },
          ],
        },
      ],
    };
    assert.deepEqual(countResults(report), { total: 5, failed: ['falla', 'timeout'] });
  });

  test('un reporte vacío no tiene pruebas', () => {
    assert.deepEqual(countResults({}), { total: 0, failed: [] });
    assert.deepEqual(countResults({ suites: [{ specs: [{ title: 'x', tests: [{ results: [] }] }] }] }), {
      total: 1,
      failed: [],
    });
  });
});

describe('classify, mergeRuns y detectionRate', () => {
  const base = { mutant: 'm', project: 'integracion', detectedBy: [] };
  test('clasifica muerto, sobrevive y sin pruebas', () => {
    assert.equal(classify({ ...base, total: 3, failed: 1 }).status, 'muerto');
    assert.equal(classify({ ...base, total: 3, failed: 0 }).status, 'sobrevive');
    assert.equal(classify({ ...base, total: 0, failed: 0 }).status, 'sin-pruebas');
  });

  test('mergeRuns suma los dos proyectos', () => {
    const merged = mergeRuns(
      { ...base, total: 2, failed: 0 },
      { ...base, project: 'security', total: 3, failed: 1, detectedBy: ['bola'] },
    );
    assert.deepEqual(merged, {
      mutant: 'm',
      project: 'integracion+security',
      total: 5,
      failed: 1,
      detectedBy: ['bola'],
      status: 'muerto',
    });
  });

  test('la detección ignora los mutantes sin pruebas y redondea hacia abajo', () => {
    const r = [
      classify({ ...base, total: 1, failed: 1 }),
      classify({ ...base, total: 1, failed: 0 }),
      classify({ ...base, total: 1, failed: 1 }),
      classify({ ...base, total: 0, failed: 0 }),
    ];
    assert.equal(detectionRate(r), 66);
    assert.equal(detectionRate([]), 0);
    assert.equal(detectionRate([classify({ ...base, total: 0, failed: 0 })]), 0);
  });

  test('el reporte muestra la tasa, el umbral y quién lo detectó', () => {
    const md = mutationReport([classify({ ...base, total: 4, failed: 1, detectedBy: ['a', 'b', 'c'] })], 85);
    assert.match(md, /Detección: \*\*100 %\*\* \(mínimo 85 %\)/);
    assert.match(md, /\| m \| integracion \| muerto \| 1\/4 \| a; b \|/);
  });
});

describe('mutantFromEnv', () => {
  test('sin variable no hay mutante; un nombre válido se acepta; uno inválido falla', () => {
    assert.equal(mutantFromEnv(''), undefined);
    assert.equal(mutantFromEnv('sin-bola'), 'sin-bola');
    assert.throws(() => mutantFromEnv('sin-nada'), /QA_SUT_MUTANTE desconocido/);
  });
});
