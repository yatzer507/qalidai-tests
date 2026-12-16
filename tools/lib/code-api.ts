import type { Finding } from './knowledge';

/**
 * Lectura de solo lectura del backend para la línea base (skl-kbs-api-sourcemap): OpenAPI, colecciones de Postman y
 * rutas declaradas en el código (Express, Fastify, NestJS, Spring, FastAPI, Flask y mapas "METODO /ruta"). Sirve
 * para las reglas que la interfaz no muestra: endpoints sin documentar, documentados sin implementar, códigos de error.
 */
export interface Endpoint {
  method: string;
  path: string;
  source: string;
  responses?: string[];
}

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

/** /orders/:id, /orders/{orderId} y /orders/<int:id> quedan iguales: /orders/{p}. */
export function normalizeRoute(route: string): string {
  const noQuery = (route.split('?')[0] ?? '').replace(/^https?:\/\/[^/]+/, '');
  const segments = noQuery
    .split('/')
    .filter((seg) => seg && !seg.startsWith('{{'))
    .map((seg) => (/^[:{<]/.test(seg) ? '{p}' : seg));
  return `/${segments.join('/')}`;
}

interface OpenApi {
  paths?: Record<string, Record<string, { responses?: Record<string, unknown> }>>;
}

export function fromOpenApi(doc: OpenApi, source: string): Endpoint[] {
  return Object.entries(doc.paths ?? {}).flatMap(([route, ops]) =>
    Object.entries(ops)
      .filter(([m]) => METHODS.includes(m.toUpperCase()))
      .map(([m, op]) => ({
        method: m.toUpperCase(),
        path: normalizeRoute(route),
        source,
        responses: Object.keys(op.responses ?? {}).sort((a, b) => a.localeCompare(b)),
      })),
  );
}

interface PostmanItem {
  item?: PostmanItem[];
  request?: { method?: string; url?: string | { raw?: string; path?: string[] } };
}

export function fromPostman(collection: PostmanItem, source: string): Endpoint[] {
  const walk = (it: PostmanItem): Endpoint[] => {
    const own: Endpoint[] = [];
    const req = it.request;
    if (req?.method) {
      const url =
        typeof req.url === 'string' ? req.url : (req.url?.raw ?? `/${(req.url?.path ?? []).join('/')}`);
      own.push({ method: req.method.toUpperCase(), path: normalizeRoute(url), source });
    }
    return [...own, ...(it.item ?? []).flatMap(walk)];
  };
  return walk(collection);
}

/** Patrones de declaración de rutas por framework: [regex, índice del método, índice de la ruta]. */
const PATTERNS: [RegExp, number, number][] = [
  // Express / Fastify / Hono: app.get('/x', ...) router.post("/x")
  [/\b(?:app|router|server|fastify|api)\.(get|post|put|patch|delete)\(\s*['"`]([^'"`]+)['"`]/gi, 1, 2],
  // NestJS: @Get('x')   Spring: @GetMapping("/x")
  [/@(Get|Post|Put|Patch|Delete)(?:Mapping)?\((?:value ?= ?)?(?:['"]([^'"]*)['"])?\)/g, 1, 2],
  // FastAPI: @app.get("/x") @router.post("/x")
  [/@\w+\.(get|post|put|patch|delete)\(\s*['"]([^'"]+)['"]/g, 1, 2],
  // Mapas de rutas: 'GET /orders/:id': handler
  [/['"`](GET|POST|PUT|PATCH|DELETE) (\/[^'"`\s]*)['"`]\s*:/g, 1, 2],
];
const FLASK = /@\w+\.route\(\s*['"]([^'"]+)['"](?:[^)]*methods\s*=\s*\[([^\]]+)\])?/g;
const NEST_PREFIX = /@Controller\(\s*['"]([^'"]*)['"]/;
const SPRING_PREFIX = /@RequestMapping\(\s*(?:value\s*=\s*)?['"]([^'"]*)['"]\s*\)\s*(?:public\s+)?class/;

export function fromSource(code: string, source: string): Endpoint[] {
  const prefix = NEST_PREFIX.exec(code)?.[1] ?? SPRING_PREFIX.exec(code)?.[1] ?? '';
  const out: Endpoint[] = [];
  for (const [re, mi, pi] of PATTERNS) {
    const usesPrefix = re.source.startsWith('@(Get');
    for (const m of code.matchAll(re)) {
      const route = usesPrefix ? `${prefix}/${m[pi] ?? ''}` : (m[pi] ?? '');
      out.push({ method: (m[mi] ?? '').toUpperCase(), path: normalizeRoute(route), source });
    }
  }
  for (const m of code.matchAll(FLASK)) {
    const methods = (m[2] ?? "'GET'").match(/[A-Z]+/gi) ?? ['GET'];
    for (const method of methods)
      out.push({ method: method.toUpperCase(), path: normalizeRoute(m[1] ?? ''), source });
  }
  return dedupe(out);
}

const key = (e: Endpoint) => `${e.method} ${e.path}`;

export function dedupe(endpoints: Endpoint[]): Endpoint[] {
  const seen = new Map<string, Endpoint>();
  for (const e of endpoints) if (!seen.has(key(e))) seen.set(key(e), e);
  return [...seen.values()].sort((a, b) => key(a).localeCompare(key(b)));
}

/** Lo que el contrato y el código no comparten: sin documentar (solo código) y sin implementar (solo contrato). */
export function compareSources(documented: Endpoint[], implemented: Endpoint[]) {
  const doc = new Set(documented.map(key));
  const impl = new Set(implemented.map(key));
  return {
    undocumented: [...impl].filter((k) => !doc.has(k)).sort((a, b) => a.localeCompare(b)),
    unimplemented: [...doc].filter((k) => !impl.has(k)).sort((a, b) => a.localeCompare(b)),
  };
}

export function endpointFindings(documented: Endpoint[], implemented: Endpoint[]): Finding[] {
  return [
    ...dedupe(documented).map<Finding>((e) => ({
      id: `endpoint:${key(e)}`,
      kind: 'endpoint',
      origin: 'documentado',
      source: e.source,
      data: { method: e.method, path: e.path, responses: e.responses ?? [] },
    })),
    ...dedupe(implemented).map<Finding>((e) => ({
      id: `codigo:${key(e)}`,
      kind: 'endpoint',
      origin: 'codigo',
      source: e.source,
      data: { method: e.method, path: e.path },
    })),
  ];
}
