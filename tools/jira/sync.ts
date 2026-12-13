import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT, rules } from '../lib/rules';
import { buildModel, type ScenarioCoverage, type StoryCoverage } from '../quality/model';
import { JiraClient, jiraConfig, type JiraIssue } from './client';

/**
 * Sincroniza las pruebas con Jira como subtareas de cada historia.
 *
 *   npm run jira:sync -- --fase diseno SCRUM-11
 *       Un subtarea "[Caso] <escenario>" por escenario del .feature (crea o actualiza, no duplica), con criterios, tags,
 *       riesgo, manual/automatizado y el Gherkin. Queda en "Por hacer".
 *
 *   npm run jira:sync -- --fase ejecucion SCRUM-11
 *       Además: actualiza el estado de cada caso según el último resultado (pasó → Finalizado, falló → En curso),
 *       crea la subtarea "[Ejecución] <ambiente> · <fecha>" con la tabla de resultados y la evidencia adjunta,
 *       y abre un bug por cada caso automatizado que falló (o comenta en el que ya está abierto).
 *
 *   --solo-bugs   solo bugs y estado de los casos, sin subtarea de ejecución (regresión diaria).
 *   --dry-run     escribe reports/jira/<CLAVE>.json y no llama a Jira.
 * Sin claves usa todas las historias de requirements/. Sin credenciales de Jira solo escribe el dry run.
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
  stories: { key: string; riskMitigatedPct: number; scenarios: ScenarioResult[] }[];
}
interface Evidence {
  filename: string;
  contentType: string;
  data: Buffer;
}

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const faseIndex = args.indexOf('--fase');
const fase = faseIndex >= 0 ? args[faseIndex + 1] : 'ejecucion';
if (fase !== 'diseno' && fase !== 'ejecucion') {
  console.error('Uso: --fase diseno|ejecucion');
  process.exit(1);
}
const dryRun = flag('--dry-run');
const onlyBugs = flag('--solo-bugs');
const keys = args.filter((a) => /^[A-Z][A-Z0-9]+-\d+$/.test(a));

const resultsFile = path.join(ROOT, 'reports', 'coverage', 'results.json');
const results =
  fase === 'ejecucion' && existsSync(resultsFile)
    ? (JSON.parse(readFileSync(resultsFile, 'utf8')) as Results)
    : undefined;
if (fase === 'ejecucion' && !results) {
  console.warn('Sin reports/coverage/results.json: ejecuta las pruebas y npm run results antes.');
  process.exit(0);
}
const env = results?.environment ?? process.env.TEST_ENV ?? 'qa';
const model = buildModel();
const project = rules.jira.project;
const st = rules.subtasks;
const runUrl = process.env.GITHUB_RUN_ID
  ? `${process.env.GITHUB_SERVER_URL ?? 'https://github.com'}/${process.env.GITHUB_REPOSITORY ?? ''}/actions/runs/${process.env.GITHUB_RUN_ID}`
  : undefined;
const repoUrl = process.env.GITHUB_REPOSITORY
  ? `${process.env.GITHUB_SERVER_URL ?? 'https://github.com'}/${process.env.GITHUB_REPOSITORY}/blob/${[process.env.GITHUB_HEAD_REF, process.env.GITHUB_REF_NAME].find(Boolean) ?? 'main'}`
  : undefined;

const cfg = jiraConfig();
if (!dryRun && !cfg.ok) console.warn(`Sincronización con Jira omitida: faltan ${cfg.missing.join(', ')}`);
const jira = !dryRun && cfg.ok ? JiraClient.fromEnv() : undefined;
const outDir = path.join(ROOT, 'reports', 'jira');
mkdirSync(outDir, { recursive: true });

const hash = (text: string) => createHash('sha1').update(text).digest('hex').slice(0, 10);
const caseLabel = (story: StoryCoverage, sc: ScenarioCoverage) =>
  `${st.testCaseLabel}-${hash(`${story.key}|${sc.name}`)}`;
const tagLabels = (sc: ScenarioCoverage, story: StoryCoverage) =>
  sc.tags.map((t) => t.replace(/^@/, '')).filter((t) => t !== story.key);

function caseDescription(story: StoryCoverage, sc: ScenarioCoverage): string {
  const acs = story.acceptanceCriteria.filter((a) => sc.acs.includes(a.id));
  return [
    `*Historia:* ${story.key} · *Ejecución:* ${sc.execution === 'manual' ? 'manual (QA)' : 'automatizada'} · *Tipos:* ${sc.types.join(', ')}`,
    `*Camino:* ${sc.path} · *Suites:* ${sc.suites.join(', ')} · *Crítico:* ${sc.critical ? 'sí' : 'no'} · *Riesgo:* ${sc.risk.level} (${String(sc.risk.impact)} x ${String(sc.risk.probability)} = ${String(sc.risk.score)})`,
    `*Casos (filas de ejemplos):* ${String(sc.cases)}`,
    '',
    '*Criterios de aceptación*',
    ...acs.map((a) => `* ${a.id}: ${a.text}`),
    '',
    '*Escenario*',
    `{code:gherkin}\n${sc.steps.join('\n')}\n{code}`,
    repoUrl
      ? `[Ver en el .feature|${repoUrl}/${sc.file}#L${String(sc.line)}]`
      : `${sc.file}:${String(sc.line)}`,
    '',
    sc.execution === 'manual'
      ? '_Caso manual: QA lo ejecuta y mueve esta subtarea a Finalizado (o abre un bug)._'
      : '_Caso automatizado: su estado lo actualiza el pipeline en cada ejecución._',
  ].join('\n');
}

/** Busca (o crea) la subtarea del caso. Devuelve su clave. */
async function upsertCase(
  story: StoryCoverage,
  sc: ScenarioCoverage,
  existing: JiraIssue[],
): Promise<string> {
  const label = caseLabel(story, sc);
  const fields = {
    summary: `${st.testCasePrefix} ${sc.name}`.slice(0, 255),
    labels: [st.testCaseLabel, label, ...tagLabels(sc, story)],
    description: caseDescription(story, sc),
  };
  const found = existing.find((i) => i.fields.labels?.includes(label));
  if (!jira) return found?.key ?? `(${label})`;
  if (found) {
    await jira.request('PUT', `/rest/api/2/issue/${found.key}`, { fields });
    return found.key;
  }
  const created = await jira.request<{ key: string }>('POST', '/rest/api/2/issue', {
    fields: {
      ...fields,
      project: { key: project },
      parent: { key: story.key },
      issuetype: { name: st.issueType },
    },
  });
  console.log(`  ${created.key} creado: ${sc.name}`);
  return created.key;
}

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
    if (total + size > st.maxEvidenceBytes) continue;
    total += size;
    out.push({
      filename: `${f.project}-${path.basename(f.path)}`,
      contentType: f.contentType,
      data: readFileSync(f.path),
    });
  }
  return out;
}

let bugIssueType: string | undefined;
async function ensureBug(
  story: StoryCoverage,
  sc: ScenarioCoverage,
  caseKey: string,
  res: ScenarioResult,
  ev: Evidence[],
) {
  if (!jira || !rules.bugs.enabled) return undefined;
  if (!bugIssueType) {
    const types = await jira.issueTypes(project);
    bugIssueType = rules.bugs.issueTypes.find((t) => types.includes(t)) ?? rules.bugs.fallbackIssueType;
  }
  const label = `${rules.bugs.label}-${hash(`${story.key}|${sc.name}`)}`;
  const failing = res.runs.filter((r) => r.status === 'failed').map((r) => r.project);
  const open = await jira.search(`project = ${project} AND labels = "${label}" AND statusCategory != Done`);
  const existing = open[0];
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
        `*Historia:* ${story.key} · *Caso:* ${caseKey} · *Criterios:* ${sc.acs.join(', ')} · *Riesgo:* ${sc.risk.level}`,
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
  for (const other of [story.key, caseKey]) {
    if (other.startsWith('(')) continue;
    await jira
      .request('POST', '/rest/api/2/issueLink', {
        type: { name: rules.bugs.linkType },
        inwardIssue: { key: created.key },
        outwardIssue: { key: other },
      })
      .catch((e: unknown) => {
        console.warn(`No se pudo enlazar ${created.key} con ${other}: ${String(e)}`);
      });
  }
  await jira
    .attach(
      created.key,
      ev.map((e) => ({ name: e.filename, data: e.data, contentType: e.contentType })),
    )
    .catch((e: unknown) => {
      console.warn(`No se pudo adjuntar la evidencia a ${created.key}: ${String(e)}`);
    });
  console.log(`  Bug ${created.key} creado: ${sc.name}`);
  return created.key;
}

const icon: Record<Status, string> = {
  passed: '(/)',
  failed: '(x)',
  flaky: '(!)',
  manual: '(i)',
  'not-run': '(?)',
  skipped: '(?)',
};

const summary: string[] = [];
for (const story of model.stories.filter((s) => !keys.length || keys.includes(s.key))) {
  const run = results?.stories.find((r) => r.key === story.key);
  const executed = run?.scenarios.some((s) => !['manual', 'not-run', 'skipped'].includes(s.status));
  if (fase === 'ejecucion' && !executed) continue;
  console.log(story.key);

  const existing = jira ? await jira.search(`parent = ${story.key} AND labels = "${st.testCaseLabel}"`) : [];
  const rows: { key: string; sc: ScenarioCoverage; status: Status; bug?: string; ev: Evidence[] }[] = [];
  for (const sc of story.scenarios) {
    const caseKey = await upsertCase(story, sc, existing);
    const res = run?.scenarios.find((r) => r.id === sc.id);
    const status: Status = fase === 'diseno' ? 'not-run' : (res?.status ?? 'not-run');
    const ev = status === 'failed' ? evidences(res?.runs ?? []) : [];
    const bug = status === 'failed' && res ? await ensureBug(story, sc, caseKey, res, ev) : undefined;
    if (jira && fase === 'ejecucion' && sc.execution === 'automated') {
      const target =
        status === 'passed' || status === 'flaky'
          ? st.status.passed
          : status === 'failed'
            ? st.status.failed
            : undefined;
      if (target) await jira.transitionTo(caseKey, target).catch(() => false);
    }
    rows.push({ key: caseKey, sc, status, bug, ev });
  }

  let execKey: string | undefined;
  if (fase === 'ejecucion' && !onlyBugs && run) {
    const date = (results?.generatedAt ?? new Date().toISOString()).slice(0, 16).replace('T', ' ');
    const failed = rows.filter((r) => r.status === 'failed');
    const description = [
      `*Ambiente:* ${env} · *Fecha:* ${date} UTC · *Riesgo mitigado:* ${String(run.riskMitigatedPct)} %`,
      ...(runUrl
        ? [`*Ejecución:* [GitHub Actions|${runUrl}] (Allure, trace y video en los artefactos)`]
        : []),
      '',
      '||Caso||Escenario||Criterios||Ejecución||Resultado||Bug||',
      ...rows.map(
        (r) =>
          `|${r.key}|${r.sc.name.replaceAll('|', '/')}|${r.sc.acs.join(', ')}|${r.sc.execution}|${icon[r.status]} ${r.status}|${r.bug ?? ' '}|`,
      ),
      '',
      failed.length
        ? `*Fallaron ${String(failed.length)} caso(s).* La evidencia está adjunta.`
        : '*Todos los casos automatizados pasaron.*',
    ].join('\n');
    if (jira) {
      const created = await jira.request<{ key: string }>('POST', '/rest/api/2/issue', {
        fields: {
          project: { key: project },
          parent: { key: story.key },
          issuetype: { name: st.issueType },
          summary: `${st.executionPrefix} ${env} · ${date} UTC`,
          labels: [st.executionLabel, `env-${env}`],
          description,
        },
      });
      execKey = created.key;
      const files = rows.flatMap((r) =>
        r.ev.map((e) => ({ name: `${r.key}-${e.filename}`, data: e.data, contentType: e.contentType })),
      );
      await jira.attach(execKey, files).catch((e: unknown) => {
        console.warn(`No se pudo adjuntar la evidencia a ${String(execKey)}: ${String(e)}`);
      });
      await jira
        .transitionTo(execKey, failed.length ? st.status.failed : st.status.passed)
        .catch(() => false);
    }
    writeFileSync(path.join(outDir, `${story.key}-ejecucion.txt`), `${description}\n`);
  }

  writeFileSync(
    path.join(outDir, `${story.key}.json`),
    `${JSON.stringify(
      {
        fase,
        environment: env,
        execution: execKey,
        cases: rows.map((r) => ({
          key: r.key,
          name: r.sc.name,
          status: r.status,
          bug: r.bug,
          evidences: r.ev.map((e) => e.filename),
        })),
      },
      null,
      2,
    )}\n`,
  );
  const failedCount = rows.filter((r) => r.status === 'failed').length;
  summary.push(
    `${story.key}: ${String(rows.length)} casos${execKey ? ` · ejecución ${execKey}` : ''}${failedCount ? ` · ${String(failedCount)} fallidos` : ''}${jira ? '' : ' (sin Jira)'}`,
  );
}

console.log(summary.length ? summary.join('\n') : 'No hay historias para sincronizar.');
