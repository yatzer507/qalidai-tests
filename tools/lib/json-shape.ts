/**
 * Infiere un esquema zod (como código fuente) a partir de una respuesta JSON real. Lo usa `npm run api:probe` para que
 * el agente agt-exe-svc-api parta de la forma verdadera de la API; el esquema final siempre se revisa a mano
 * (rangos, enums, campos opcionales que la muestra no muestra).
 */
type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

const IDENT = /^[A-Za-z_$][\w$]*$/;
const pad = (depth: number) => '  '.repeat(depth);
const keyOf = (k: string) => (IDENT.test(k) ? k : JSON.stringify(k));

function stringSchema(v: string): string {
  if (v.startsWith('http://') || v.startsWith('https://')) return 'z.url()';
  if (/^\d{4}-\d{2}-\d{2}T/.test(v)) return 'z.iso.datetime({ offset: true })';
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return 'z.iso.date()';
  return 'z.string()';
}

function primitive(v: Json): string | undefined {
  if (v === null) return 'z.null()';
  if (typeof v === 'boolean') return 'z.boolean()';
  if (typeof v === 'number') return Number.isInteger(v) ? 'z.number().int()' : 'z.number()';
  if (typeof v === 'string') return stringSchema(v);
  return undefined;
}

const isObject = (v: Json): v is Record<string, Json> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Une varios objetos de muestra: las claves que no están en todos quedan opcionales. */
function mergeObjects(items: Record<string, Json>[]): {
  shape: Record<string, Json>;
  optional: Set<string>;
} {
  const shape: Record<string, Json> = {};
  const seen = new Map<string, number>();
  for (const item of items)
    for (const [k, v] of Object.entries(item)) {
      if (!(k in shape) || shape[k] === null) shape[k] = v;
      seen.set(k, (seen.get(k) ?? 0) + 1);
    }
  const optional = new Set([...seen].filter(([, n]) => n < items.length).map(([k]) => k));
  return { shape, optional };
}

function objectSchema(obj: Record<string, Json>, depth: number, optional = new Set<string>()): string {
  const keys = Object.keys(obj);
  if (!keys.length) return 'z.object({})';
  const lines = keys.map(
    (k) =>
      `${pad(depth + 1)}${keyOf(k)}: ${inferAt(obj[k] ?? null, depth + 1)}${optional.has(k) ? '.optional()' : ''},`,
  );
  return `z.object({\n${lines.join('\n')}\n${pad(depth)}})`;
}

function arraySchema(items: Json[], depth: number): string {
  if (!items.length) return 'z.array(z.unknown())';
  const objects = items.filter(isObject);
  if (objects.length === items.length) {
    const { shape, optional } = mergeObjects(objects);
    return `z.array(${objectSchema(shape, depth, optional)})`;
  }
  const kinds = [...new Set(items.map((i) => primitive(i) ?? 'z.unknown()'))];
  return kinds.length === 1
    ? `z.array(${kinds[0] ?? 'z.unknown()'})`
    : `z.array(z.union([${kinds.join(', ')}]))`;
}

function inferAt(value: Json, depth: number): string {
  const p = primitive(value);
  if (p) return p;
  if (Array.isArray(value)) return arraySchema(value, depth);
  return objectSchema(value as Record<string, Json>, depth);
}

/** Código zod para `value`, listo para pegar en `src/api/schemas/<dominio>.schema.ts`. */
export function inferZod(value: unknown): string {
  return inferAt(value as Json, 0);
}
