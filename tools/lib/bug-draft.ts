/**
 * Bugs como borrador: el agente arma el bug (severidad, capa que falla y evidencia) y una persona lo aprueba antes de
 * que llegue a Jira (`npm run bugs:aprobar`). Lógica pura, sin red, para poder probarla y medirla con mutación.
 */

/** Capa donde está el defecto: el bug va a la capa que falla, no a la que lo mostró. */
export type BugLayer = 'app' | 'web' | 'backend' | 'datos' | 'diseno' | 'rendimiento';
export type DraftOrigin = 'ejecucion' | 'conocimiento' | 'diseno';
export type DraftStatus = 'borrador' | 'aprobado' | 'descartado';

export interface LayerInput {
  tags: string[];
  projects: string[];
  error?: string;
}

export interface LayerResult {
  layer: BugLayer;
  reason: string;
}

const has = (tags: string[], ...wanted: string[]) => wanted.some((t) => tags.includes(t));

/** Señales en el error de una prueba de interfaz que apuntan al backend (la pantalla solo mostró el fallo). */
const BACKEND_IN_UI: RegExp[] = [
  /\b5\d\d\b.{0,40}(?:\/api\/|https?:\/\/)/i,
  /(?:status|código|respondió)\D{0,12}5\d\d\b/i,
  /ZodError|invalid_type/,
  /Internal Server Error/i,
];

/**
 * Clasifica la capa de un fallo por los tags del escenario, los proyectos que fallaron y el mensaje de error.
 * Orden: diseño > datos > rendimiento > backend explícito > app > backend visto desde la interfaz > web.
 */
export function bugLayer({ tags, projects, error = '' }: LayerInput): LayerResult {
  if (has(tags, '@visual', '@diseno'))
    return { layer: 'diseno', reason: 'difiere del diseño o de la línea base visual' };
  if (has(tags, '@db')) return { layer: 'datos', reason: 'falla la integridad o persistencia de datos' };
  if (has(tags, '@perf', '@k6'))
    return { layer: 'rendimiento', reason: 'no cumple el umbral de rendimiento' };
  const backendTags = [
    '@api',
    '@contract',
    '@events',
    '@email',
    '@payments',
    '@observability',
    '@resilience',
  ];
  if (has(tags, ...backendTags))
    return { layer: 'backend', reason: 'la API o una dependencia no cumple el criterio' };
  const mobile =
    has(tags, '@native', '@mobile') || projects.some((p) => /mobile|native|android|ios/i.test(p));
  if (BACKEND_IN_UI.some((re) => re.test(error)))
    return { layer: 'backend', reason: 'la interfaz mostró un error que viene del servidor' };
  if (mobile) return { layer: 'app', reason: 'falla en la app o la vista móvil' };
  return { layer: 'web', reason: 'falla en la interfaz web' };
}

export interface DraftEvidence {
  name: string;
  path: string;
  contentType: string;
}

export interface BugDraft {
  id: string;
  origin: DraftOrigin;
  status: DraftStatus;
  createdAt: string;
  updatedAt: string;
  story: string;
  scenario: string;
  caseKey?: string;
  layer: BugLayer;
  layerReason: string;
  severity: string;
  priority: string;
  summary: string;
  description: string;
  labels: string[];
  links: string[];
  evidence: DraftEvidence[];
  runUrl?: string;
  occurrences: number;
  jiraKey?: string;
  note?: string;
}

export interface DraftFile {
  generatedAt: string;
  drafts: BugDraft[];
}

/**
 * Agrega o actualiza un borrador. El id es la etiqueta estable del bug (historia + escenario), así un fallo que se
 * repite suma ocurrencias en lugar de duplicar. Un borrador aprobado o descartado conserva su estado.
 */
export function upsertDraft(file: DraftFile, draft: BugDraft): DraftFile {
  const current = file.drafts.find((d) => d.id === draft.id);
  if (!current) return { ...file, drafts: [...file.drafts, draft] };
  const merged: BugDraft =
    current.status === 'borrador'
      ? { ...draft, createdAt: current.createdAt, occurrences: current.occurrences + 1 }
      : { ...current, occurrences: current.occurrences + 1, updatedAt: draft.updatedAt };
  return { ...file, drafts: file.drafts.map((d) => (d.id === draft.id ? merged : d)) };
}

/** Une los borradores publicados antes (rama dashboard-data) con los nuevos, respetando aprobados y descartados. */
export function mergeDraftFiles(previous: DraftFile | undefined, next: DraftFile): DraftFile {
  if (!previous) return next;
  return next.drafts.reduce(upsertDraft, { ...previous, generatedAt: next.generatedAt });
}

/** Qué borradores aprobar: ids explícitos o todos los pendientes con --todos. Avisa de los ids que no existen. */
export function selectDrafts(file: DraftFile, ids: string[], all: boolean) {
  const pending = file.drafts.filter((d) => d.status === 'borrador');
  if (all) return { selected: pending, unknown: [] as string[] };
  const selected = pending.filter((d) => ids.includes(d.id));
  const unknown = ids.filter((id) => !file.drafts.some((d) => d.id === id));
  return { selected, unknown };
}

/** Resumen en Markdown para el PR, el dashboard y la persona que aprueba. */
export function draftsMarkdown(file: DraftFile): string {
  const pending = file.drafts.filter((d) => d.status === 'borrador');
  const rows = pending.map(
    (d) =>
      `| \`${d.id}\` | ${d.story} | ${d.summary.replaceAll('|', '/')} | ${d.layer} | ${d.severity} | ${String(d.occurrences)} |`,
  );
  return [
    `## Bugs en borrador (${String(pending.length)} por aprobar)`,
    '',
    pending.length
      ? '| Id | Historia | Resumen | Capa | Severidad | Veces |\n| --- | --- | --- | --- | --- | --- |'
      : 'Sin borradores pendientes.',
    ...rows,
    '',
    pending.length
      ? 'Revisa cada borrador y apruébalo con `npm run bugs:aprobar -- <id>` (o `--todos`); descártalo con `--descartar <id>`.'
      : '',
    '',
  ].join('\n');
}
