/**
 * Evidencia de cada ejecución para el dashboard: qué archivos copiar a la rama dashboard-data
 * (qa/runs/<id>/evidencias/) y cómo queda results.json con URLs relativas en lugar de rutas del runner.
 * Funciones puras: publish-dashboard.ts hace la copia y el borrado.
 */

export interface Attachment {
  name: string;
  contentType: string;
  path?: string;
  url?: string;
  bytes?: number;
}

interface RunLike {
  project: string;
  status: string;
  attachments?: Attachment[];
}
interface ScenarioLike {
  runs: RunLike[];
}
export interface ResultsLike {
  stories: { scenarios: ScenarioLike[] }[];
}

export interface Copy {
  from: string;
  to: string;
}

/** 25 MB: un trace o video más grande no se publica (queda en los artefactos de Actions). */
export const MAX_EVIDENCE_BYTES = 25 * 1024 * 1024;

const EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'video/webm': 'webm',
  'application/zip': 'zip',
  'application/json': 'json',
  'text/plain': 'txt',
  'text/html': 'html',
};

/** Nombre seguro y único: "<n>-<proyecto>-<nombre>.<ext>" (la extensión decide el tipo con que se sirve). */
export function evidenceFileName(seq: number, project: string, att: Attachment): string {
  const clean = (s: string) =>
    s
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^\w.-]+/g, '_')
      .replace(/^[._]+/, '')
      .slice(0, 60);
  const fromPath = /\.([a-z0-9]{2,5})$/i.exec(att.path ?? '')?.[1]?.toLowerCase();
  const ext = fromPath ?? EXT[att.contentType] ?? 'bin';
  const base = clean(att.name).replace(new RegExp(`\\.${ext}$`, 'i'), '') || 'adjunto';
  return `${String(seq)}-${clean(project) || 'run'}-${base}.${ext}`;
}

/**
 * Recorre los adjuntos de results.json y devuelve las copias a hacer y una versión de results.json
 * con `url` (relativa a la raíz de la rama) en cada adjunto publicado. Los que no existen o pesan
 * más de `maxBytes` se quedan sin url (y sin la ruta absoluta del runner).
 */
export function planEvidence<T extends ResultsLike>(
  results: T,
  runId: string,
  sizeOf: (path: string) => number | undefined,
  maxBytes = MAX_EVIDENCE_BYTES,
): { copies: Copy[]; results: T } {
  const copies: Copy[] = [];
  const dir = `qa/runs/${runId}/evidencias`;
  let seq = 0;
  const out = structuredClone(results);
  for (const story of out.stories) {
    for (const sc of story.scenarios) {
      for (const run of sc.runs) {
        run.attachments = (run.attachments ?? []).map((att) => {
          const { path: src, ...rest } = att;
          const bytes = src ? sizeOf(src) : undefined;
          if (!src || bytes === undefined || bytes > maxBytes) return rest;
          seq += 1;
          const to = `${dir}/${evidenceFileName(seq, run.project, att)}`;
          copies.push({ from: src, to });
          return { ...rest, url: to, bytes };
        });
      }
    }
  }
  return { copies, results: out };
}

/** Carpetas de evidencia que sobran: se conservan las de las `keep` ejecuciones más nuevas del historial. */
export function evidenceToPrune(historyIds: string[], existing: string[], keep = 10): string[] {
  const keepSet = new Set(historyIds.slice(0, keep));
  return existing.filter((id) => !keepSet.has(id)).sort((a, b) => a.localeCompare(b));
}
