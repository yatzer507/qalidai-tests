import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  caseLabel,
  pickEvidence,
  priorityFor,
  severityFor,
  shortHash,
  splitSteps,
  type EvidenceFile,
} from '../lib/jira-format';
import { ROOT, rules } from '../lib/rules';
import { bugLayer } from '../lib/bug-draft';
import { addDraft } from '../lib/drafts-io';
import { errorSignature } from '../lib/triage';
import { buildModel, type ScenarioCoverage, type StoryCoverage } from '../quality/model';
import { createBug } from './bug-create';
import { JiraClient, jiraConfig, type JiraIssue } from './client';

/**
 * Sincroniza las pruebas con Jira como subtareas de cada historia.
 *
 *   npm run jira:sync -- --fase diseno SCRUM-11
 *       Una subtarea "[Caso] <escenario>" por escenario del .feature (crea o actualiza, no duplica), con criterios,
 *       técnica ISTQB, tags, riesgo, manual/automatizado y el Gherkin. Queda en "Por hacer".
 *
 *   npm run jira:sync -- --fase ejecucion SCRUM-11
 *       Además: estado de cada caso automatizado según el último resultado (pasó → Finalizado, falló → En curso),
 *       lee el estado de los casos manuales (QA los mueve a Finalizado), crea "[Ejecución] <ambiente> · <fecha>" con la
 *       tabla de resultados y la evidencia de cada caso (captura siempre; video, trace y logs si falló) y abre un bug
 *       con la plantilla ISTQB por cada caso automatizado que falló (o comenta en el que sigue abierto).
 *
 *   --solo-bugs   solo bugs y estado de los casos, sin subtarea de ejecución (regresión diaria).
 *   Si existe reports/triage/triage.json (npm run triage), no abre bugs para las clases de rules.triage.noBugFor
 *   (prueba rota, ambiente, inestable) y agrupa en un mismo bug los fallos con la misma firma de error.
 *   --solo-reclasificados   bugs solo de los fallos que el agente confirmó como del producto (`confirmed: true`),
 *                           para no volver a comentar los bugs que ya se procesaron en la misma ejecución.
 *   Bugs nuevos: con rules.bugs.draftFirst (por defecto) quedan como borrador en reports/bugs/borradores.json, con
 *   severidad, capa que falla y evidencia, hasta que una persona los apruebe (npm run bugs:aprobar). Comentar un bug
 *   que ya está abierto no necesita aprobación. --sin-borrador los crea directo (comportamiento anterior).
 *   --dry-run     escribe reports/jira/ y no llama a Jira.
 * Sin claves usa todas las historias de requirements/. Sin credenciales de Jira solo escribe reports/jira/.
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
  path: string;
}
interface Row {
  key: string;
  sc: ScenarioCoverage;
  status: Status;
  manualState?: string;
  bug?: string;
  ev: Evidence[];
}

const args = process.argv.slice(2);
const faseIndex = args.indexOf('--fase');
const fase = faseIndex >= 0 ? args[faseIndex + 1] : 'ejecucion';
if (fase !== 'diseno' && fase !== 'ejecucion') {
  console.error('Uso: --fase diseno|ejecucion');
  process.exit(1);
}
const dryRun = args.includes('--dry-run');
const onlyBugs = args.includes('--solo-bugs');
const onlyReclassified = args.includes('--solo-reclasificados');
// Borrador primero (rules.bugs.draftFirst): los bugs nuevos esperan aprobación humana; --sin-borrador los crea directo.
const draftFirst = rules.bugs.draftFirst && !args.includes('--sin-borrador');
const keys = args.filter((a) => /^[A-Z][A-Z0-9]+-\d+$/.test(a));

const triageFile = path.join(ROOT, 'reports', 'triage', 'triage.json');
const triage = new Map(
  existsSync(triageFile)
    ? (
        JSON.parse(readFileSync(triageFile, 'utf8')) as {
          items: {
            story: string;
            scenarioId: string;
            category: string;
            reason: string;
            confirmed?: boolean;
          }[];
        }
      ).items.map((i) => [`${i.story}|${i.scenarioId}`, i])
    : [],
);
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
const server = process.env.GITHUB_SERVER_URL ?? 'https://github.com';
const runUrl = process.env.GITHUB_RUN_ID
  ? `${server}/${process.env.GITHUB_REPOSITORY ?? ''}/actions/runs/${process.env.GITHUB_RUN_ID}`
  : undefined;
const branch = [process.env.GITHUB_HEAD_REF, process.env.GITHUB_REF_NAME].find(Boolean) ?? 'main';
const repoUrl = process.env.GITHUB_REPOSITORY
  ? `${server}/${process.env.GITHUB_REPOSITORY}/blob/${branch}`
  : undefined;
const commit = process.env.GITHUB_SHA?.slice(0, 7);

const cfg = jiraConfig();
if (!dryRun && !cfg.ok) console.warn(`Sincronización con Jira omitida: faltan ${cfg.missing.join(', ')}`);
const jira = !dryRun && cfg.ok ? JiraClient.fromEnv() : undefined;
const outDir = path.join(ROOT, 'reports', 'jira');
mkdirSync(outDir, { recursive: true });

const tagLabels = (sc: ScenarioCoverage, story: StoryCoverage) =>
  sc.tags.map((t) => t.replace(/^@/, '')).filter((t) => t !== story.key);

function caseDescription(story: StoryCoverage, sc: ScenarioCoverage): string {
  const acs = story.acceptanceCriteria.filter((a) => sc.acs.includes(a.id));
  return [
    `*Historia:* ${story.key} · *Ejecución:* ${sc.execution === 'manual' ? 'manual (QA)' : 'automatizada'} · *Tipos:* ${sc.types.join(', ')}`,
    `*Camino:* ${sc.path === 'happy' ? 'positivo' : 'negativo'} · *Técnica ISTQB:* ${sc.techniques.join(', ') || '-'} · *Suites:* ${sc.suites.join(', ')}`,
    `*Crítico:* ${sc.critical ? 'sí' : 'no'} · *Riesgo:* ${sc.risk.level} (${String(sc.risk.impact)} x ${String(sc.risk.probability)} = ${String(sc.risk.score)}) · *Casos (filas):* ${String(sc.cases)}`,
    ...(sc.sharedWith.length ? [`*Reutilizado también por:* ${sc.sharedWith.join(', ')}`] : []),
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
      ? '_Caso manual: QA lo ejecuta siguiendo los pasos, adjunta la evidencia y mueve esta subtarea a Finalizado (o abre un bug)._'
      : '_Caso automatizado: su estado lo actualiza el pipeline en cada ejecución._',
  ].join('\n');
}

async function upsertCase(
  story: StoryCoverage,
  sc: ScenarioCoverage,
  existing: JiraIssue[],
): Promise<JiraIssue | string> {
  const label = caseLabel(st.testCaseLabel, story.key, sc.name);
  const fields = {
    summary: `${st.testCasePrefix} ${sc.name}`.slice(0, 255),
    labels: [st.testCaseLabel, label, ...tagLabels(sc, story)],
    description: caseDescription(story, sc),
  };
  const found = existing.find((i) => i.fields.labels?.includes(label));
  if (!jira) return found ?? `(${label})`;
  if (found) {
    await jira.request('PUT', `/rest/api/2/issue/${found.key}`, { fields });
    return found;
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

function evidences(runs: Run[], failed: boolean, budget: number): Evidence[] {
  const files: EvidenceFile[] = runs.flatMap((r) =>
    (r.attachments ?? [])
      .filter((a) => existsSync(a.path))
      .map((a) => ({ ...a, name: `${r.project}-${a.name}`, size: statSync(a.path).size, failed })),
  );
  return pickEvidence(files, budget).map((f) => ({
    filename: `${f.name}${path.extname(f.path) && !f.name.endsWith(path.extname(f.path)) ? path.extname(f.path) : ''}`,
    contentType: f.contentType,
    data: readFileSync(f.path),
    path: f.path,
  }));
}

/** Etiquetas del bug (por caso y por firma del error) y el bug abierto que ya las tenga, si existe. */
async function openBugFor(story: StoryCoverage, sc: ScenarioCoverage, res: ScenarioResult) {
  const label = `${rules.bugs.label}-${shortHash(`${story.key}|${sc.name}`)}`;
  const signature = errorSignature(res.runs.find((r) => r.error)?.error);
  const firma = signature
    ? `${rules.triage.signatureLabel}-${shortHash(`${story.key}|${signature}`)}`
    : undefined;
  // Mismo caso o misma causa (firma del error en la misma historia): se comenta el bug abierto en lugar de duplicarlo.
  const byLabel = firma ? `labels in ("${label}", "${firma}")` : `labels = "${label}"`;
  const open = jira
    ? await jira.search(`project = ${project} AND ${byLabel} AND statusCategory != Done`)
    : [];
  return { label, firma, existing: open.at(0) };
}

function bugDescription(
  story: StoryCoverage,
  sc: ScenarioCoverage,
  caseKey: string,
  res: ScenarioResult,
  ev: Evidence[],
) {
  const severity = severityFor(sc.risk.level, sc.critical);
  const failing = res.runs.filter((r) => r.status === 'failed').map((r) => r.project);
  const error = res.runs.find((r) => r.error)?.error ?? 'Sin mensaje de error.';
  const capa = bugLayer({ tags: sc.tags, projects: failing, error });
  const { preconditions, actions, expected } = splitSteps(sc.steps);
  const description = [
    `h3. Resumen`,
    `El caso "${sc.name}" de ${story.key} falla en ${env}.`,
    `h3. Clasificación`,
    `*Severidad:* ${severity} · *Prioridad:* ${priorityFor(severity)} · *Riesgo:* ${sc.risk.level} (${String(sc.risk.score)}) · *Camino crítico:* ${sc.critical ? 'sí' : 'no'}`,
    `*Capa que falla:* ${capa.layer} (${capa.reason})`,
    `h3. Ambiente`,
    `*Ambiente:* ${env} · *Proyectos que fallan:* ${failing.join(', ')} de ${res.runs.map((r) => r.project).join(', ')}${commit ? ` · *Commit:* ${commit}` : ''}`,
    `h3. Trazabilidad`,
    `*Historia:* ${story.key} · *Criterios:* ${sc.acs.join(', ')} · *Caso:* ${caseKey} · *Técnica:* ${sc.techniques.join(', ') || '-'}`,
    `h3. Precondiciones`,
    ...(preconditions.length ? preconditions.map((p) => `* ${p}`) : ['* (ninguna)']),
    `h3. Pasos para reproducir`,
    ...actions.map((a, i) => `${String(i + 1)}. ${a}`),
    `h3. Resultado esperado`,
    ...expected.map((e) => `* ${e}`),
    `h3. Resultado obtenido`,
    `{noformat}\n${error}\n{noformat}`,
    `h3. Evidencia`,
    `Adjunta: captura${ev.some((e) => e.contentType.includes('zip')) ? ', trace (ábrelo en trace.playwright.dev)' : ''}${ev.some((e) => e.contentType.startsWith('video/')) ? ', video' : ''} y logs.${runUrl ? ` Reporte Allure y HTML: [GitHub Actions|${runUrl}].` : ''}`,
    '_Creado por qalidai-tests. Se reutiliza mientras siga abierto._',
  ].join('\n');
  return { severity, failing, capa, description };
}

async function ensureBug(
  story: StoryCoverage,
  sc: ScenarioCoverage,
  caseKey: string,
  res: ScenarioResult,
  ev: Evidence[],
) {
  if (!rules.bugs.enabled) return undefined;
  const { label, firma, existing } = await openBugFor(story, sc, res);
  const { severity, failing, capa, description } = bugDescription(story, sc, caseKey, res, ev);
  if (jira && existing) {
    await jira.request('POST', `/rest/api/2/issue/${existing.key}/comment`, {
      body: `Volvió a fallar en *${env}* (${failing.join(', ')}): "${sc.name}"${runUrl ? ` · [ejecución|${runUrl}]` : ''}.`,
    });
    return existing.key;
  }
  const labels = [
    rules.bugs.label,
    label,
    ...(firma ? [firma] : []),
    `env-${env}`,
    `risk-${sc.risk.level}`,
    `severidad-${severity.toLowerCase()}`,
    `capa-${capa.layer}`,
  ];
  const summary = `[Falla automatizada] ${story.key} · ${sc.name}`;
  // Borrador primero: el bug queda en reports/bugs/borradores.json hasta que una persona lo apruebe.
  if (draftFirst) {
    const now = new Date().toISOString();
    addDraft({
      id: label,
      origin: 'ejecucion',
      status: 'borrador',
      createdAt: now,
      updatedAt: now,
      story: story.key,
      scenario: sc.name,
      caseKey,
      layer: capa.layer,
      layerReason: capa.reason,
      severity,
      priority: priorityFor(severity),
      summary,
      description,
      labels,
      links: [story.key, caseKey],
      evidence: ev.map((e) => ({ name: e.filename, path: e.path, contentType: e.contentType })),
      runUrl,
      occurrences: 1,
    });
    console.log(`  Borrador de bug ${label} (${severity}, capa ${capa.layer}): ${sc.name}`);
    return `borrador:${label}`;
  }
  if (!jira) return undefined;
  const key = await createBug(jira, {
    summary,
    description,
    labels,
    priority: priorityFor(severity),
    links: [story.key, caseKey],
    evidence: ev.map((e) => ({ name: e.filename, data: e.data, contentType: e.contentType })),
  });
  console.log(`  Bug ${key} (${severity}) creado: ${sc.name}`);
  return key;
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
const exported: unknown[] = [];
for (const story of model.stories.filter((s) => !keys.length || keys.includes(s.key))) {
  const run = results?.stories.find((r) => r.key === story.key);
  const executed = run?.scenarios.some((s) => !['manual', 'not-run', 'skipped'].includes(s.status));
  if (fase === 'ejecucion' && !executed) continue;
  console.log(story.key);

  const existing = jira ? await jira.search(`parent = ${story.key} AND labels = "${st.testCaseLabel}"`) : [];
  let budget = st.maxEvidenceBytes;
  const rows: Row[] = [];
  // Primero los fallidos, para que su evidencia entre en el presupuesto.
  const ordered = [...story.scenarios].sort((a, b) => {
    const fa = run?.scenarios.find((r) => r.id === a.id)?.status === 'failed' ? 0 : 1;
    const fb = run?.scenarios.find((r) => r.id === b.id)?.status === 'failed' ? 0 : 1;
    return fa - fb;
  });
  for (const sc of ordered) {
    const issue = await upsertCase(story, sc, existing);
    const caseKey = typeof issue === 'string' ? issue : issue.key;
    const res = run?.scenarios.find((r) => r.id === sc.id);
    const status: Status = fase === 'diseno' ? 'not-run' : (res?.status ?? 'not-run');
    const ev = fase === 'ejecucion' && res ? evidences(res.runs, status === 'failed', budget) : [];
    budget -= ev.reduce((n, e) => n + e.data.length, 0);
    const triaged = triage.get(`${story.key}|${sc.id}`);
    const skipBug =
      (triaged !== undefined && rules.triage.noBugFor.includes(triaged.category)) ||
      (onlyReclassified && !triaged?.confirmed);
    if (status === 'failed' && skipBug)
      console.log(
        `  Sin bug (${triaged ? `${triaged.category}: ${triaged.reason}` : 'no reclasificado'}): ${sc.name}`,
      );
    const bug =
      status === 'failed' && res && !skipBug ? await ensureBug(story, sc, caseKey, res, ev) : undefined;
    const manualState =
      sc.execution === 'manual' && typeof issue !== 'string' ? issue.fields.status.name : undefined;
    if (jira && fase === 'ejecucion' && sc.execution === 'automated') {
      const target =
        status === 'passed' || status === 'flaky'
          ? st.status.passed
          : status === 'failed'
            ? st.status.failed
            : undefined;
      if (target) await jira.transitionTo(caseKey, target).catch(() => false);
    }
    rows.push({ key: caseKey, sc, status, manualState, bug, ev });
  }
  rows.sort((a, b) => story.scenarios.indexOf(a.sc) - story.scenarios.indexOf(b.sc));

  let execKey: string | undefined;
  const manual = rows.filter((r) => r.sc.execution === 'manual');
  const manualDone = manual.filter((r) => r.manualState === st.status.passed).length;
  if (fase === 'ejecucion' && !onlyBugs && run) {
    const date = (results?.generatedAt ?? new Date().toISOString()).slice(0, 16).replace('T', ' ');
    const failed = rows.filter((r) => r.status === 'failed');
    const description = [
      `*Ambiente:* ${env} · *Fecha:* ${date} UTC · *Riesgo mitigado:* ${String(run.riskMitigatedPct)} %${commit ? ` · *Commit:* ${commit}` : ''}`,
      `*Automatizados:* ${String(rows.filter((r) => r.status === 'passed' || r.status === 'flaky').length)} pasaron, ${String(failed.length)} fallaron · *Manuales:* ${String(manualDone)}/${String(manual.length)} ejecutados por QA`,
      ...(runUrl
        ? [`*Ejecución:* [GitHub Actions|${runUrl}] (Allure, HTML, trace y video en los artefactos)`]
        : []),
      '',
      '||Caso||Escenario||Criterios||Técnica||Ejecución||Resultado||Evidencia||Bug||',
      ...rows.map((r) => {
        const result =
          r.sc.execution === 'manual'
            ? `(i) manual: ${r.manualState ?? 'pendiente'}`
            : `${icon[r.status]} ${r.status}`;
        return `|${r.key}|${r.sc.name.replaceAll('|', '/')}|${r.sc.acs.join(', ')}|${r.sc.techniques.join(', ') || ' '}|${r.sc.execution}|${result}|${r.ev.map((e) => e.filename).join(', ') || ' '}|${r.bug ?? ' '}|`;
      }),
      '',
      failed.length
        ? `*Fallaron ${String(failed.length)} caso(s).* Bugs enlazados y evidencia adjunta.`
        : '*Todos los casos automatizados pasaron.* Evidencia adjunta.',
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
        r.ev.map((e) => ({
          name: `${r.key.replace(/[()]/g, '')}-${e.filename}`,
          data: e.data,
          contentType: e.contentType,
        })),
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

  const entry = {
    story: story.key,
    summary: story.summary,
    fase,
    environment: env,
    execution: execKey,
    url: jira ? jira.browseUrl(story.key) : undefined,
    cases: rows.map((r) => ({
      key: r.key,
      name: r.sc.name,
      execution: r.sc.execution,
      path: r.sc.path,
      acs: r.sc.acs,
      techniques: r.sc.techniques,
      types: r.sc.types,
      risk: r.sc.risk.level,
      critical: r.sc.critical,
      sharedWith: r.sc.sharedWith,
      status: r.status,
      manualState: r.manualState,
      bug: r.bug,
      evidences: r.ev.map((e) => e.filename),
    })),
  };
  exported.push(entry);
  writeFileSync(path.join(outDir, `${story.key}.json`), `${JSON.stringify(entry, null, 2)}\n`);
  const failedCount = rows.filter((r) => r.status === 'failed').length;
  summary.push(
    `${story.key}: ${String(rows.length)} casos${execKey ? ` · ejecución ${execKey}` : ''}${failedCount ? ` · ${String(failedCount)} fallidos` : ''}${manual.length ? ` · manuales ${String(manualDone)}/${String(manual.length)}` : ''}${jira ? '' : ' (sin Jira)'}`,
  );
}

// Resumen para el dashboard (pestaña Historias de Jira): casos, bugs y ejecuciones por historia.
writeFileSync(
  path.join(outDir, 'jira.json'),
  `${JSON.stringify({ generatedAt: new Date().toISOString(), stories: exported }, null, 2)}\n`,
);
console.log(summary.length ? summary.join('\n') : 'No hay historias para sincronizar.');
