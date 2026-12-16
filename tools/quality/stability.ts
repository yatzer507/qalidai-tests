import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT, rules as qaRules } from '../lib/rules';
import { analyzeStability, scenarioKey, type HistoryRun, type RunStatus } from '../lib/stability';

/**
 * Detecta escenarios inestables con el historial del dashboard más la ejecución actual.
 *
 *   npm run estabilidad -- [--historial <qa/history.json>] [--strict]
 *
 * Escribe reports/estabilidad/estabilidad.{json,md}. Los inestables se ponen en cuarentena con el tag @flaky:
 * salen de las ejecuciones de PR (playwright.config.ts) y siguen corriendo en la regresión nocturna.
 * --strict sale con 1 si hay inestables nuevos (sin @flaky todavía).
 */
const args = process.argv.slice(2);
const histIdx = args.indexOf('--historial');
const historyFile =
  histIdx >= 0
    ? path.resolve(args[histIdx + 1] ?? '')
    : (process.env.QA_HISTORY_FILE ?? path.join(ROOT, '.dashboard-data', 'qa', 'history.json'));
const rules = qaRules.stability;

interface Results {
  stories: { key: string; scenarios: { name: string; status: RunStatus }[] }[];
}
interface Coverage {
  stories: { key: string; scenarios: { name: string; tags: string[] }[] }[];
}
const readJson = (file: string): unknown =>
  existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined;

const history = (readJson(historyFile) as HistoryRun[] | undefined) ?? [];
const results = readJson(path.join(ROOT, 'reports', 'coverage', 'results.json')) as Results | undefined;
const coverage = readJson(path.join(ROOT, 'reports', 'coverage', 'coverage.json')) as Coverage | undefined;

const current: HistoryRun | undefined = results && {
  id: 'actual',
  date: new Date().toISOString(),
  scenarios: Object.fromEntries(
    results.stories.flatMap((s) => s.scenarios.map((sc) => [scenarioKey(s.key, sc.name), sc.status])),
  ),
};
const runs = current ? [current, ...history] : history;
const quarantined = new Set(
  (coverage?.stories ?? []).flatMap((s) =>
    s.scenarios.filter((sc) => sc.tags.includes('@flaky')).map((sc) => scenarioKey(s.key, sc.name)),
  ),
);
const items = analyzeStability(runs, rules).map((i) => ({ ...i, quarantined: quarantined.has(i.id) }));
const unstable = items.filter((i) => i.unstable);
const newOnes = unstable.filter((i) => !i.quarantined);

const outDir = path.join(ROOT, 'reports', 'estabilidad');
mkdirSync(outDir, { recursive: true });
writeFileSync(
  path.join(outDir, 'estabilidad.json'),
  `${JSON.stringify({ generatedAt: new Date().toISOString(), runs: Math.min(runs.length, rules.window), rules, items }, null, 2)}\n`,
);
const row = (i: (typeof items)[number]) =>
  `| ${i.story} | ${i.name} | ${String(i.executed)} | ${String(i.failed)} | ${String(i.flaky)} | ${String(i.flips)} | ${i.quarantined ? 'en cuarentena' : 'nuevo'} |`;
const md = [
  `## Estabilidad (últimas ${String(Math.min(runs.length, rules.window))} ejecuciones)`,
  '',
  unstable.length
    ? [
        '| Historia | Escenario | Ejecuciones | Fallos | Flaky | Cambios | Estado |',
        '| --- | --- | --- | --- | --- | --- | --- |',
        ...unstable.map(row),
      ].join('\n')
    : 'Sin escenarios inestables.',
  '',
  newOnes.length
    ? `Pon \`@flaky\` en ${String(newOnes.length)} escenario(s) nuevo(s) y abre su reparación (agt-dgn-failure-triage).`
    : '',
].join('\n');
writeFileSync(path.join(outDir, 'estabilidad.md'), `${md}\n`);
console.log(md);
if (args.includes('--strict') && newOnes.length) process.exit(1);
