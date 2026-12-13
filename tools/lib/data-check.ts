/** Consistencia de los datos de prueba entre ambientes (data/<ambiente>/*.json). */
type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

export interface DataFinding {
  level: 'error' | 'aviso';
  file: string;
  path: string;
  message: string;
}

const kind = (v: Json): string => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);

/** Ruta → tipo de cada hoja y objeto (los arreglos cuentan como hoja: su contenido varía por ambiente). */
export function shape(value: Json, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    for (const [k, v] of Object.entries(value)) {
      const p = prefix ? `${prefix}.${k}` : k;
      out.set(p, kind(v));
      for (const [cp, ck] of shape(v, p)) out.set(cp, ck);
    }
  }
  return out;
}

/** Variables ${VAR} sin valor por defecto (${VAR:-defecto} sí lo tiene). */
export function requiredVars(value: Json): string[] {
  const text = JSON.stringify(value);
  const vars = new Set<string>();
  let i = text.indexOf('${');
  while (i >= 0) {
    const end = text.indexOf('}', i);
    if (end < 0) break;
    const body = text.slice(i + 2, end);
    if (!body.includes(':-')) vars.add(body);
    i = text.indexOf('${', end);
  }
  return [...vars].sort((a, b) => a.localeCompare(b));
}

/** Compara los mismos archivos entre ambientes: archivos o claves que faltan y tipos distintos. */
export function compareEnvironments(data: Record<string, Record<string, Json>>): DataFinding[] {
  const envs = Object.keys(data);
  const files = [...new Set(envs.flatMap((e) => Object.keys(data[e] ?? {})))].sort((a, b) =>
    a.localeCompare(b),
  );
  const findings: DataFinding[] = [];
  for (const file of files) {
    const shapes = new Map<string, Map<string, string>>();
    for (const env of envs) {
      const content = data[env]?.[file];
      if (content === undefined) {
        findings.push({ level: 'error', file, path: '', message: `falta en el ambiente ${env}` });
      } else shapes.set(env, shape(content));
    }
    const paths = new Set([...shapes.values()].flatMap((m) => [...m.keys()]));
    for (const p of [...paths].sort((a, b) => a.localeCompare(b))) {
      const types = [...shapes].map(([env, m]) => ({ env, type: m.get(p) }));
      const missing = types.filter((t) => !t.type).map((t) => t.env);
      if (missing.length) {
        findings.push({ level: 'error', file, path: p, message: `falta en ${missing.join(', ')}` });
        continue;
      }
      const distinct = new Set(types.map((t) => t.type));
      if (distinct.size > 1) {
        const detail = types.map((t) => `${t.env}=${String(t.type)}`).join(', ');
        findings.push({ level: 'error', file, path: p, message: `tipo distinto (${detail})` });
      }
    }
  }
  return findings;
}
