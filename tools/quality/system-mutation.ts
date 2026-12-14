import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { SUT_MUTANTS } from '../../src/sut/shop-service';
import {
  classify,
  countResults,
  detectionRate,
  mergeRuns,
  mutationReport,
  type MutantResult,
} from '../lib/system-mutation';

/**
 * Mutación de sistema (npm run mutacion:sistema).
 *   Servicio de referencia (memoria): QA_SUT_MUTANTE apaga un control (idempotencia, BOLA, BFLA, escape, límites...).
 *   UI (--ui): saucedemo trae usuarios con fallos sembrados (problem_user, error_user, performance_glitch_user,
 *   visual_user); se corre la suite UI con STANDARD_USER cambiado por cada uno.
 * Falla si la detección queda por debajo de --umbral (por defecto 85 %).
 */
const { values } = parseArgs({
  options: {
    ui: { type: 'boolean', default: false },
    umbral: { type: 'string', default: '85' },
    mutante: { type: 'string', multiple: true },
  },
});

const UI_USERS = ['problem_user', 'error_user', 'performance_glitch_user', 'visual_user'];
const OUT = 'reports/mutation-sistema';
// Se lanza con el mismo node y la CLI local de Playwright (sin depender del PATH).
const PLAYWRIGHT_CLI = createRequire(import.meta.url).resolve('@playwright/test/cli');
mkdirSync(OUT, { recursive: true });

function run(project: string, mutant: string, env: Record<string, string>, grep?: string): MutantResult {
  const file = `${OUT}/${mutant}.json`;
  const args = [PLAYWRIGHT_CLI, 'test', `--project=${project}`, '--reporter=json', '--retries=0'];
  if (grep) args.push('--grep', grep);
  spawnSync(process.execPath, args, {
    env: { ...process.env, ...env, PLAYWRIGHT_JSON_OUTPUT_NAME: file },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const { total, failed } = countResults(JSON.parse(readFileSync(file, 'utf8')) as { suites?: [] });
  return classify({ mutant, project, total, failed: failed.length, detectedBy: failed });
}

const results: MutantResult[] = [];
const selected = values.mutante?.length
  ? SUT_MUTANTS.filter((m) => values.mutante?.includes(m))
  : SUT_MUTANTS;
for (const mutant of selected) {
  console.log(`Mutante del servicio: ${mutant}`);
  const env = { QA_SUT_MUTANTE: mutant, QA_CONNECTOR_SUT: 'memory' };
  // Los controles de seguridad (SCRUM-70) corren en el proyecto security.
  results.push(mergeRuns(run('integracion', mutant, env), run('security', mutant, env, '@SCRUM-70')));
}
if (values.ui) {
  for (const user of UI_USERS) {
    console.log(`Usuario con fallos de la app: ${user}`);
    results.push(run('ui-chromium', user, { STANDARD_USER: user }, '@regression'));
  }
}

const threshold = Number(values.umbral);
const report = mutationReport(results, threshold);
writeFileSync(`${OUT}/mutacion-sistema.md`, report);
writeFileSync(`${OUT}/mutacion-sistema.json`, JSON.stringify(results, null, 2));
console.log(report);
if (detectionRate(results) < threshold) {
  console.error(
    'La suite deja pasar controles apagados: revisa los mutantes que sobreviven y agrega escenarios.',
  );
  process.exit(1);
}
