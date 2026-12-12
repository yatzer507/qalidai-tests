import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { REQUIREMENTS_DIR } from '../lib/requirements';
import { rules } from '../lib/rules';
import { JiraClient, adfToMarkdown } from './client';
import { toRequirement } from './parse';

/**
 * Descarga historias de Jira y las guarda como requirements/<CLAVE>.json (+ .md legible).
 *   npm run jira:pull                       -> JQL por defecto de config/qa-rules.json
 *   npm run jira:pull -- SCRUM-6 SCRUM-8    -> claves concretas
 *   npm run jira:pull -- --jql "project = SCRUM AND sprint in openSprints()"
 */
const { values, positionals } = parseArgs({
  options: { jql: { type: 'string' } },
  allowPositionals: true,
});

const jql =
  values.jql ??
  (positionals.length ? `key in (${positionals.join(',')}) ORDER BY key ASC` : rules.jira.defaultJql);

const jira = JiraClient.fromEnv();
const issues = await jira.search(jql);
if (!issues.length) {
  console.error(`La consulta no devolvió historias: ${jql}`);
  process.exit(1);
}

mkdirSync(REQUIREMENTS_DIR, { recursive: true });
for (const issue of issues) {
  const markdown = adfToMarkdown(issue.fields.description);
  const req = toRequirement({
    key: issue.key,
    summary: issue.fields.summary,
    issueType: issue.fields.issuetype.name,
    status: issue.fields.status.name,
    labels: issue.fields.labels ?? [],
    markdown,
    ...(issue.fields.priority?.name ? { priority: issue.fields.priority.name } : {}),
    ...(issue.fields.parent?.key ? { epic: issue.fields.parent.key } : {}),
  });
  writeFileSync(path.join(REQUIREMENTS_DIR, `${req.key}.json`), `${JSON.stringify(req, null, 2)}\n`);
  writeFileSync(
    path.join(REQUIREMENTS_DIR, `${req.key}.md`),
    `# ${req.key}: ${req.summary}\n\n${markdown}\n`,
  );
  const warn = req.acceptanceCriteria.length ? '' : '  <- sin criterios de aceptación';
  console.log(
    `${req.key}  ${String(req.acceptanceCriteria.length)} AC  riesgo ${req.risk.level} (${String(req.risk.score)})  tipos: ${req.testTypes.join(', ')}${warn}`,
  );
}
