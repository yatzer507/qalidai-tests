import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT, rules } from '../lib/rules';
import { buildModel } from '../quality/model';
import { JiraClient, jiraConfig } from './client';

/**
 * Publica en cada historia de Jira un comentario con su cobertura, riesgo y último resultado.
 * Si ya existe un comentario con el marcador de config/qa-rules.json, lo actualiza en lugar de duplicarlo.
 *   npm run jira:publish            (todas las historias de requirements/)
 *   npm run jira:publish -- SCRUM-8 (solo algunas)
 * Sin credenciales de Jira no falla: avisa y termina (útil en forks y en local).
 */
const cfg = jiraConfig();
if (!cfg.ok) {
  console.warn(`Publicación en Jira omitida: faltan ${cfg.missing.join(', ')}`);
  process.exit(0);
}

const only = process.argv.slice(2);
const model = buildModel();
const resultsFile = path.join(ROOT, 'reports', 'coverage', 'results.json');
const results = existsSync(resultsFile)
  ? (JSON.parse(readFileSync(resultsFile, 'utf8')) as {
      environment: string;
      generatedAt: string;
      stories: {
        key: string;
        status: string;
        riskMitigatedPct: number;
        acceptanceCriteria: { id: string; status: string }[];
      }[];
    })
  : undefined;

const jira = JiraClient.fromEnv();
const marker = rules.jira.commentMarker;
const runUrl = process.env.GITHUB_RUN_ID
  ? `${process.env.GITHUB_SERVER_URL ?? 'https://github.com'}/${process.env.GITHUB_REPOSITORY ?? ''}/actions/runs/${process.env.GITHUB_RUN_ID}`
  : undefined;
const repoUrl = process.env.GITHUB_REPOSITORY
  ? `${process.env.GITHUB_SERVER_URL ?? 'https://github.com'}/${process.env.GITHUB_REPOSITORY}/blob/main`
  : undefined;
const icon: Record<string, string> = {
  passed: '(/)',
  failed: '(x)',
  flaky: '(!)',
  manual: '(i)',
  'not-run': '(?)',
  skipped: '(?)',
};

for (const story of model.stories.filter((s) => !only.length || only.includes(s.key))) {
  const run = results?.stories.find((r) => r.key === story.key);
  const m = story.metrics;
  const findings = model.findings.filter((f) => f.story === story.key);
  const body = [
    `${marker} *Cobertura de QA generada automáticamente* (no editar a mano)`,
    '',
    `*Riesgo de la historia:* ${story.risk.level} (impacto ${String(story.risk.impact)} x probabilidad ${String(story.risk.probability)} = ${String(story.risk.score)})`,
    `*Criterios cubiertos:* ${String(m.acCovered)}/${String(m.acTotal)} · *automatizados:* ${String(m.automationPct)} % · *riesgo automatizado:* ${String(m.riskAutomatedPct)} %` +
      (run ? ` · *riesgo mitigado en ${results?.environment ?? ''}:* ${String(run.riskMitigatedPct)} %` : ''),
    `*Escenarios:* ${String(m.automatedScenarios)} automatizados (${String(m.automatedCases)} casos), ${String(m.manualScenarios)} manuales · ${String(m.happy)} happy / ${String(m.unhappy)} unhappy`,
    '',
    '||Criterio||Escenarios||Ejecución||Riesgo||Último resultado||',
    ...story.acceptanceCriteria.map((ac) => {
      const status = run?.acceptanceCriteria.find((a) => a.id === ac.id)?.status ?? 'not-run';
      return `|${ac.id}|${String(ac.scenarios.length)}|${ac.status}|${ac.risk}|${icon[status] ?? ''} ${status}|`;
    }),
    '',
    ...(findings.length
      ? ['*Hallazgos:*', ...findings.map((f) => `* ${f.level === 'error' ? '(x)' : '(!)'} ${f.message}`), '']
      : []),
    [
      repoUrl && story.scenarios[0] ? `[Ver .feature|${repoUrl}/${story.scenarios[0].file}]` : '',
      runUrl ? `[Ejecución en GitHub Actions|${runUrl}]` : '',
    ]
      .filter(Boolean)
      .join(' · '),
  ].join('\n');

  const existing = await jira.request<{ comments: { id: string; body: string }[] }>(
    'GET',
    `/rest/api/2/issue/${story.key}/comment?maxResults=100`,
  );
  const mine = existing.comments.find((c) => c.body.startsWith(marker));
  if (mine) {
    await jira.request('PUT', `/rest/api/2/issue/${story.key}/comment/${mine.id}`, { body });
    console.log(`${story.key}: comentario de cobertura actualizado`);
  } else {
    await jira.request('POST', `/rest/api/2/issue/${story.key}/comment`, { body });
    console.log(`${story.key}: comentario de cobertura creado`);
  }
}
