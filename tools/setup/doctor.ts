/**
 * Diagnóstico del entorno de un QA: npm run qa:doctor
 * Revisa Node, credenciales de Jira, el tablero (estados y tipos configurados), navegadores, k6 y el agente de IA.
 * Sale con código 1 si algo obligatorio falla, así sirve también como paso de CI.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { JiraClient, jiraConfig } from '../jira/client';
import { checkRulesAgainstBoard, type Check } from '../lib/onboarding';
import { ROOT, rules } from '../lib/rules';

const checks: Check[] = [];
const add = (c: Check) => checks.push(c);
const has = (cmd: string, args: string[]) => {
  try {
    return execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return undefined;
  }
};

const major = Number(process.versions.node.split('.')[0]);
add(
  major >= 22
    ? { name: 'Node.js', status: 'ok', detail: process.versions.node }
    : { name: 'Node.js', status: 'fail', detail: process.versions.node, fix: 'instala Node 22 (ver .nvmrc)' },
);
add(
  existsSync(path.join(ROOT, 'node_modules'))
    ? { name: 'Dependencias', status: 'ok', detail: 'node_modules' }
    : { name: 'Dependencias', status: 'fail', detail: 'faltan', fix: 'npm ci' },
);
add(
  existsSync(path.join(ROOT, '.husky', '_'))
    ? { name: 'Hooks de git (husky)', status: 'ok', detail: 'instalados' }
    : {
        name: 'Hooks de git (husky)',
        status: 'warn',
        detail: 'no instalados',
        fix: 'npm ci (corre prepare)',
      },
);

const pwCache = process.env.PLAYWRIGHT_BROWSERS_PATH ?? path.join(os.homedir(), '.cache', 'ms-playwright');
const browsers = existsSync(pwCache)
  ? readdirSync(pwCache).filter((d) => /^(chromium|firefox|webkit)-/.test(d))
  : [];
add(
  browsers.length
    ? { name: 'Navegadores Playwright', status: 'ok', detail: browsers.join(', ') }
    : {
        name: 'Navegadores Playwright',
        status: 'warn',
        detail: 'no encontrados',
        fix: 'npx playwright install',
      },
);
const k6 = has('k6', ['version']);
add(
  k6
    ? { name: 'k6', status: 'ok', detail: k6.split('\n')[0] ?? k6 }
    : {
        name: 'k6',
        status: 'warn',
        detail: 'no instalado (solo para @perf)',
        fix: 'https://grafana.com/docs/k6/latest/set-up/install-k6/',
      },
);

const cfg = jiraConfig();
if (!cfg.ok) {
  add({
    name: 'Credenciales de Jira',
    status: 'fail',
    detail: `faltan ${cfg.missing.join(', ')}`,
    fix: 'npm run qa:init',
  });
} else {
  const jira = new JiraClient(cfg.baseUrl, cfg.auth);
  try {
    const me = await jira.myself();
    add({ name: 'Credenciales de Jira', status: 'ok', detail: me.displayName });
    const info = await jira.project(rules.jira.project);
    const statuses = await jira.projectStatuses(rules.jira.project);
    add({ name: 'Tablero', status: 'ok', detail: `${info.key} · ${info.name}` });
    for (const c of checkRulesAgainstBoard(rules, {
      project: info.key,
      issueTypes: info.issueTypes,
      statuses,
    }))
      add(c);
    const sample = await jira
      .search(rules.jira.defaultJql.replace(/ ORDER BY.*$/i, ''))
      .catch(() => undefined);
    add(
      sample === undefined
        ? {
            name: 'JQL por defecto',
            status: 'fail',
            detail: 'Jira la rechaza',
            fix: 'edita jira.defaultJql o npm run qa:init -- --kanban',
          }
        : {
            name: 'JQL por defecto',
            status: sample.length ? 'ok' : 'warn',
            detail: `${String(sample.length)} historias`,
            fix: sample.length ? undefined : 'etiqueta historias con qa-ui, qa-api...',
          },
    );
  } catch (err) {
    add({
      name: 'Jira',
      status: 'fail',
      detail: err instanceof Error ? err.message.slice(0, 120) : String(err),
      fix: 'npm run qa:init',
    });
  }
}

const provider = (process.env.QA_AI_PROVIDER ?? 'claude').toLowerCase();
const aiKey = provider === 'kiro' ? 'KIRO_API_KEY' : 'ANTHROPIC_API_KEY';
add(
  process.env[aiKey]
    ? { name: `Agente de IA (${provider})`, status: 'ok', detail: `${aiKey} presente` }
    : {
        name: `Agente de IA (${provider})`,
        status: 'warn',
        detail: `${aiKey} no está en este entorno (en CI va como secret)`,
        fix: 'solo hace falta para el agente autónomo en CI; en local usa tu sesión de Claude Code o Kiro',
      },
);

const icon = { ok: '✓', warn: '!', fail: '✕' } as const;
for (const c of checks) {
  console.log(
    `${icon[c.status]} ${c.name.padEnd(26)} ${c.detail}${c.status !== 'ok' && c.fix ? `\n    → ${c.fix}` : ''}`,
  );
}
const failed = checks.filter((c) => c.status === 'fail').length;
const warned = checks.filter((c) => c.status === 'warn').length;
console.log(
  `\n${failed ? `${String(failed)} problema(s) por resolver` : 'Todo listo'}${warned ? ` · ${String(warned)} aviso(s)` : ''}`,
);
if (failed) process.exitCode = 1;
