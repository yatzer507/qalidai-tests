/**
 * @story SCRUM-10
 * @ac AC6
 * Se ejecuta desde la raíz del repo (el resumen se escribe en reports/k6/).
 * Carga sobre GET /products: p95 < umbral y tasa de error < umbral (data/<ambiente>/perf.json).
 *
 *   k6 run perf/SCRUM-10-productos.k6.js                         (perfil "ci", ambiente qa)
 *   k6 run -e TEST_ENV=staging -e PERF_PROFILE=completo perf/SCRUM-10-productos.k6.js
 *   k6 run -e API_BASE_URL=https://mi-api.example.com perf/SCRUM-10-productos.k6.js
 *
 * Usa el expect() de k6 2.x para validar el contrato antes de cargar (falla rápido si la API no responde bien),
 * y checks + thresholds para la carga (no detienen la prueba y quedan como métricas).
 */
import http from 'k6/http';
import { check, group, sleep } from 'k6';
import { expect } from 'https://jslib.k6.io/k6-testing/0.6.1/index.js';

const ENV = (__ENV.TEST_ENV || 'qa').toLowerCase();
const environment = JSON.parse(open(`../config/environments/${ENV}.json`));
const perf = JSON.parse(open(`../data/${ENV}/perf.json`));
const profile = perf.perfiles[__ENV.PERF_PROFILE || 'ci'];
if (!profile) throw new Error(`PERF_PROFILE desconocido. Opciones: ${Object.keys(perf.perfiles).join(', ')}`);

const BASE_URL = __ENV.API_BASE_URL || environment.apiBaseUrl;
const STORY = 'SCRUM-10';
const AC = 'AC6';

export const options = {
  scenarios: {
    listado: { executor: 'constant-vus', vus: profile.vus, duration: profile.duration },
  },
  thresholds: {
    'http_req_duration{endpoint:products}': [`p(95)<${perf.umbrales.p95Ms}`],
    http_req_failed: [`rate<${perf.umbrales.tasaErrorMax}`],
    checks: ['rate>0.99'],
  },
  tags: { story: STORY, ac: AC, ambiente: ENV },
};

export function setup() {
  const res = http.get(`${BASE_URL}/products?limit=1`);
  expect(res.status).toBe(200);
  expect(res.json('total')).toBeGreaterThan(0);
}

export default function () {
  group('GET /products', () => {
    const res = http.get(`${BASE_URL}/products?limit=30`, { tags: { endpoint: 'products' } });
    check(res, {
      'estado 200': (r) => r.status === 200,
      'trae productos': (r) => (r.json('products') || []).length > 0,
    });
  });
  sleep(1);
}

/** Resultado por criterio para la trazabilidad (tools/quality/results.ts) y resumen legible. */
export function handleSummary(data) {
  const thresholds = Object.entries(data.metrics).flatMap(([metric, m]) =>
    Object.entries(m.thresholds || {}).map(([expr, t]) => ({ metric, expr, ok: t.ok })),
  );
  const p95 = data.metrics['http_req_duration{endpoint:products}']?.values?.['p(95)'];
  const result = {
    story: STORY,
    acs: [AC],
    script: 'perf/SCRUM-10-productos.k6.js',
    environment: ENV,
    profile: __ENV.PERF_PROFILE || 'ci',
    passed: thresholds.every((t) => t.ok),
    p95Ms: p95,
    errorRate: data.metrics.http_req_failed?.values?.rate,
    requests: data.metrics.http_reqs?.values?.count,
    thresholds,
  };
  const lines = thresholds.map((t) => `  ${t.ok ? '✓' : '✗'} ${t.metric} ${t.expr}`);
  return {
    [`reports/k6/${STORY}.json`]: JSON.stringify(result, null, 2),
    stdout: `\n${STORY} ${AC} (${ENV}, perfil ${result.profile}): ${result.passed ? 'PASA' : 'FALLA'}  p95=${Math.round(p95 || 0)} ms\n${lines.join('\n')}\n`,
  };
}
