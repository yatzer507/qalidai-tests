import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { riskLevel, scenarioRisk } from '../tools/lib/rules';
import { buildModel } from '../tools/quality/model';

describe('modelo de riesgo', () => {
  it('niveles: alto >= 15, medio >= 8', () => {
    assert.equal(riskLevel(15), 'high');
    assert.equal(riskLevel(14), 'medium');
    assert.equal(riskLevel(8), 'medium');
    assert.equal(riskLevel(7), 'low');
  });

  const story = {
    impact: 4,
    probability: 3,
    score: 12,
    level: 'medium' as const,
    source: 'historia' as const,
  };
  it('@critical-path sube el impacto 1 (4x3=12 -> 5x3=15 alto)', () => {
    assert.equal(scenarioRisk(story, ['@critical-path']).level, 'high');
  });
  it('@non-critical baja el impacto 1 (4x3=12 -> 3x3=9 medio)', () => {
    assert.equal(scenarioRisk(story, ['@non-critical']).score, 9);
  });
  it('el impacto no pasa de 5', () => {
    assert.equal(scenarioRisk({ ...story, impact: 5 }, ['@critical-path']).impact, 5);
  });
});

describe('cobertura del repositorio', () => {
  const model = buildModel();

  it('no tiene errores de trazabilidad (todos los criterios cubiertos y tags válidos)', () => {
    const errors = model.findings.filter((f) => f.level === 'error');
    assert.deepEqual(errors, []);
  });

  it('el feature compartido cuenta para cada historia con su propio criterio', () => {
    const shared = (key: string) =>
      model.stories.find((s) => s.key === key)?.scenarios.find((s) => s.file.includes('compartidos/'));
    assert.deepEqual(shared('SCRUM-7')?.acs, ['AC1']);
    assert.deepEqual(shared('SCRUM-11')?.acs, ['AC2']);
    assert.deepEqual(shared('SCRUM-11')?.sharedWith, ['SCRUM-7']);
  });

  it('cada escenario declara al menos una técnica ISTQB', () => {
    for (const story of model.stories)
      for (const sc of story.scenarios)
        assert.ok(sc.techniques.length, `${story.key} "${sc.name}" sin técnica`);
  });

  it('al menos el 90 % de los criterios está automatizado', () => {
    assert.ok(model.totals.automationPct >= 90, `automatización ${String(model.totals.automationPct)} %`);
  });
});
