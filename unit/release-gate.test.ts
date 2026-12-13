import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { storyVerdict, worst, type GateStory } from '../tools/lib/release-gate';

const base: GateStory = {
  key: 'SCRUM-6',
  summary: 'Login',
  riskMitigatedPct: 100,
  criteria: [{ id: 'AC1', risk: 'high', coverage: 'automatizado', result: 'passed' }],
  scenarioStatuses: ['passed'],
  cases: [{ name: 'a', execution: 'automated', status: 'passed', risk: 'high' }],
};

describe('storyVerdict', () => {
  test('verde: cubierta, automatizada y en verde', () => {
    assert.equal(storyVerdict(base).light, 'verde');
  });
  test('rojo: criterio sin cobertura', () => {
    const v = storyVerdict({
      ...base,
      criteria: [...base.criteria, { id: 'AC2', risk: 'low', coverage: 'sin-cobertura' }],
    });
    assert.equal(v.light, 'rojo');
    assert.match(v.reasons.join(), /AC2/);
  });
  test('rojo: riesgo alto solo manual', () => {
    const v = storyVerdict({ ...base, criteria: [{ id: 'AC1', risk: 'high', coverage: 'solo-manual' }] });
    assert.equal(v.light, 'rojo');
  });
  test('rojo: escenario que falla', () => {
    assert.equal(storyVerdict({ ...base, scenarioStatuses: ['passed', 'failed'] }).light, 'rojo');
  });
  test('rojo: bug abierto en caso de riesgo alto', () => {
    const v = storyVerdict({
      ...base,
      cases: [{ name: 'a', execution: 'automated', risk: 'high', bug: 'SCRUM-99' }],
    });
    assert.equal(v.light, 'rojo');
  });
  test('amarillo: bug de riesgo bajo', () => {
    const v = storyVerdict({
      ...base,
      cases: [{ name: 'b', execution: 'automated', risk: 'low', bug: 'SCRUM-98' }],
    });
    assert.equal(v.light, 'amarillo');
  });
  test('amarillo: manual pendiente o inestable', () => {
    assert.equal(
      storyVerdict({ ...base, cases: [{ name: 'm', execution: 'manual', manualState: 'Por hacer' }] }).light,
      'amarillo',
    );
    assert.equal(storyVerdict({ ...base, scenarioStatuses: ['flaky'] }).light, 'amarillo');
  });
  test('valor límite: riesgo mitigado 99,9 % es amarillo, 100 % es verde', () => {
    assert.equal(storyVerdict({ ...base, riskMitigatedPct: 99.9 }).light, 'amarillo');
    assert.equal(storyVerdict({ ...base, riskMitigatedPct: 100 }).light, 'verde');
  });
});

describe('worst', () => {
  test('el conjunto toma el peor semáforo', () => {
    assert.equal(worst(['verde', 'amarillo', 'verde']), 'amarillo');
    assert.equal(worst(['amarillo', 'rojo']), 'rojo');
    assert.equal(worst([]), 'verde');
  });
});
