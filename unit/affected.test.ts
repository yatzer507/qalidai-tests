import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { affectedTests, grepFor, type AffectedInput } from '../tools/lib/affected';

const scenarios = [
  {
    file: 'features/SCRUM-9-ordenar.feature',
    tags: ['@SCRUM-9', '@AC1'],
    stepTexts: ['ordena el catálogo por "precio"'],
  },
  {
    file: 'features/SCRUM-6-login.feature',
    tags: ['@SCRUM-6', '@AC1'],
    stepTexts: ['inicia sesión como "estandar"'],
  },
  {
    file: 'features/compartidos/carrito.feature',
    tags: ['@SCRUM-7', '@SCRUM-11', '@SCRUM-7.AC1'],
    stepTexts: ['agrega "mochila" al carrito'],
  },
];
const input = (files: string[], stepPatterns: Record<string, string[]> = {}): AffectedInput => ({
  files,
  scenarios,
  stepPatterns,
  matches: (p, t) => t.startsWith(p.split(' {')[0] ?? p),
});

describe('affectedTests', () => {
  test('un feature cambiado corre solo su historia', () => {
    const r = affectedTests(input(['features/SCRUM-9-ordenar.feature']));
    assert.equal(r.mode, 'subset');
    assert.deepEqual(r.stories, ['SCRUM-9']);
    assert.equal(r.perf, false);
  });
  test('un feature compartido corre todas sus historias, sin criterios calificados', () => {
    assert.deepEqual(affectedTests(input(['features/compartidos/carrito.feature'])).stories, [
      'SCRUM-11',
      'SCRUM-7',
    ]);
  });
  test('los requisitos de una historia la marcan como afectada', () => {
    assert.deepEqual(affectedTests(input(['requirements/SCRUM-6.json'])).stories, ['SCRUM-6']);
  });
  test('un archivo de pasos corre las historias que usan sus pasos', () => {
    const r = affectedTests(
      input(['src/steps/login.steps.ts'], { 'src/steps/login.steps.ts': ['inicia sesión como {string}'] }),
    );
    assert.deepEqual(r.stories, ['SCRUM-6']);
  });
  test('un archivo de pasos que no se liga a escenarios corre todo', () => {
    const r = affectedTests(
      input(['src/steps/otro.steps.ts'], { 'src/steps/otro.steps.ts': ['algo sin uso'] }),
    );
    assert.equal(r.mode, 'all');
  });
  test('page objects, datos o configuración corren todo', () => {
    for (const f of [
      'src/pages/LoginPage.ts',
      'data/qa/users.json',
      'playwright.config.ts',
      'package.json',
    ]) {
      assert.equal(affectedTests(input([f])).mode, 'all', f);
    }
  });
  test('solo documentación no corre pruebas', () => {
    const r = affectedTests(
      input(['docs/AGENTE-QA.md', 'README.md', '.claude/agents/agt-gov-pr-reviewer.md']),
    );
    assert.equal(r.mode, 'none');
    assert.equal(r.perf, false);
  });
  test('un script de k6 solo activa rendimiento', () => {
    const r = affectedTests(input(['perf/SCRUM-10-productos.k6.js']));
    assert.equal(r.mode, 'none');
    assert.equal(r.perf, true);
  });
});

describe('grepFor', () => {
  test('arma un grep que no confunde SCRUM-9 con SCRUM-90 ni con criterios calificados', () => {
    const re = new RegExp(grepFor(['SCRUM-9', 'SCRUM-58']));
    assert.ok(re.test('escenario @SCRUM-9 @AC1'));
    assert.ok(re.test('@SCRUM-58'));
    assert.ok(!re.test('@SCRUM-90'));
    assert.ok(!re.test('@SCRUM-9.AC1'));
  });
  test('sin historias no hay grep', () => {
    assert.equal(grepFor([]), '');
  });
});
