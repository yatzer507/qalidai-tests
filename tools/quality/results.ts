import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/rules';
import { buildModel } from './model';

/**
 * Cruza la cobertura con los resultados de la ejecución (Playwright JSON + resúmenes de k6) y escribe
 * reports/coverage/results.json: estado por escenario, por criterio y por historia, y el riesgo mitigado
 * (criterios cuyo riesgo quedó cubierto por pruebas automatizadas que pasaron).
 */
type Status = 'passed' | 'failed' | 'flaky' | 'skipped' | 'not-run' | 'manual';

interface PwSpec {
  title: string;
  file: string;
  tags?: string[];
  tests: {
    projectName: string;
    status: 'expected' | 'unexpected' | 'flaky' | 'skipped';
    results?: {
      duration?: number;
      error?: { message?: string };
      attachments?: { name: string; contentType: string; path?: string; body?: string }[];
    }[];
  }[];
}

/** Evidencia de una ejecución que falló: mensaje de error y archivos (captura, video, trace). */
interface Run {
  project: string;
  status: Status;
  /** Duración del intento mostrado (ms) y reintentos usados. */
  duration?: number;
  retries?: number;
  error?: string;
  attachments?: { name: string; contentType: string; path: string }[];
}
interface PwSuite {
  title: string;
  specs?: PwSpec[];
  suites?: PwSuite[];
}

interface ScenarioResult {
  id: string;
  name: string;
  acs: string[];
  status: Status;
  runs: Run[];
}

const pwDir = path.join(ROOT, 'reports', 'json');
const k6Dir = path.join(ROOT, 'reports', 'k6');

function flatten(suite: PwSuite, parents: string[] = []): (PwSpec & { path: string[] })[] {
  const here = [...parents, suite.title];
  return [
    ...(suite.specs ?? []).map((s) => ({ ...s, path: here })),
    ...(suite.suites ?? []).flatMap((child) => flatten(child, here)),
  ];
}

/** reports/json/results.json en local; en CI cada job deja reports/json/<proyecto>/results.json. */
function jsonReports(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? jsonReports(path.join(dir, e.name))
      : e.name.endsWith('.json')
        ? [path.join(dir, e.name)]
        : [],
  );
}

const specs = jsonReports(pwDir).flatMap(
  (file) =>
    (JSON.parse(readFileSync(file, 'utf8')) as { suites?: PwSuite[] }).suites?.flatMap((s) => flatten(s)) ??
    [],
);
const k6 = existsSync(k6Dir)
  ? readdirSync(k6Dir)
      .filter((f) => f.endsWith('.json') && f !== 'summary.json')
      .map(
        (f) =>
          JSON.parse(readFileSync(path.join(k6Dir, f), 'utf8')) as {
            story: string;
            acs: string[];
            passed: boolean;
          },
      )
  : [];

const model = buildModel();
const combine = (list: Status[]): Status => {
  if (!list.length) return 'not-run';
  if (list.includes('failed')) return 'failed';
  if (list.includes('flaky')) return 'flaky';
  if (list.every((s) => s === 'skipped')) return 'skipped';
  return 'passed';
};
const fromPw = (s: PwSpec['tests'][number]['status']): Status =>
  s === 'expected' ? 'passed' : s === 'unexpected' ? 'failed' : s;
// Quita los códigos de color ANSI que Playwright deja en los mensajes de error.
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');
const evidenceDir = path.join(ROOT, 'reports', 'evidencias');
let evidenceSeq = 0;
/** Adjuntos con contenido en línea (logs de consola, red, API, BD) se guardan como archivo para subirlos a Jira. */
const toFiles = (
  attachments: NonNullable<NonNullable<PwSpec['tests'][number]['results']>[number]['attachments']>,
) =>
  attachments.flatMap((a) => {
    if (a.path) return [{ name: a.name, contentType: a.contentType, path: a.path }];
    if (!a.body) return [];
    mkdirSync(evidenceDir, { recursive: true });
    evidenceSeq += 1;
    const file = path.join(evidenceDir, `${String(evidenceSeq)}-${a.name.replace(/[^\w.-]+/g, '_')}`);
    writeFileSync(file, Buffer.from(a.body, 'base64'));
    return [{ name: a.name, contentType: a.contentType, path: file }];
  });

/** Pasó: evidencia ligera (captura y logs). Falló o inestable: además error, video y trace del intento fallido. */
const toRun = (t: PwSpec['tests'][number]): Run => {
  const status = fromPw(t.status);
  const results = t.results ?? [];
  if (status !== 'failed' && status !== 'flaky') {
    const last = results.at(-1);
    return {
      project: t.projectName,
      status,
      duration: last?.duration,
      retries: Math.max(0, results.length - 1),
      attachments: toFiles(last?.attachments ?? []).filter(
        (a) =>
          a.contentType.startsWith('image/') ||
          a.contentType === 'application/json' ||
          a.contentType === 'text/plain',
      ),
    };
  }
  const failedTry = results.find((r) => r.error) ?? results.at(-1);
  return {
    project: t.projectName,
    status,
    duration: failedTry?.duration,
    retries: Math.max(0, results.length - 1),
    error: failedTry?.error?.message?.replace(ANSI, '').slice(0, 2000),
    attachments: toFiles(failedTry?.attachments ?? []),
  };
};

const stories = model.stories.map((story) => {
  const scenarios = story.scenarios.map((sc): ScenarioResult => {
    if (sc.execution === 'manual')
      return { id: sc.id, name: sc.name, acs: sc.acs, status: 'manual', runs: [] };
    if (sc.types.includes('perf')) {
      const runs = k6.filter((r) => r.story === story.key && r.acs.some((a) => sc.acs.includes(a)));
      return {
        id: sc.id,
        name: sc.name,
        acs: sc.acs,
        status: combine(runs.map((r): Status => (r.passed ? 'passed' : 'failed'))),
        runs: runs.map((r) => ({ project: 'k6', status: r.passed ? 'passed' : 'failed' })),
      };
    }
    const file = path.basename(sc.file);
    const matching = specs.filter(
      (s) => s.file.endsWith(`${file}.spec.js`) && (s.title === sc.name || s.path.includes(sc.name)),
    );
    const runs = matching.flatMap((s) => s.tests.map(toRun));
    return { id: sc.id, name: sc.name, acs: sc.acs, status: combine(runs.map((r) => r.status)), runs };
  });
  const acs = story.acceptanceCriteria.map((ac) => {
    const own = scenarios.filter((s) => s.acs.includes(ac.id) && s.status !== 'manual');
    const status: Status = own.length ? combine(own.map((s) => s.status)) : ac.manual ? 'manual' : 'not-run';
    return { id: ac.id, text: ac.text, risk: ac.risk, score: ac.score, status };
  });
  const total = acs.reduce((n, a) => n + a.score, 0);
  const mitigated = acs
    .filter((a) => a.status === 'passed' || a.status === 'flaky')
    .reduce((n, a) => n + a.score, 0);
  return {
    key: story.key,
    summary: story.summary,
    status: combine(acs.filter((a) => a.status !== 'manual' && a.status !== 'not-run').map((a) => a.status)),
    riskMitigatedPct: total ? Math.round((mitigated / total) * 1000) / 10 : 100,
    acceptanceCriteria: acs,
    scenarios,
  };
});

const out = { generatedAt: new Date().toISOString(), environment: process.env.TEST_ENV ?? 'qa', stories };
mkdirSync(path.join(ROOT, 'reports', 'coverage'), { recursive: true });
writeFileSync(path.join(ROOT, 'reports', 'coverage', 'results.json'), `${JSON.stringify(out, null, 2)}\n`);
for (const s of stories) {
  const failed = s.acceptanceCriteria.filter((a) => a.status === 'failed').map((a) => a.id);
  console.log(
    `${s.key} ${s.status.padEnd(8)} riesgo mitigado ${String(s.riskMitigatedPct)} %${failed.length ? `  fallan: ${failed.join(', ')}` : ''}`,
  );
}
