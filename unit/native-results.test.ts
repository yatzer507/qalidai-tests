import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';
import {
  mergeReports,
  nativeProject,
  toPlaywrightJson,
  type NativeScenarioRun,
} from '../src/support/native-results';

/** Elemento i de una lista; falla la prueba si no existe. */
function at<T>(list: T[], i: number): T {
  const value = list[i];
  assert.ok(value !== undefined, `falta el elemento ${String(i)}`);
  return value;
}

const base: NativeScenarioRun = {
  name: 'Iniciar sesión en la app con credenciales válidas',
  featureFile: 'features/SCRUM-145-app-nativa.feature',
  feature: 'App móvil nativa',
  tags: ['@SCRUM-145', '@AC1', '@native'],
  passed: true,
  durationMs: 1234.6,
  attachments: [{ name: 'captura', contentType: 'image/png', path: 'reports/evidencias/1.png' }],
};

describe('native-results', () => {
  test('nombra el proyecto por plataforma y destino', () => {
    assert.equal(nativeProject('Android', false), 'native-android');
    assert.equal(nativeProject('iOS', true), 'native-browserstack-ios');
  });

  test('un escenario que pasa queda como expected, con duración y evidencia y sin error', () => {
    const report = toPlaywrightJson([base], 'native-android');
    const suite = at(report.suites, 0);
    const spec = at(suite.specs, 0);
    const test0 = at(spec.tests, 0);
    const result = at(test0.results, 0);
    assert.equal(suite.file, 'features/SCRUM-145-app-nativa.feature.spec.js');
    assert.equal(spec.title, base.name);
    assert.equal(test0.status, 'expected');
    assert.equal(test0.projectName, 'native-android');
    assert.equal(result.duration, 1235);
    assert.equal(result.error, undefined);
    assert.equal(result.attachments.length, 1);
  });

  test('un escenario que falla queda como unexpected con su mensaje; uno omitido como skipped', () => {
    const failed = { ...base, name: 'b', passed: false, error: 'No apareció la validación' };
    const noMessage = { ...base, name: 'c', passed: false };
    const skipped = { ...base, name: 'd', passed: false, skipped: true };
    const specs = at(toPlaywrightJson([failed, noMessage, skipped], 'p').suites, 0).specs;
    const run = (i: number) => at(at(specs, i).tests, 0);
    assert.equal(run(0).status, 'unexpected');
    assert.equal(at(run(0).results, 0).error?.message, 'No apareció la validación');
    assert.equal(at(run(1).results, 0).error?.message, 'Falló sin mensaje');
    assert.equal(run(2).status, 'skipped');
    assert.equal(at(run(2).results, 0).error, undefined);
  });

  test('agrupa por feature y une reportes parciales', () => {
    const other = { ...base, featureFile: 'features/otro.feature', feature: 'Otro' };
    const report = toPlaywrightJson([base, other, { ...base, name: 'x' }], 'p');
    assert.equal(report.suites.length, 2);
    assert.equal(at(report.suites, 0).specs.length, 2);
    assert.equal(at(report.suites, 1).title, 'Otro');
    assert.equal(mergeReports([report, report]).suites.length, 4);
  });
});
