import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { analyzeStability, countFlips, scenarioKey, type HistoryRun } from '../tools/lib/stability';

const rules = { window: 10, minFlips: 2, minFlaky: 2 };
const key = scenarioKey('SCRUM-9', 'Ordenar');
/** Historial de la más nueva a la más vieja, como qa/history.json. */
const history = (...statuses: HistoryRun['scenarios'][]): HistoryRun[] =>
  statuses.map((scenarios, i) => ({ id: String(i), date: '2026-12-13', scenarios }));

function first(runs: HistoryRun[], r = rules) {
  const [item] = analyzeStability(runs, r);
  assert.ok(item, 'sin resultado');
  return item;
}

describe('countFlips', () => {
  test('cuenta los cambios pasa/falla e ignora omitidos', () => {
    assert.equal(countFlips(['passed', 'failed', 'skipped', 'passed']), 2);
  });
  test('flaky cuenta como falla', () => {
    assert.equal(countFlips(['passed', 'flaky']), 1);
  });
  test('valor límite: una sola ejecución no tiene cambios', () => {
    assert.equal(countFlips(['failed']), 0);
  });
});

describe('analyzeStability', () => {
  test('estable si siempre pasa', () => {
    const item = first(history({ [key]: 'passed' }, { [key]: 'passed' }));
    assert.equal(item.unstable, false);
    assert.equal(item.instabilityPct, 0);
  });
  test('inestable con dos cambios pasa/falla', () => {
    const runs = history({ [key]: 'passed' }, { [key]: 'failed' }, { [key]: 'passed' });
    const item = first(runs);
    assert.equal(item.flips, 2);
    assert.equal(item.unstable, true);
    assert.equal(item.story, 'SCRUM-9');
  });
  test('inestable con dos flaky', () => {
    const item = first(history({ [key]: 'flaky' }, { [key]: 'flaky' }));
    assert.equal(item.unstable, true);
  });
  test('una falla sostenida no es inestabilidad', () => {
    const runs = history({ [key]: 'failed' }, { [key]: 'failed' }, { [key]: 'passed' });
    const item = first(runs);
    assert.equal(item.flips, 1);
    assert.equal(item.unstable, false);
  });
  test('valor límite: solo mira la ventana más reciente', () => {
    const runs = history({ [key]: 'passed' }, { [key]: 'failed' }, { [key]: 'passed' });
    const item = first(runs, { ...rules, window: 1 });
    assert.equal(item.executed, 1);
  });
  test('sin ejecuciones reales no aparece', () => {
    assert.equal(analyzeStability(history({ [key]: 'skipped' }), rules).length, 0);
  });
});
