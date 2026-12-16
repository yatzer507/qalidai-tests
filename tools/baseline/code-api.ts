import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  compareSources,
  dedupe,
  endpointFindings,
  fromOpenApi,
  fromPostman,
  fromSource,
  type Endpoint,
} from '../lib/code-api';
import { ROOT } from '../lib/rules';

/**
 * Lee, en solo lectura, contratos OpenAPI, colecciones de Postman y el código del backend (skill skl-kbs-api-sourcemap).
 *
 *   npm run baseline:codigo                       carpetas de config/linea-base.json → codigo
 *   BACKEND_DIR=../mi-backend npm run baseline:codigo   suma el repo del backend (nunca se modifica)
 *
 * Escribe reports/conocimiento/codigo-api.json (hallazgos para conocimiento:actualizar) y codigo-api.md con los
 * endpoints sin documentar y los documentados sin implementar.
 */
interface CodeConfig {
  openapi: string[];
  colecciones: string[];
  fuentes: string[];
  extensiones: string[];
}
const cfg = (
  JSON.parse(readFileSync(path.join(ROOT, 'config', 'linea-base.json'), 'utf8')) as { codigo: CodeConfig }
).codigo;
const SKIP = new Set(['node_modules', '.git', 'dist', 'build', 'target', '.venv', '__pycache__', 'reports']);

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  if (statSync(dir).isFile()) return [dir];
  return readdirSync(dir).flatMap((f) => (SKIP.has(f) ? [] : walk(path.join(dir, f))));
}
const rel = (f: string) => path.relative(ROOT, f) || f;
const abs = (d: string) => path.resolve(ROOT, d);
const readJson = (f: string): unknown => JSON.parse(readFileSync(f, 'utf8'));

const documented: Endpoint[] = cfg.openapi
  .flatMap((d) => walk(abs(d)))
  .filter((f) => f.endsWith('.json'))
  .flatMap((f) => fromOpenApi(readJson(f) as Parameters<typeof fromOpenApi>[0], rel(f)));

const collections: Endpoint[] = cfg.colecciones
  .flatMap((d) => walk(abs(d)))
  .filter((f) => f.endsWith('.postman_collection.json'))
  .flatMap((f) => fromPostman(readJson(f) as Parameters<typeof fromPostman>[0], rel(f)));

const sourceDirs = [
  ...cfg.fuentes.map(abs),
  ...(process.env.BACKEND_DIR ? [path.resolve(process.env.BACKEND_DIR)] : []),
];
const implemented: Endpoint[] = sourceDirs
  .flatMap(walk)
  .filter((f) => cfg.extensiones.includes(path.extname(f)))
  .flatMap((f) => fromSource(readFileSync(f, 'utf8'), rel(f)));

const code = dedupe([...implemented, ...collections]);
const { undocumented, unimplemented } = compareSources(documented, code);
const outDir = path.join(ROOT, 'reports', 'conocimiento');
mkdirSync(outDir, { recursive: true });
writeFileSync(
  path.join(outDir, 'codigo-api.json'),
  `${JSON.stringify({ origin: 'codigo', findings: endpointFindings(documented, code) }, null, 2)}\n`,
);
const md = [
  `## Endpoints: ${String(dedupe(documented).length)} en contratos, ${String(code.length)} en código y colecciones`,
  '',
  `### Sin documentar (${String(undocumented.length)})`,
  ...undocumented.map((e) => `- ${e}`),
  '',
  `### Documentados sin implementar (${String(unimplemented.length)})`,
  ...unimplemented.map((e) => `- ${e}`),
  '',
  'Sigue con `npm run conocimiento:actualizar`. Revisa cada diferencia: puede ser un hueco del contrato o un bug.',
  '',
].join('\n');
writeFileSync(path.join(outDir, 'codigo-api.md'), md);
console.log(md);
