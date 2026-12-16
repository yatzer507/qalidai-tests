import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { env, ROOT } from '../../src/config/env';
import { inferZod } from '../lib/json-shape';

/**
 * Sondea un endpoint de la API del ambiente activo y propone su esquema zod. Herramienta del agente agt-exe-svc-api.
 *
 *   npm run api:probe -- GET /carts/1
 *   npm run api:probe -- POST /carts/add --body '{"userId":1,"products":[{"id":144,"quantity":1}]}'
 *   TEST_ENV=staging npm run api:probe -- GET /products?limit=1
 *
 * Escribe reports/api/<método>-<ruta>.json (estado, tiempo, cabeceras, cuerpo) y .zod.ts (esquema propuesto).
 * La URL base sale de config/environments/<ambiente>.json o API_BASE_URL: nunca se escribe en el código.
 */
const [method = 'GET', route = '/', ...rest] = process.argv.slice(2);
const bodyFlag = rest.indexOf('--body');
const body = bodyFlag >= 0 ? rest[bodyFlag + 1] : undefined;
if (!route.startsWith('/')) throw new Error('La ruta debe empezar con "/", ej. /carts/1');

const url = `${env.apiBaseUrl.replace(/\/$/, '')}${route}`;
const started = Date.now();
const res = await fetch(url, {
  method: method.toUpperCase(),
  headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
  body,
});
const ms = Date.now() - started;
const text = await res.text();
let json: unknown;
try {
  json = JSON.parse(text);
} catch {
  json = undefined;
}

const slug = `${method.toLowerCase()}-${route.replace(/[^\w]+/g, '-').replace(/^-|-$/g, '') || 'raiz'}`;
const outDir = path.join(ROOT, 'reports', 'api');
mkdirSync(outDir, { recursive: true });
const headers = Object.fromEntries(
  [...res.headers].filter(([k]) => !['set-cookie', 'authorization'].includes(k.toLowerCase())),
);
writeFileSync(
  path.join(outDir, `${slug}.json`),
  `${JSON.stringify({ method, route, status: res.status, ms, headers, body: json ?? text.slice(0, 2000) }, null, 2)}\n`,
);
const schema = json === undefined ? undefined : inferZod(json);
if (schema)
  writeFileSync(
    path.join(outDir, `${slug}.zod.ts`),
    `import { z } from 'zod';\n\n// Propuesto por api:probe (${env.name}, ${method} ${route}). Revísalo antes de moverlo a src/api/schemas.\nexport const Schema = ${schema};\n`,
  );

console.log(`${method.toUpperCase()} ${route} → ${String(res.status)} en ${String(ms)} ms (${env.name})`);
console.log(`content-type: ${res.headers.get('content-type') ?? '-'}`);
console.log(
  schema
    ? `\nEsquema propuesto (reports/api/${slug}.zod.ts):\n${schema}`
    : `\nRespuesta no JSON:\n${text.slice(0, 500)}`,
);
