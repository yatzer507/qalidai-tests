/**
 * Línea base de conocimiento de la aplicación (conocimiento/linea-base.json): pantallas, endpoints, componentes y
 * reglas, cada uno con su origen. Las sesiones siguientes la leen antes de probar ("¿cómo funcionaba esto antes?").
 *
 * Orígenes: documentado (historia, contrato o diseño acordado), observado (recorrido o ejecución que pasó), codigo
 * (lectura del backend o colecciones de API) y diseno (digest de Figma). Lo observado que contradice lo documentado
 * NO entra a la línea base: se devuelve como conflicto para abrir un borrador de bug.
 */
export type KnowledgeOrigin = 'documentado' | 'observado' | 'codigo' | 'diseno';
export type KnowledgeKind = 'pantalla' | 'endpoint' | 'componente' | 'regla';

export interface KnowledgeEntry {
  id: string;
  kind: KnowledgeKind;
  origin: KnowledgeOrigin;
  source: string;
  role?: string;
  data: Record<string, unknown>;
  firstSeen: string;
  lastSeen: string;
  confirmations: number;
}

export interface KnowledgeBase {
  version: 1;
  updatedAt: string;
  entries: KnowledgeEntry[];
}

export interface Finding {
  id: string;
  kind: KnowledgeKind;
  origin: KnowledgeOrigin;
  source: string;
  role?: string;
  data: Record<string, unknown>;
}

export interface Conflict {
  id: string;
  expected: KnowledgeEntry;
  observed: Finding;
  differences: string[];
}

export interface MergeResult {
  base: KnowledgeBase;
  added: string[];
  confirmed: string[];
  updated: string[];
  conflicts: Conflict[];
}

export const emptyBase = (now: string): KnowledgeBase => ({ version: 1, updatedAt: now, entries: [] });

/** JSON estable (claves ordenadas) para comparar datos sin depender del orden. */
export function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object')
    return `{${Object.keys(value)
      .sort((a, b) => a.localeCompare(b))
      .map((k) => `${JSON.stringify(k)}:${stable((value as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  return JSON.stringify(value);
}

/** Claves de primer nivel cuyo valor cambió (para explicar el conflicto o la actualización). */
export function differences(a: Record<string, unknown>, b: Record<string, unknown>): string[] {
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])];
  return keys.filter((k) => stable(a[k]) !== stable(b[k])).sort((x, y) => x.localeCompare(y));
}

/** Lo documentado manda: si lo observado lo contradice, es un posible bug y no se mezcla. */
const AUTHORITATIVE: KnowledgeOrigin[] = ['documentado', 'diseno'];

export function mergeKnowledge(base: KnowledgeBase, findings: Finding[], now: string): MergeResult {
  const entries = new Map(base.entries.map((e) => [e.id, { ...e }]));
  const result: Omit<MergeResult, 'base'> = { added: [], confirmed: [], updated: [], conflicts: [] };
  for (const f of findings) {
    const current = entries.get(f.id);
    if (!current) {
      entries.set(f.id, { ...f, firstSeen: now, lastSeen: now, confirmations: 1 });
      result.added.push(f.id);
      continue;
    }
    const diff = differences(current.data, f.data);
    if (!diff.length) {
      entries.set(f.id, { ...current, lastSeen: now, confirmations: current.confirmations + 1 });
      result.confirmed.push(f.id);
    } else if (AUTHORITATIVE.includes(current.origin) && !AUTHORITATIVE.includes(f.origin)) {
      result.conflicts.push({ id: f.id, expected: current, observed: f, differences: diff });
    } else {
      // La app cambió y no había nada acordado que lo impida: se actualiza lo observado.
      entries.set(f.id, { ...current, ...f, firstSeen: current.firstSeen, lastSeen: now, confirmations: 1 });
      result.updated.push(f.id);
    }
  }
  const sorted = [...entries.values()].sort((a, b) => a.id.localeCompare(b.id));
  return { base: { version: 1, updatedAt: now, entries: sorted }, ...result };
}

/** Entradas relacionadas con un texto (ruta, endpoint o palabra): skl-kbs-regression-impact las consulta antes de probar. */
export function lookup(base: KnowledgeBase, query: string): KnowledgeEntry[] {
  const q = query.toLowerCase();
  return base.entries.filter(
    (e) => e.id.toLowerCase().includes(q) || stable(e.data).toLowerCase().includes(q),
  );
}

export function summary(base: KnowledgeBase): Record<string, number> {
  return base.entries.reduce<Record<string, number>>((acc, e) => {
    const k = `${e.kind}/${e.origin}`;
    acc[k] = (acc[k] ?? 0) + 1;
    return acc;
  }, {});
}
