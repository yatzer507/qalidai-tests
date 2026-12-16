/**
 * Estado de la sesión del agente de QA (skill skl-ctl-session-resume): el repo es la memoria. estado/STATE.json guarda dónde quedó
 * cada historia y qué sigue; estado/HANDOFF.md lo cuenta para una persona. Al retomar nunca se confía en la sesión
 * anterior: se compara con el repo de hoy y se revalida el entorno.
 */
export interface StoryState {
  key: string;
  status: string;
  feature: boolean;
  pending: boolean;
  prd?: string;
}

export interface QaState {
  version: 1;
  savedAt: string;
  git: { branch: string; commit: string; dirty: number };
  environment: string;
  stories: StoryState[];
  lastRun?: { generatedAt: string; environment: string; counts: Record<string, number> };
  triage?: Record<string, number>;
  draftsPending: number;
  knowledgeEntries: number;
  designDigests: string[];
  next: string[];
  notes: string[];
  sessions: { at: string; summary: string }[];
}

/** Qué cambió entre el estado guardado y el repo de hoy (lo primero que lee el agente al retomar). */
export function diffState(prev: QaState, now: QaState): string[] {
  const out: string[] = [];
  if (prev.git.branch !== now.git.branch) out.push(`Rama: ${prev.git.branch} → ${now.git.branch}`);
  if (prev.git.commit !== now.git.commit)
    out.push(`Commit: ${prev.git.commit} → ${now.git.commit} (hay cambios nuevos)`);
  if (prev.environment !== now.environment) out.push(`Ambiente: ${prev.environment} → ${now.environment}`);
  const before = new Map(prev.stories.map((s) => [s.key, s]));
  for (const s of now.stories) {
    const p = before.get(s.key);
    if (!p) out.push(`Historia nueva: ${s.key} (${s.status})`);
    else if (p.status !== s.status) out.push(`${s.key}: ${p.status} → ${s.status} en Jira`);
    else if (p.pending && !s.pending) out.push(`${s.key}: ya tiene sus pasos implementados (sin @pendiente)`);
  }
  for (const k of before.keys())
    if (!now.stories.some((s) => s.key === k)) out.push(`Historia quitada: ${k}`);
  if (prev.lastRun?.generatedAt !== now.lastRun?.generatedAt)
    out.push(
      now.lastRun ? `Ejecución nueva: ${now.lastRun.generatedAt}` : 'Ya no hay resultados locales (reports/)',
    );
  if (prev.draftsPending !== now.draftsPending)
    out.push(`Bugs en borrador: ${String(prev.draftsPending)} → ${String(now.draftsPending)}`);
  return out;
}

export interface EnvFacts {
  nodeVersion: string;
  nvmrc?: string;
  hasNodeModules: boolean;
  hasBrowser: boolean;
  jiraMissing: string[];
  baseUrl?: string;
  reachable?: Record<string, boolean>;
}

export interface Check {
  ok: boolean;
  what: string;
  fix?: string;
}

/** Revalida el entorno con hechos que junta el CLI (versión de Node, dependencias, navegador, Jira, red). */
export function envChecks(f: EnvFacts): Check[] {
  const major = (v: string) => v.replace(/^v/, '').split('.')[0] ?? '';
  const checks: Check[] = [
    {
      ok: !f.nvmrc || major(f.nodeVersion) === major(f.nvmrc),
      what: `Node ${f.nodeVersion}${f.nvmrc ? ` (el repo pide ${f.nvmrc})` : ''}`,
      fix: 'nvm use',
    },
    { ok: f.hasNodeModules, what: 'Dependencias instaladas', fix: 'npm ci' },
    { ok: f.hasBrowser, what: 'Navegador de Playwright instalado', fix: 'npx playwright install chromium' },
    {
      ok: !f.jiraMissing.length,
      what: f.jiraMissing.length ? `Jira: faltan ${f.jiraMissing.join(', ')}` : 'Credenciales de Jira',
      fix: 'npm run qa:init',
    },
    {
      ok: Boolean(f.baseUrl),
      what: `URL de la app: ${f.baseUrl ?? 'sin definir'}`,
      fix: 'config/environments',
    },
  ];
  for (const [url, ok] of Object.entries(f.reachable ?? {}))
    checks.push({ ok, what: `Responde ${url}`, fix: 'revisar VPN, ambiente caído o BASE_URL' });
  return checks.map((c) => (c.ok ? { ok: true, what: c.what } : c));
}

export function handoffMarkdown(s: QaState): string {
  const run = s.lastRun
    ? `${s.lastRun.generatedAt} en ${s.lastRun.environment}: ${Object.entries(s.lastRun.counts)
        .map(([k, v]) => `${String(v)} ${k}`)
        .join(', ')}`
    : 'sin resultados locales';
  return [
    '# Handoff del agente de QA',
    '',
    `Guardado ${s.savedAt} en \`${s.git.branch}\` @ ${s.git.commit}${s.git.dirty ? ` (${String(s.git.dirty)} archivo(s) sin commit)` : ''}, ambiente ${s.environment}.`,
    '',
    '## Qué sigue',
    '',
    ...(s.next.length
      ? s.next.map((n) => `- [ ] ${n}`)
      : ['- (sin pasos anotados: revisa las historias abajo)']),
    '',
    '## Historias',
    '',
    '| Historia | Jira | .feature | Revisión PRD |',
    '| --- | --- | --- | --- |',
    ...s.stories.map(
      (h) =>
        `| ${h.key} | ${h.status} | ${h.feature ? (h.pending ? 'diseño (@pendiente)' : 'automatizado') : 'falta'} | ${h.prd ?? '-'} |`,
    ),
    '',
    '## Últimos datos',
    '',
    `- Última ejecución: ${run}`,
    `- Bugs en borrador por aprobar: ${String(s.draftsPending)}`,
    `- Línea base: ${String(s.knowledgeEntries)} entradas · digests de diseño: ${s.designDigests.join(', ') || 'ninguno'}`,
    ...(s.notes.length ? ['', '## Notas', '', ...s.notes.map((n) => `- ${n}`)] : []),
    '',
    '## Sesiones',
    '',
    ...s.sessions.slice(-10).map((x) => `- ${x.at}: ${x.summary}`),
    '',
    '_Al retomar: `npm run qa:retomar` compara este estado con el repo y revalida el entorno. No confíes en la sesión anterior._',
    '',
  ].join('\n');
}
