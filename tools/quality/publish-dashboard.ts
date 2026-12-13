import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/rules';
import { scenarioKey } from '../lib/stability';

/**
 * Copia cobertura y resultados a la rama dashboard-data (carpeta qa/) para el dashboard de qe-framework:
 *   qa/coverage.json  qa/results.json  qa/jira.json  qa/history.json  qa/runs/<id>/{coverage.md,manual-cases.md,traceability.csv}
 * Uso: tsx tools/quality/publish-dashboard.ts <carpeta-del-clon>
 */
const site = process.argv[2];
if (!site) throw new Error('Uso: publish-dashboard.ts <carpeta>');
const src = path.join(ROOT, 'reports', 'coverage');
const out = path.join(site, 'qa');
const runId = process.env.GITHUB_RUN_ID ?? `local-${String(Date.now())}`;
mkdirSync(path.join(out, 'runs', runId), { recursive: true });

for (const f of ['coverage.json', 'results.json']) {
  if (existsSync(path.join(src, f))) copyFileSync(path.join(src, f), path.join(out, f));
}
// Casos, ejecuciones y bugs sincronizados con Jira (npm run jira:sync): pestaña "Historias de Jira".
const jiraSummary = path.join(ROOT, 'reports', 'jira', 'jira.json');
if (existsSync(jiraSummary)) copyFileSync(jiraSummary, path.join(out, 'jira.json'));
// Cuarentena de inestables (npm run estabilidad) y semáforo de salida (npm run release:gate).
for (const [dir, f] of [
  ['estabilidad', 'estabilidad.json'],
  ['release', 'release.json'],
] as const) {
  const file = path.join(ROOT, 'reports', dir, f);
  if (existsSync(file)) copyFileSync(file, path.join(out, f));
}
for (const f of ['coverage.md', 'manual-cases.md', 'traceability.csv']) {
  if (existsSync(path.join(src, f))) copyFileSync(path.join(src, f), path.join(out, 'runs', runId, f));
}

interface Results {
  environment: string;
  stories: {
    key: string;
    status: string;
    riskMitigatedPct: number;
    scenarios: { name: string; status: string; runs: { status: string }[] }[];
  }[];
}
interface Coverage {
  totals: Record<string, number>;
}
const read = (f: string): unknown =>
  existsSync(path.join(src, f)) ? JSON.parse(readFileSync(path.join(src, f), 'utf8')) : undefined;
const results = read('results.json') as Results | undefined;
const coverage = read('coverage.json') as Coverage | undefined;
const runs = results?.stories.flatMap((s) => s.scenarios.flatMap((sc) => sc.runs)) ?? [];
const count = (status: string) => runs.filter((r) => r.status === status).length;
interface JiraSummary {
  stories: { cases: { execution: string; status: string; manualState?: string; bug?: string }[] }[];
}
const jira = existsSync(jiraSummary)
  ? (JSON.parse(readFileSync(jiraSummary, 'utf8')) as JiraSummary)
  : undefined;
const jiraCases = jira?.stories.flatMap((s) => s.cases) ?? [];

// p95 por historia (resúmenes de k6) para la tendencia de rendimiento del dashboard.
const k6Dir = path.join(ROOT, 'reports', 'k6');
const perf = existsSync(k6Dir)
  ? Object.fromEntries(
      readdirSync(k6Dir)
        .filter((f) => /^[A-Z][A-Z0-9]+-\d+\.json$/.test(f))
        .map(
          (f) => JSON.parse(readFileSync(path.join(k6Dir, f), 'utf8')) as { story: string; p95Ms?: number },
        )
        .filter((p) => typeof p.p95Ms === 'number')
        .map((p) => [p.story, Math.round(p.p95Ms ?? 0)]),
    )
  : {};

const entry = {
  id: runId,
  date: new Date().toISOString(),
  event: process.env.GITHUB_EVENT_NAME ?? 'local',
  environment: results?.environment ?? process.env.TEST_ENV ?? 'qa',
  projects: process.env.RUN_PROJECTS ?? 'all',
  grep: process.env.RUN_GREP ?? '',
  sha: process.env.GITHUB_SHA?.slice(0, 7),
  url: process.env.GITHUB_RUN_ID
    ? `${process.env.GITHUB_SERVER_URL ?? 'https://github.com'}/${process.env.GITHUB_REPOSITORY ?? ''}/actions/runs/${process.env.GITHUB_RUN_ID}`
    : undefined,
  totals: {
    passed: count('passed'),
    failed: count('failed'),
    flaky: count('flaky'),
    skipped: count('skipped'),
  },
  coverage: coverage?.totals,
  jira: jira
    ? {
        cases: jiraCases.length,
        manual: jiraCases.filter((c) => c.execution === 'manual').length,
        manualPending: jiraCases.filter((c) => c.execution === 'manual' && c.manualState !== 'Finalizado')
          .length,
        bugs: new Set(jiraCases.map((c) => c.bug).filter(Boolean)).size,
      }
    : undefined,
  stories:
    results?.stories.map((s) => ({ key: s.key, status: s.status, riskMitigatedPct: s.riskMitigatedPct })) ??
    [],
  // Estado por escenario ("<HISTORIA>::<nombre>"): base de npm run estabilidad.
  scenarios: Object.fromEntries(
    results?.stories.flatMap((s) => s.scenarios.map((sc) => [scenarioKey(s.key, sc.name), sc.status])) ?? [],
  ),
  perf,
};

const historyFile = path.join(out, 'history.json');
const history = existsSync(historyFile) ? (JSON.parse(readFileSync(historyFile, 'utf8')) as unknown[]) : [];
writeFileSync(historyFile, `${JSON.stringify([entry, ...history].slice(0, 200), null, 2)}\n`);
console.log(`Dashboard: ejecución ${runId} publicada en qa/`);
