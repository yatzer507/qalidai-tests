import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { shortHash } from '../lib/jira-format';
import { grepFor, retestTargets } from '../lib/retest';
import { ROOT, rules } from '../lib/rules';
import { buildModel } from '../quality/model';
import { JiraClient, jiraConfig } from './client';

/**
 * Retest de bugs corregidos (skill skl-gov-tracker-sync).
 *
 *   npm run retest                 lista los bugs en rules.bugs.retestStatus y los escenarios que los abrieron
 *   npm run retest -- --ejecutar   los vuelve a correr; si pasan, comenta y mueve el bug a retestPassedStatus; si
 *                                  fallan, comenta con el error y lo devuelve a retestFailedStatus
 *
 * Escribe reports/retest/retest.json. Nunca cierra un bug sin evidencia: la ejecución adjunta su reporte.
 */
const cfg = jiraConfig();
if (!cfg.ok) throw new Error(`Para el retest faltan ${cfg.missing.join(', ')}`);
const jira = JiraClient.fromEnv();
const run = process.argv.includes('--ejecutar');

const bugs = await jira.search(
  `project = ${rules.jira.project} AND labels = "${rules.bugs.label}" AND status = "${rules.bugs.retestStatus}"`,
);
const scenarios = buildModel().stories.flatMap((s) =>
  s.scenarios.map((sc) => ({ story: s.key, name: sc.name })),
);
const { targets, orphans } = retestTargets(
  bugs.map((b) => ({ key: b.key, labels: b.fields.labels ?? [] })),
  scenarios,
  (s) => `${rules.bugs.label}-${shortHash(`${s.story}|${s.name}`)}`,
);
const outDir = path.join(ROOT, 'reports', 'retest');
mkdirSync(outDir, { recursive: true });
const report: { bug: string; scenarios: string[]; result?: 'pasa' | 'falla' }[] = targets.map((t) => ({
  bug: t.bug,
  scenarios: t.scenarios.map((s) => `${s.story} · ${s.name}`),
}));
console.log(
  `${String(targets.length)} bug(s) para retest; ${String(orphans.length)} sin escenario: ${orphans.join(', ')}`,
);

if (run && targets.length) {
  // eslint-disable-next-line sonarjs/no-os-command-from-path -- npx del proyecto (node_modules/.bin)
  const gen = spawnSync('npx', ['bddgen'], { cwd: ROOT, stdio: 'inherit' });
  if (gen.status !== 0) throw new Error('bddgen falló');
  for (const [i, t] of targets.entries()) {
    // eslint-disable-next-line sonarjs/no-os-command-from-path -- npx del proyecto (node_modules/.bin)
    const res = spawnSync('npx', ['playwright', 'test', '--grep', grepFor(t.scenarios), '--retries=0'], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    const passed = res.status === 0;
    const entry = report[i];
    if (entry) entry.result = passed ? 'pasa' : 'falla';
    const tail = `${res.stdout}${res.stderr}`.slice(-1500);
    await jira.request('POST', `/rest/api/2/issue/${t.bug}/comment`, {
      body: passed
        ? `Retest OK en *${process.env.TEST_ENV ?? 'qa'}*: ${t.scenarios.map((s) => s.name).join(', ')} pasan.`
        : `Retest: sigue fallando en *${process.env.TEST_ENV ?? 'qa'}*.\n{noformat}\n${tail}\n{noformat}`,
    });
    await jira
      .transitionTo(t.bug, passed ? rules.bugs.retestPassedStatus : rules.bugs.retestFailedStatus)
      .catch(() => false);
    console.log(`${t.bug}: ${passed ? 'pasa' : 'falla'}`);
  }
}
writeFileSync(
  path.join(outDir, 'retest.json'),
  `${JSON.stringify({ generatedAt: new Date().toISOString(), report, orphans }, null, 2)}\n`,
);
