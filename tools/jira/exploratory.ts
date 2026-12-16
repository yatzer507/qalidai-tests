import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { countByKind, parseSession } from '../lib/exploration';
import { ROOT, rules } from '../lib/rules';
import { JiraClient, jiraConfig } from './client';

/**
 * Registra una sesión exploratoria como subtarea "[Exploración] <carta>" de la historia, con la nota adjunta.
 *
 *   npm run jira:exploracion -- SCRUM-11 --sesion reports/exploratorio/SCRUM-11-sesion-1.md [--dry-run]
 *
 * Los bugs no se abren aquí: el agente agt-exe-ui-exploratory los reproduce y los deja para jira:sync o una persona.
 * Sin credenciales de Jira (o con --dry-run) solo escribe reports/jira/<CLAVE>-exploracion.txt.
 */
const args = process.argv.slice(2);
const key = args.find((a) => /^[A-Z][A-Z0-9]+-\d+$/.test(a));
const sessionArg = args[args.indexOf('--sesion') + 1];
if (!key || !args.includes('--sesion') || !sessionArg) {
  console.error('Uso: npm run jira:exploracion -- <CLAVE> --sesion <nota.md> [--dry-run]');
  process.exit(2);
}
const sessionPath = path.resolve(ROOT, sessionArg);
if (!existsSync(sessionPath)) {
  console.error(`No existe la nota de sesión: ${sessionArg}`);
  process.exit(2);
}

const markdown = readFileSync(sessionPath, 'utf8');
const session = parseSession(markdown);
const counts = countByKind(session.findings);
const st = rules.subtasks;
const summary = `${st.explorationPrefix} ${session.charter || path.basename(sessionPath, '.md')}`.slice(
  0,
  255,
);
const description = [
  `*Carta:* ${session.charter || '(sin carta)'}`,
  `*Duración:* ${session.duration || '(sin dato)'}`,
  `*Hallazgos:* ${String(counts.bug)} bug(s), ${String(counts.pregunta)} pregunta(s), ${String(counts.idea)} idea(s)`,
  '',
  ...session.findings.map((f) => `* [${f.kind}] ${f.text}`),
  '',
  'Nota completa adjunta. Los bugs se registran aparte, reproducidos y con evidencia.',
].join('\n');

const outDir = path.join(ROOT, 'reports', 'jira');
mkdirSync(outDir, { recursive: true });
writeFileSync(path.join(outDir, `${key}-exploracion.txt`), `${summary}\n\n${description}\n`);

if (args.includes('--dry-run') || !jiraConfig().ok) {
  console.log(`Sin llamar a Jira: reports/jira/${key}-exploracion.txt`);
} else {
  const jira = JiraClient.fromEnv();
  const created = await jira.request<{ key: string }>('POST', '/rest/api/2/issue', {
    fields: {
      project: { key: key.split('-')[0] },
      parent: { key },
      issuetype: { name: st.issueType },
      summary,
      labels: [st.explorationLabel],
      description,
    },
  });
  await jira.attach(created.key, [
    { name: path.basename(sessionPath), data: Buffer.from(markdown), contentType: 'text/markdown' },
  ]);
  await jira.transitionTo(created.key, st.status.passed).catch(() => false);
  console.log(`${created.key} creada: ${jira.browseUrl(created.key)}`);
}
