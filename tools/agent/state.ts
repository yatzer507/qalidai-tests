import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { env } from '../../src/config/env';
import { jiraConfig } from '../jira/client';
import { loadDrafts } from '../lib/drafts-io';
import { diffState, envChecks, handoffMarkdown, type QaState, type StoryState } from '../lib/qa-state';
import { loadRequirements } from '../lib/requirements';
import { ROOT } from '../lib/rules';

/**
 * Estado de la sesión del agente (skill skl-ctl-session-resume). El repo es la memoria: estado/STATE.json y estado/HANDOFF.md.
 *
 *   npm run qa:estado -- --resumen "Diseñé SCRUM-7" --siguiente "Implementar pasos de SCRUM-7" [--nota "..."]
 *       Guarda el estado al terminar una sesión (los --siguiente reemplazan la lista; las notas se acumulan).
 *   npm run qa:retomar [-- --red] [-- --breve]
 *       Al empezar: muestra qué cambió desde la última sesión, qué sigue y revalida el entorno (Node, dependencias,
 *       navegador, Jira y, con --red, que la app y la API respondan). Sale con código 1 si algo falta (salvo --breve).
 */
const DIR = path.join(ROOT, 'estado');
const STATE = path.join(DIR, 'STATE.json');
const HANDOFF = path.join(DIR, 'HANDOFF.md');
const args = process.argv.slice(2);
const all = (flag: string) => args.flatMap((a, i) => (args[i - 1] === flag ? [a] : []));
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- lectura tipada de reportes JSON propios
const readJson = <T>(f: string): T | undefined =>
  existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as T) : undefined;

function git(...a: string[]): string {
  try {
    // eslint-disable-next-line sonarjs/no-os-command-from-path -- git del sistema, solo lectura
    return execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
}

function featureFiles(dir = path.join(ROOT, 'features')): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory()
      ? featureFiles(path.join(dir, d.name))
      : d.name.endsWith('.feature')
        ? [path.join(dir, d.name)]
        : [],
  );
}

function stories(): StoryState[] {
  const features = featureFiles().map((f) => readFileSync(f, 'utf8'));
  return loadRequirements().map((r) => {
    const mine = features.filter((t) => new RegExp(`@${r.key}\\b`).test(t));
    const prd = readJson<{ verdict: string }>(path.join(ROOT, 'reports', 'prd', `${r.key}.json`));
    return {
      key: r.key,
      status: r.status,
      feature: mine.length > 0,
      pending: mine.some((t) => t.includes('@pendiente')),
      ...(prd ? { prd: prd.verdict } : {}),
    };
  });
}

function snapshot(prev?: QaState): QaState {
  const results = readJson<{
    generatedAt: string;
    environment: string;
    stories: { scenarios: { status: string }[] }[];
  }>(path.join(ROOT, 'reports', 'coverage', 'results.json'));
  const counts: Record<string, number> = {};
  for (const sc of results?.stories.flatMap((s) => s.scenarios) ?? [])
    counts[sc.status] = (counts[sc.status] ?? 0) + 1;
  const knowledge = readJson<{ entries: unknown[] }>(path.join(ROOT, 'conocimiento', 'linea-base.json'));
  const digestsDir = path.join(ROOT, 'design', 'digests');
  return {
    version: 1,
    savedAt: new Date().toISOString(),
    git: {
      branch: git('rev-parse', '--abbrev-ref', 'HEAD'),
      commit: git('rev-parse', '--short', 'HEAD'),
      dirty: git('status', '--porcelain').split('\n').filter(Boolean).length,
    },
    environment: env.name,
    stories: stories(),
    ...(results
      ? { lastRun: { generatedAt: results.generatedAt, environment: results.environment, counts } }
      : {}),
    triage: readJson<{ counts: Record<string, number> }>(path.join(ROOT, 'reports', 'triage', 'triage.json'))
      ?.counts,
    draftsPending: loadDrafts().drafts.filter((d) => d.status === 'borrador').length,
    knowledgeEntries: knowledge?.entries.length ?? 0,
    designDigests: existsSync(digestsDir) ? readdirSync(digestsDir).map((f) => f.replace(/\.json$/, '')) : [],
    next: prev?.next ?? [],
    notes: prev?.notes ?? [],
    sessions: prev?.sessions ?? [],
  };
}

function save(): void {
  const prev = readJson<QaState>(STATE);
  const now = snapshot(prev);
  const next = all('--siguiente');
  const state: QaState = {
    ...now,
    next: next.length ? next : now.next,
    notes: [...now.notes, ...all('--nota')].slice(-20),
    sessions: [
      ...now.sessions,
      { at: now.savedAt, summary: all('--resumen').join(' · ') || 'sesión sin resumen' },
    ].slice(-30),
  };
  mkdirSync(DIR, { recursive: true });
  writeFileSync(STATE, `${JSON.stringify(state, null, 2)}\n`);
  writeFileSync(HANDOFF, handoffMarkdown(state));
  console.log(
    `Estado guardado en estado/STATE.json y estado/HANDOFF.md (${String(state.next.length)} pasos siguientes).`,
  );
}

async function reachable(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(5000) });
    return res.status < 500;
  } catch {
    return false;
  }
}

async function resume(): Promise<void> {
  const brief = args.includes('--breve');
  const prev = readJson<QaState>(STATE);
  const now = snapshot(prev);
  console.log(
    prev
      ? `Última sesión: ${prev.savedAt} (${prev.sessions.at(-1)?.summary ?? '-'})`
      : 'Sin estado guardado: primera sesión.',
  );
  const changes = prev ? diffState(prev, now) : [];
  if (changes.length) console.log(['Cambió desde entonces:', ...changes.map((c) => `  - ${c}`)].join('\n'));
  if (now.next.length) console.log(['Qué sigue:', ...now.next.map((n) => `  - ${n}`)].join('\n'));
  const nvmrc = existsSync(path.join(ROOT, '.nvmrc'))
    ? readFileSync(path.join(ROOT, '.nvmrc'), 'utf8').trim()
    : undefined;
  const jira = jiraConfig();
  const checks = envChecks({
    nodeVersion: process.version,
    nvmrc,
    hasNodeModules: existsSync(path.join(ROOT, 'node_modules')),
    hasBrowser: existsSync(chromium.executablePath()),
    jiraMissing: jira.ok ? [] : jira.missing,
    baseUrl: env.baseUrl,
    ...(args.includes('--red')
      ? {
          reachable: Object.fromEntries(
            await Promise.all(
              [env.baseUrl, env.apiBaseUrl].map(async (u) => [u, await reachable(u)] as const),
            ),
          ),
        }
      : {}),
  });
  console.log(
    [
      'Entorno:',
      ...checks.map((c) => `  ${c.ok ? 'OK ' : 'NO '} ${c.what}${c.fix ? ` → ${c.fix}` : ''}`),
    ].join('\n'),
  );
  if (now.draftsPending)
    console.log(`Hay ${String(now.draftsPending)} bug(s) en borrador esperando aprobación humana.`);
  if (!brief && checks.some((c) => !c.ok)) process.exitCode = 1;
}

if (args[0] === 'guardar') save();
else await resume();
