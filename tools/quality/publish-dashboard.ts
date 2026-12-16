import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { flowHtml, flowModel } from '../flow/generate';
import { mergeDraftFiles, type DraftFile } from '../lib/bug-draft';
import { DRAFTS_FILE } from '../lib/drafts-io';
import { evidenceToPrune, planEvidence, type ResultsLike } from '../lib/evidence-publish';
import { ROOT } from '../lib/rules';
import { scenarioKey } from '../lib/stability';

/**
 * Copia cobertura y resultados a la rama dashboard-data (carpeta qa/) para el dashboard de qe-framework:
 *   qa/coverage.json  qa/results.json  qa/jira.json  qa/history.json  qa/triage.json
 *   qa/runs/<id>/{coverage.md,manual-cases.md,traceability.csv,results.json}
 *   qa/runs/<id>/evidencias/*  (captura, video, trace y logs de cada escenario; se guardan las últimas 10 ejecuciones)
 *   qa/flujo.html  qa/flujo.json  (flujo del agente de QA generado desde el repo: vista "Flujo QA")
 *   qa/bugs-borrador.json  (bugs que esperan aprobación humana, unidos con los ya publicados)
 * Uso: tsx tools/quality/publish-dashboard.ts <carpeta-del-clon>
 */
const site = process.argv[2];
if (!site) throw new Error('Uso: publish-dashboard.ts <carpeta>');
const src = path.join(ROOT, 'reports', 'coverage');
const out = path.join(site, 'qa');
const runId = process.env.GITHUB_RUN_ID ?? `local-${String(Date.now())}`;
mkdirSync(path.join(out, 'runs', runId), { recursive: true });

if (existsSync(path.join(src, 'coverage.json')))
  copyFileSync(path.join(src, 'coverage.json'), path.join(out, 'coverage.json'));

// Resultados con su evidencia: los adjuntos se copian a qa/runs/<id>/evidencias/ y results.json queda con URLs
// relativas a la rama (el dashboard los muestra: captura, video, trace en trace.playwright.dev y logs).
if (existsSync(path.join(src, 'results.json'))) {
  const raw = JSON.parse(readFileSync(path.join(src, 'results.json'), 'utf8')) as ResultsLike;
  const size = (file: string) => (existsSync(file) ? statSync(file).size : undefined);
  const plan = planEvidence(raw, runId, size);
  for (const c of plan.copies) {
    mkdirSync(path.dirname(path.join(site, c.to)), { recursive: true });
    copyFileSync(c.from, path.join(site, c.to));
  }
  const text = `${JSON.stringify({ ...plan.results, runId }, null, 2)}\n`;
  writeFileSync(path.join(out, 'results.json'), text);
  writeFileSync(path.join(out, 'runs', runId, 'results.json'), text);
  console.log(`Dashboard: ${String(plan.copies.length)} archivo(s) de evidencia publicados`);
}
// Clasificación de fallos (npm run triage): producto, prueba, ambiente o inestable.
const triage = path.join(ROOT, 'reports', 'triage', 'triage.json');
if (existsSync(triage)) copyFileSync(triage, path.join(out, 'triage.json'));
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
// Flujo del agente (config/flujo-qa.json + agentes, skills y scripts del repo): siempre refleja lo último de main.
const flow = flowModel();
writeFileSync(path.join(out, 'flujo.json'), `${JSON.stringify(flow, null, 2)}\n`);
writeFileSync(path.join(out, 'flujo.html'), flowHtml(flow));
// Bugs en borrador: se unen con los ya publicados para no perder aprobados ni descartados.
if (existsSync(DRAFTS_FILE)) {
  const publishedFile = path.join(out, 'bugs-borrador.json');
  const readDrafts = (f: string) => JSON.parse(readFileSync(f, 'utf8')) as DraftFile;
  const merged = mergeDraftFiles(
    existsSync(publishedFile) ? readDrafts(publishedFile) : undefined,
    readDrafts(DRAFTS_FILE),
  );
  writeFileSync(publishedFile, `${JSON.stringify(merged, null, 2)}\n`);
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
const nextHistory = [entry, ...history].slice(0, 200);
writeFileSync(historyFile, `${JSON.stringify(nextHistory, null, 2)}\n`);

// La evidencia pesa: solo se conserva la de las 10 ejecuciones más nuevas (el resto sigue en Actions 30 días).
const runsDir = path.join(out, 'runs');
const withEvidence = readdirSync(runsDir).filter((d) => existsSync(path.join(runsDir, d, 'evidencias')));
const ids = nextHistory.map((h) => (h as { id: string }).id);
for (const id of evidenceToPrune(ids, withEvidence)) {
  rmSync(path.join(runsDir, id, 'evidencias'), { recursive: true, force: true });
}
console.log(`Dashboard: ejecución ${runId} publicada en qa/`);
