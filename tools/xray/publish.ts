import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT, rules } from '../lib/rules';
import { JiraClient, jiraConfig } from '../jira/client';
import { buildModel, type ScenarioCoverage, type StoryCoverage } from '../quality/model';
import { XrayClient, xrayConfig } from './client';

/**
 * Lleva la ejecución a Jira/Xray:
 *  1. Bug automático por cada escenario automatizado que falló (reutiliza el abierto, no duplica), con captura y trace.
 *  2. Por cada historia ejecutada, una "Sub Test Execution" (hija de la historia) con un Test por escenario:
 *     Cucumber si es automatizado, Manual si no. Los Tests se crean solos la primera vez (match por resumen) y
 *     quedan enlazados a la historia ("tests"). Los fallos llevan el error, la evidencia y el bug.
 *
 *   npm run xray:publish                (todas las historias con resultados)
 *   npm run xray:publish -- SCRUM-8     (solo algunas)
 *   npm run xray:publish -- --dry-run   (solo escribe reports/xray/, no llama a Jira ni a Xray)
 *
 * Sin credenciales no falla: escribe reports/xray/ y avisa (útil en forks, PRs y en local).
 */
type Status = 'passed' | 'failed' | 'flaky' | 'skipped' | 'not-run' | 'manual';
interface Run {
  project: string;
  status: Status;
  error?: string;
  attachments?: { name: string; contentType: string; path: string }[];
}
interface ScenarioResult {
  id: string;
  name: string;
  status: Status;
  runs: Run[];
}
interface Results {
  environment: string;
  generatedAt: string;
  stories: { key: string; scenarios: ScenarioResult[] }[];
}
interface Evidence {
  filename: string;
  contentType: string;
  data: Buffer;
}

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const only = args.filter((a) => !a.startsWith('--'));

const resultsFile = path.join(ROOT, 'reports', 'coverage', 'results.json');
if (!existsSync(resultsFile)) {
  console.warn('Sin reports/coverage/results.json: ejecuta las pruebas y npm run results antes.');
  process.exit(0);
}
const results = JSON.parse(readFileSync(resultsFile, 'utf8')) as Results;
const model = buildModel();
const env = results.environment;
const project = rules.jira.project;
const runUrl = process.env.GITHUB_RUN_ID
  ? `${process.env.GITHUB_SERVER_URL ?? 'https://github.com'}/${process.env.GITHUB_REPOSITORY ?? ''}/actions/runs/${process.env.GITHUB_RUN_ID}`
  : undefined;

const jiraCfg = jiraConfig();
const xrayCfg = xrayConfig();
const jira = !dryRun && jiraCfg.ok ? JiraClient.fromEnv() : undefined;
const xray = !dryRun && xrayCfg.ok ? await XrayClient.fromEnv() : undefined;
if (!dryRun && !jiraCfg.ok) console.warn(`Bugs omitidos: faltan ${jiraCfg.missing.join(', ')}`);
if (!dryRun && !xrayCfg.ok) console.warn(`Importación a Xray omitida: faltan ${xrayCfg.missing.join(', ')}`);

const outDir = path.join(ROOT, 'reports', 'xray');
mkdirSync(outDir, { recursive: true });

/** Texto Gherkin del escenario tal como está en el .feature (con Ejemplos), sin la línea del título. */
function scenarioText(sc: ScenarioCoverage): { type: 'Scenario' | 'Scenario Outline'; text: string } {
  const lines = readFileSync(path.join(ROOT, sc.file), 'utf8').split(/\r?\n/);
  const header = lines[sc.line - 1] ?? '';
  const body: string[] = [];
  const nextBlock = /^\s*(Escenario|Esquema del escenario|Ejemplo|Regla|Antecedentes)\s*:/;
  for (const line of lines.slice(sc.line)) {
    if (nextBlock.test(line)) break;
    body.push(line);
  }
  // Quita tags, comentarios y líneas vacías que pertenecen al siguiente bloque.
  while (body.length && /^\s*(@|#|$)/.test(body.at(-1) ?? '')) body.pop();
  const indent = Math.min(...body.filter((l) => l.trim()).map((l) => l.search(/\S/)));
  return {
    type: /Esquema|Outline/i.test(header) ? 'Scenario Outline' : 'Scenario',
    text: body.map((l) => l.slice(Number.isFinite(indent) ? indent : 0)).join('\n'),
  };
}

/** Evidencias de los runs fallidos: primero capturas, luego trace y video, hasta el límite configurado. */
function evidences(runs: Run[]): Evidence[] {
  const order = (ct: string) => (ct.startsWith('image/') ? 0 : ct.includes('zip') ? 1 : 2);
  const files = runs
    .flatMap((r) => (r.attachments ?? []).map((a) => ({ ...a, project: r.project })))
    .filter((a) => existsSync(a.path))
    .sort((a, b) => order(a.contentType) - order(b.contentType));
  const out: Evidence[] = [];
  let total = 0;
  for (const f of files) {
    const size = statSync(f.path).size;
    if (total + size > rules.xray.maxEvidenceBytes) continue;
    total += size;
    out.push({
      filename: `${f.project}-${path.basename(f.path)}`,
      contentType: f.contentType,
      data: readFileSync(f.path),
    });
  }
  return out;
}

const xrayStatus = (s: Status) =>
  s === 'passed' || s === 'flaky' ? 'PASSED' : s === 'failed' ? 'FAILED' : 'TODO';

function runComment(res: ScenarioResult | undefined): string {
  if (!res) return 'Sin resultado en esta ejecución.';
  if (res.status === 'manual') return 'Caso manual: pendiente de ejecución por QA.';
  if (!res.runs.length) return 'No se ejecutó en esta corrida (filtro o proyecto no seleccionado).';
  const lines = res.runs.map((r) => `${r.project}: ${r.status}`);
  const error = res.runs.find((r) => r.error)?.error;
  return [
    ...lines,
    ...(res.status === 'flaky' ? ['Inestable: pasó al reintentar.'] : []),
    ...(error ? ['', error] : []),
  ].join('\n');
}

let bugIssueType: string | undefined;
async function ensureBug(story: StoryCoverage, sc: ScenarioCoverage, res: ScenarioResult, ev: Evidence[]) {
  if (!jira || !rules.bugs.enabled) return undefined;
  if (!bugIssueType) {
    const types = await jira.issueTypes(project);
    bugIssueType = rules.bugs.issueTypes.find((t) => types.includes(t)) ?? rules.bugs.fallbackIssueType;
    if (!rules.bugs.issueTypes.includes(bugIssueType))
      console.warn(
        `El proyecto no tiene ninguno de los tipos ${rules.bugs.issueTypes.join(', ')}: los bugs se crean como "${bugIssueType}".`,
      );
  }
  const id = createHash('sha1').update(`${story.key}|${sc.name}`).digest('hex').slice(0, 10);
  const label = `${rules.bugs.label}-${id}`;
  const open = await jira.search(`project = ${project} AND labels = "${label}" AND statusCategory != Done`);
  const existing = open[0];
  const failing = res.runs.filter((r) => r.status === 'failed').map((r) => r.project);
  if (existing) {
    await jira.request('POST', `/rest/api/2/issue/${existing.key}/comment`, {
      body: `Volvió a fallar en *${env}* (${failing.join(', ')})${runUrl ? ` · [ejecución|${runUrl}]` : ''}.`,
    });
    return existing.key;
  }
  const error = res.runs.find((r) => r.error)?.error ?? 'Sin mensaje de error.';
  const created = await jira.request<{ key: string }>('POST', '/rest/api/2/issue', {
    fields: {
      project: { key: project },
      issuetype: { name: bugIssueType },
      summary: `[Falla automatizada] ${story.key} · ${sc.name}`.slice(0, 255),
      labels: [rules.bugs.label, label, `env-${env}`, `risk-${sc.risk.level}`],
      description: [
        `*Historia:* ${story.key} · *Criterios:* ${sc.acs.join(', ')} · *Riesgo:* ${sc.risk.level}`,
        `*Escenario:* ${sc.name} (${sc.file}:${String(sc.line)})`,
        `*Ambiente:* ${env} · *Proyectos que fallan:* ${failing.join(', ')}`,
        runUrl
          ? `*Ejecución:* [GitHub Actions|${runUrl}] (reporte Allure, trace y video en los artefactos)`
          : '',
        '',
        '*Pasos*',
        `{code:gherkin}\n${sc.steps.join('\n')}\n{code}`,
        '*Error*',
        `{noformat}\n${error}\n{noformat}`,
        '_Creado automáticamente por qalidai-tests. Se reutiliza mientras siga abierto._',
      ].join('\n'),
    },
  });
  await jira
    .request('POST', '/rest/api/2/issueLink', {
      type: { name: rules.bugs.linkType },
      inwardIssue: { key: created.key },
      outwardIssue: { key: story.key },
    })
    .catch((e: unknown) => {
      console.warn(`No se pudo enlazar ${created.key} con ${story.key}: ${String(e)}`);
    });
  await jira
    .attach(
      created.key,
      ev.map((e) => ({ name: e.filename, data: e.data, contentType: e.contentType })),
    )
    .catch((e: unknown) => {
      console.warn(`No se pudo adjuntar la evidencia a ${created.key}: ${String(e)}`);
    });
  console.log(`Bug ${created.key} creado para "${sc.name}"`);
  return created.key;
}

const summary: string[] = [];
for (const story of model.stories.filter((s) => !only.length || only.includes(s.key))) {
  const run = results.stories.find((r) => r.key === story.key);
  const executed = run?.scenarios.some((s) => !['manual', 'not-run', 'skipped'].includes(s.status));
  if (!run || !executed) continue;

  const tests = [];
  for (const sc of story.scenarios) {
    const res = run.scenarios.find((r) => r.id === sc.id);
    const status: Status = res?.status ?? 'not-run';
    const ev = status === 'failed' || status === 'flaky' ? evidences(res?.runs ?? []) : [];
    const bug = status === 'failed' && res ? await ensureBug(story, sc, res, ev) : undefined;
    const manual = sc.execution === 'manual';
    const gherkin = manual ? undefined : scenarioText(sc);
    tests.push({
      testInfo: {
        projectKey: project,
        summary: `${story.key} · ${sc.name}`.slice(0, 255),
        testType: manual ? 'Manual' : 'Cucumber',
        requirementKeys: [story.key],
        labels: ['qalidai', ...sc.tags.map((t) => t.replace(/^@/, '')).filter((t) => t !== story.key)],
        ...(manual
          ? { steps: sc.steps.map((action) => ({ action })) }
          : { scenarioType: gherkin?.type, scenario: gherkin?.text }),
      },
      status: xrayStatus(status),
      comment: runComment(res),
      ...(bug ? { defects: [bug] } : {}),
      ...(ev.length
        ? {
            evidences: ev.map((e) => ({
              filename: e.filename,
              contentType: e.contentType,
              data: e.data.toString('base64'),
            })),
          }
        : {}),
    });
  }

  const date = results.generatedAt.slice(0, 16).replace('T', ' ');
  const info = {
    fields: {
      project: { key: project },
      parent: { key: story.key },
      issuetype: { name: rules.xray.subTestExecutionType },
      summary: `Ejecución ${env} · ${story.key} · ${date} UTC`,
      labels: ['qalidai', `env-${env}`],
      description: [
        `Ejecución automática de las pruebas de ${story.key} en el ambiente ${env}.`,
        runUrl ? `Detalle, Allure y evidencias: ${runUrl}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    },
    xrayFields: { environments: [env] },
  };
  const payload = { info: { summary: info.fields.summary }, tests };
  // Copia legible (sin el base64 de las evidencias) para el artefacto del CI.
  writeFileSync(
    path.join(outDir, `${story.key}.json`),
    `${JSON.stringify(
      {
        info,
        results: {
          ...payload,
          tests: tests.map((t) => ({ ...t, evidences: t.evidences?.map((e) => e.filename) })),
        },
      },
      null,
      2,
    )}\n`,
  );

  if (!xray) {
    summary.push(`${story.key}: ${String(tests.length)} tests preparados (sin importar)`);
    continue;
  }
  const exec = await xray.importExecution(info, payload);
  summary.push(`${story.key}: ${exec.key} con ${String(tests.length)} tests`);
}

console.log(summary.length ? summary.join('\n') : 'No hay historias con resultados para publicar.');
