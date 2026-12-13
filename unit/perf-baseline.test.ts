import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { comparable, comparePerf, deltaTable } from '../tools/lib/perf-baseline';

const base = { story: 'SCRUM-40', environment: 'qa', profile: 'ci', p95Ms: 200, errorRate: 0, rps: 10 };

describe('comparePerf', () => {
  test('sin cambios no hay regresión', () => {
    assert.ok(comparePerf(base, base, 20).every((d) => !d.regression));
  });
  test('p95 un 50 % peor es regresión; un 10 % peor no', () => {
    assert.equal(
      comparePerf({ ...base, p95Ms: 300 }, base, 20).find((d) => d.metric === 'p95Ms')?.regression,
      true,
    );
    assert.equal(
      comparePerf({ ...base, p95Ms: 220 }, base, 20).find((d) => d.metric === 'p95Ms')?.regression,
      false,
    );
  });
  test('menos throughput es regresión; más no', () => {
    assert.equal(
      comparePerf({ ...base, rps: 5 }, base, 20).find((d) => d.metric === 'rps')?.regression,
      true,
    );
    assert.equal(
      comparePerf({ ...base, rps: 20 }, base, 20).find((d) => d.metric === 'rps')?.regression,
      false,
    );
  });
  test('valor límite: tasa de error de 0 a 0,0005 no cuenta; de 0 a 0,02 sí', () => {
    assert.equal(
      comparePerf({ ...base, errorRate: 0.0005 }, base, 20).find((d) => d.metric === 'errorRate')?.regression,
      false,
    );
    assert.equal(
      comparePerf({ ...base, errorRate: 0.02 }, base, 20).find((d) => d.metric === 'errorRate')?.regression,
      true,
    );
  });
  test('omite métricas que faltan en alguno de los dos', () => {
    assert.equal(comparePerf({ story: 'X', p95Ms: 1 }, base, 20).length, 1);
  });
});

describe('comparable y deltaTable', () => {
  test('otro perfil u otro ambiente no es comparable', () => {
    assert.equal(comparable({ ...base, profile: 'completo' }, base), false);
    assert.equal(comparable({ ...base, environment: 'staging' }, base), false);
    assert.equal(comparable(base, base), true);
  });
  test('la tabla marca la regresión', () => {
    assert.match(
      deltaTable('SCRUM-40', comparePerf({ ...base, p95Ms: 400 }, base, 20)),
      /\+100 % \| regresión/,
    );
  });
});
