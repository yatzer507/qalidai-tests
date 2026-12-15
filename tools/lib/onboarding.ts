/**
 * Lógica pura del onboarding de un equipo (npm run qa:init / qa:doctor): elegir estados y tipos de issue
 * del tablero de Jira, aplicar lo descubierto a config/qa-rules.json y escribir el .env sin perder lo existente.
 */
import type { QaRules } from './rules';

export interface IssueTypeInfo {
  name: string;
  subtask: boolean;
}

export interface Discovery {
  project: string;
  projectName?: string;
  issueTypes: IssueTypeInfo[];
  statuses: string[];
}

/** Tipos de prueba que se piden con etiquetas <prefijo><tipo> en la historia (qa-ui, qa-api...). */
export const TEST_TYPES = ['ui', 'api', 'a11y', 'visual', 'perf', 'mobile', 'native', 'security'] as const;

/** Nombres habituales de cada estado, en español e inglés (Jira Cloud en cualquier idioma). */
export const STATUS_CANDIDATES = {
  design: ['Por hacer', 'Tareas por hacer', 'To Do', 'Backlog', 'Selected for Development', 'Open'],
  qa: [
    'Control de calidad',
    'En pruebas',
    'QA',
    'In QA',
    'Testing',
    'In Test',
    'Ready for QA',
    'Review',
    'En revisión',
  ],
  inProgress: ['En curso', 'En progreso', 'In Progress', 'Doing'],
  done: ['Finalizado', 'Finalizada', 'Hecho', 'Listo', 'Done', 'Closed', 'Resolved'],
} as const;

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

/** Primer estado del proyecto que coincide (sin tildes ni mayúsculas) con la lista de candidatos, en orden. */
export function pickStatus(statuses: string[], candidates: readonly string[]): string | undefined {
  for (const c of candidates) {
    const hit = statuses.find((s) => norm(s) === norm(c));
    if (hit) return hit;
  }
  return undefined;
}

/** Tipo de subtarea: el preferido si existe, si no el primero marcado como subtarea. */
export function pickSubtaskType(types: IssueTypeInfo[], preferred?: string): string | undefined {
  const subs = types.filter((t) => t.subtask);
  return subs.find((t) => preferred && norm(t.name) === norm(preferred))?.name ?? subs[0]?.name;
}

/** Tipo para bugs: el primero de la lista preferida que exista (no subtarea), si no el de respaldo. */
export function pickBugType(
  types: IssueTypeInfo[],
  preferred: string[],
  fallback: string,
): string | undefined {
  const std = types.filter((t) => !t.subtask);
  for (const p of preferred) {
    const hit = std.find((t) => norm(t.name) === norm(p));
    if (hit) return hit.name;
  }
  return std.find((t) => norm(t.name) === norm(fallback))?.name;
}

/** Tipos de historia del proyecto (para el JQL por defecto). */
export function storyTypes(types: IssueTypeInfo[]): string[] {
  const names = types.filter((t) => !t.subtask).map((t) => t.name);
  const stories = names.filter((n) =>
    ['historia', 'story', 'user story', 'historia de usuario'].includes(norm(n)),
  );
  return stories.length ? stories : names.slice(0, 1);
}

export interface ApplyResult {
  rules: QaRules;
  warnings: string[];
}

/** Devuelve una copia de las reglas ajustada al tablero descubierto y los avisos de lo que no se pudo mapear. */
export function applyDiscovery(rules: QaRules, d: Discovery, opts: { sprint?: boolean } = {}): ApplyResult {
  const r = structuredClone(rules);
  const warnings: string[] = [];
  r.jira.project = d.project;
  const quote = (t: string) => (/[\s-]/.test(t) ? `"${t}"` : t);
  const types = storyTypes(d.issueTypes).map(quote).join(', ');
  const labels = TEST_TYPES.map((t) => quote(`${r.jira.testTypeLabelPrefix}${t}`)).join(', ');
  const sprint = opts.sprint === false ? '' : ' AND sprint in openSprints()';
  r.jira.defaultJql = `project = ${d.project} AND issuetype in (${types}) AND labels in (${labels})${sprint} ORDER BY key ASC`;

  const sub = pickSubtaskType(d.issueTypes, r.subtasks.issueType);
  if (sub) r.subtasks.issueType = sub;
  else warnings.push('El proyecto no tiene un tipo de subtarea: actívalo en la configuración del proyecto.');

  const design = pickStatus(d.statuses, STATUS_CANDIDATES.design);
  const qa = pickStatus(d.statuses, STATUS_CANDIDATES.qa);
  const progress = pickStatus(d.statuses, STATUS_CANDIDATES.inProgress);
  const done = pickStatus(d.statuses, STATUS_CANDIDATES.done);
  if (design) {
    r.workflow.designStatus = design;
    r.subtasks.status.pending = design;
  } else warnings.push('No se encontró el estado inicial (Por hacer / To Do): edita workflow.designStatus.');
  if (qa) r.workflow.qaStatus = qa;
  else
    warnings.push(
      'El tablero no tiene un estado de QA (Control de calidad / QA / Testing): créalo o edita workflow.qaStatus.',
    );
  if (progress) r.subtasks.status.failed = progress;
  if (done) r.subtasks.status.passed = done;
  else warnings.push('No se encontró el estado final (Finalizado / Done): edita subtasks.status.passed.');

  const bug = pickBugType(d.issueTypes, r.bugs.issueTypes, r.bugs.fallbackIssueType);
  if (bug) r.bugs.issueTypes = [bug, ...r.bugs.issueTypes.filter((t) => t !== bug)];
  else
    warnings.push(
      'No hay tipo Bug ni de respaldo: los bugs automáticos quedarán desactivados hasta crearlo.',
    );
  return { rules: r, warnings };
}

/** Actualiza (o agrega) variables en el texto de un .env conservando comentarios y el resto de líneas. */
export function upsertEnv(text: string, vars: Record<string, string>): string {
  const lines = text ? text.replace(/\n$/, '').split('\n') : [];
  const pending = new Map(Object.entries(vars));
  const out = lines.map((line) => {
    const m = /^#? ?([A-Z0-9_]+) ?=/.exec(line.trim());
    if (m?.[1] && pending.has(m[1])) {
      const key = m[1];
      const value = pending.get(key) ?? '';
      pending.delete(key);
      return `${key}=${quoteEnv(value)}`;
    }
    return line;
  });
  for (const [k, v] of pending) out.push(`${k}=${quoteEnv(v)}`);
  return `${out.join('\n')}\n`;
}

function quoteEnv(v: string): string {
  return /[\s#"'$]/.test(v) ? `"${v.replace(/(["\\])/g, '\\$1')}"` : v;
}

/** Normaliza la URL del sitio de Jira y rechaza lo que no sea https. */
export function normalizeJiraUrl(input: string): string {
  const url = new URL(input.trim());
  if (url.protocol !== 'https:') throw new Error('La URL de Jira debe empezar con https://');
  return `${url.protocol}//${url.host}`;
}

export type CheckStatus = 'ok' | 'warn' | 'fail';
export interface Check {
  name: string;
  status: CheckStatus;
  detail: string;
  fix?: string;
}

/** Revisa que los estados y tipos configurados existan en el tablero. */
export function checkRulesAgainstBoard(rules: QaRules, d: Discovery): Check[] {
  const has = (list: string[], v: string) => list.some((x) => norm(x) === norm(v));
  const names = d.issueTypes.map((t) => t.name);
  const status = (label: string, v: string): Check =>
    has(d.statuses, v)
      ? { name: label, status: 'ok', detail: v }
      : { name: label, status: 'fail', detail: `"${v}" no existe en ${d.project}`, fix: 'npm run qa:init' };
  return [
    status('Estado de diseño', rules.workflow.designStatus),
    status('Estado de QA', rules.workflow.qaStatus),
    status('Estado de caso que pasa', rules.subtasks.status.passed),
    has(names, rules.subtasks.issueType)
      ? { name: 'Tipo de subtarea', status: 'ok', detail: rules.subtasks.issueType }
      : {
          name: 'Tipo de subtarea',
          status: 'fail',
          detail: `"${rules.subtasks.issueType}" no existe`,
          fix: 'npm run qa:init',
        },
    rules.bugs.issueTypes.some((t) => has(names, t)) || has(names, rules.bugs.fallbackIssueType)
      ? {
          name: 'Tipo de bug',
          status: 'ok',
          detail: rules.bugs.issueTypes.find((t) => has(names, t)) ?? rules.bugs.fallbackIssueType,
        }
      : {
          name: 'Tipo de bug',
          status: 'warn',
          detail: 'sin Bug ni respaldo',
          fix: 'crea el tipo Bug en el proyecto',
        },
  ];
}
