/**
 * Onboarding de un QA o de un equipo: credenciales de Jira + tablero -> repo listo para usar.
 *
 *   npm run qa:init                         interactivo (pregunta lo que falte)
 *   npm run qa:init -- --project PAY --yes  sin preguntas (usa .env o variables del entorno)
 *   npm run qa:init -- --dry-run            muestra lo que cambiaría sin escribir nada
 *   opciones: --url <https://x.atlassian.net> --email <correo> --project <CLAVE> --kanban (JQL sin sprint)
 *
 * 1. Valida URL, email y token contra Jira (/myself). El token se guarda solo en .env (no se versiona).
 * 2. Lee del proyecto los tipos de issue y los estados del flujo.
 * 3. Ajusta config/qa-rules.json: proyecto, JQL, tipo de subtarea, estados de diseño/QA/final y tipo de bug.
 * 4. Imprime los comandos para cargar los secrets en GitHub y las reglas de Jira Automation que faltan.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { JiraClient } from '../jira/client';
import { loadLocalEnv } from '../lib/env';
import { applyDiscovery, normalizeJiraUrl, upsertEnv } from '../lib/onboarding';
import { ROOT, rules } from '../lib/rules';

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const dryRun = flag('dry-run');
const assumeYes = flag('yes');

loadLocalEnv();
const rl = assumeYes ? undefined : createInterface({ input: stdin, output: stdout });
async function ask(question: string, current?: string, secret = false): Promise<string> {
  if (!rl) {
    if (current) return current;
    throw new Error(`Falta "${question}" (pásalo como opción o en .env; con --yes no se pregunta).`);
  }
  const shown = current ? (secret ? ' [guardado]' : ` [${current}]`) : '';
  const answer = (await rl.question(`${question}${shown}: `)).trim();
  return answer || (current ?? '');
}

try {
  console.log('qalidai · onboarding del tablero de Jira\n');
  const url = normalizeJiraUrl(
    await ask('URL de Jira (https://<sitio>.atlassian.net)', opt('url') ?? process.env.JIRA_BASE_URL),
  );
  const email = await ask('Email de tu cuenta de Jira', opt('email') ?? process.env.JIRA_EMAIL);
  const token = await ask(
    'API token (https://id.atlassian.com/manage-profile/security/api-tokens)',
    process.env.JIRA_API_TOKEN ?? process.env.API_TOKEN_JIRA,
    true,
  );
  if (!email || !token) throw new Error('Email y token son obligatorios.');

  const jira = new JiraClient(url, `Basic ${Buffer.from(`${email}:${token}`).toString('base64')}`);
  const me = await jira.myself();
  console.log(`✓ Conectado como ${me.displayName}`);

  let project = opt('project') ?? (rules.jira.project || undefined);
  if (!assumeYes) {
    const list = await jira.projects();
    console.log(`\nProyectos visibles (${String(list.length)}):`);
    for (const p of list.slice(0, 30)) console.log(`  ${p.key.padEnd(10)} ${p.name}`);
    project = (await ask('\nClave del proyecto (tablero) a usar', project)).toUpperCase();
  }
  if (!project || !/^[A-Z][A-Z0-9_]+$/.test(project))
    throw new Error(`Clave de proyecto no válida: ${String(project)}`);

  const info = await jira.project(project);
  const statuses = await jira.projectStatuses(project);
  console.log(
    `✓ Proyecto ${info.key} · ${info.name} (${String(info.issueTypes.length)} tipos, ${String(statuses.length)} estados)`,
  );

  const { rules: next, warnings } = applyDiscovery(
    rules,
    { project, projectName: info.name, issueTypes: info.issueTypes, statuses },
    { sprint: !flag('kanban') },
  );
  console.log('\nConfiguración resultante (config/qa-rules.json):');
  console.log(`  JQL por defecto   ${next.jira.defaultJql}`);
  console.log(`  Subtareas         ${next.subtasks.issueType}`);
  console.log(`  Fase diseño       cuando la HU está en "${next.workflow.designStatus}"`);
  console.log(`  Fase QA           cuando la HU pasa a "${next.workflow.qaStatus}"`);
  console.log(`  Caso que pasa/falla ${next.subtasks.status.passed} / ${next.subtasks.status.failed}`);
  console.log(`  Bugs              ${next.bugs.issueTypes[0] ?? next.bugs.fallbackIssueType}`);
  for (const w of warnings) console.log(`  ! ${w}`);

  if (dryRun) {
    console.log('\n--dry-run: no se escribió nada.');
  } else {
    const envFile = path.join(ROOT, '.env');
    const current = existsSync(envFile)
      ? readFileSync(envFile, 'utf8')
      : readFileSync(path.join(ROOT, '.env.example'), 'utf8');
    writeFileSync(
      envFile,
      upsertEnv(current, { JIRA_BASE_URL: url, JIRA_EMAIL: email, JIRA_API_TOKEN: token }),
      {
        mode: 0o600,
      },
    );
    const rulesFile = path.join(ROOT, 'config', 'qa-rules.json');
    writeFileSync(rulesFile, `${JSON.stringify(next, null, 2)}\n`);
    console.log('\n✓ .env actualizado (no se versiona) y config/qa-rules.json ajustado al tablero.');
  }

  console.log(`
Siguientes pasos
  1. Revisa y versiona config/qa-rules.json (git diff) y corre: npm run qa:doctor
  2. Secrets del repositorio en GitHub (una vez por repo; el valor se pide por consola, no queda en el historial):
       gh secret set JIRA_EMAIL
       gh secret set API_TOKEN_JIRA
       gh variable set JIRA_BASE_URL --body "${url}"
       gh secret set ANTHROPIC_API_KEY      # si el agente es Claude
       gh secret set KIRO_API_KEY           # si el agente es Kiro (y: gh variable set QA_AI_PROVIDER --body kiro)
  3. Reglas de Jira Automation (docs/AGENTE-QA.md):
       HU en el sprint y en "${next.workflow.designStatus}"  -> repository_dispatch jira-qa (phase: diseno)
       HU pasa a "${next.workflow.qaStatus}"               -> repository_dispatch jira-qa (phase: automatizacion)
  4. Trae tus historias: npm run jira:pull  y diseña: /jira-a-pruebas <CLAVE> (Claude) o #qa-orquestador (Kiro)
`);
} catch (err) {
  console.error(`✕ ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
} finally {
  rl?.close();
}
