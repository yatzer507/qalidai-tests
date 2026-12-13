import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/rules';
import { JiraClient, jiraConfig } from './client';

/**
 * Comenta en cada historia el resultado del agente de QA (PR abierto + informe reports/agent/<CLAVE>.md).
 *   npx tsx tools/jira/notify.ts SCRUM-11 SCRUM-12 --pr https://github.com/.../pull/7
 * Sin credenciales de Jira solo avisa.
 */
const args = process.argv.slice(2);
const prIndex = args.indexOf('--pr');
const pr = prIndex >= 0 ? args[prIndex + 1] : undefined;
const keys = args.filter(
  (a, i) => !a.startsWith('--') && i !== prIndex + 1 && /^[A-Z][A-Z0-9]+-\d+$/.test(a),
);

const cfg = jiraConfig();
if (!cfg.ok) {
  console.warn(`Aviso en Jira omitido: faltan ${cfg.missing.join(', ')}`);
  process.exit(0);
}
const jira = JiraClient.fromEnv();
const runUrl = process.env.GITHUB_RUN_ID
  ? `${process.env.GITHUB_SERVER_URL ?? 'https://github.com'}/${process.env.GITHUB_REPOSITORY ?? ''}/actions/runs/${process.env.GITHUB_RUN_ID}`
  : undefined;

for (const key of keys) {
  const reportFile = path.join(ROOT, 'reports', 'agent', `${key}.md`);
  const report = existsSync(reportFile) ? readFileSync(reportFile, 'utf8').trim() : '';
  const blocked = /^##\s*Bloqueos/im.test(report);
  const body = [
    `*Agente de QA:* ${blocked ? 'la historia tiene bloqueos para probarse (ver preguntas abajo).' : 'pruebas generadas.'}`,
    pr ? `*Pull request para revisar:* [${pr}|${pr}]` : '',
    runUrl ? `*Ejecución del agente:* [GitHub Actions|${runUrl}]` : '',
    report ? `\n{noformat}\n${report.slice(0, 20000)}\n{noformat}` : '',
    '_Al fusionar el PR, el CI publica los Tests y la ejecución en Xray._',
  ]
    .filter(Boolean)
    .join('\n');
  await jira.request('POST', `/rest/api/2/issue/${key}/comment`, { body });
  console.log(`Comentario del agente publicado en ${key}`);
}
