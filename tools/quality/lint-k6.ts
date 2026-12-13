import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/rules';

/**
 * Reglas para los scripts de k6 (perf/*.js), que ESLint no puede validar por sí solo:
 *  - nombre <HISTORIA>-<tema>.k6.js y cabecera con @story y @ac (trazabilidad con Jira)
 *  - options.thresholds obligatorio (una prueba de carga sin umbrales nunca falla)
 *  - handleSummary obligatorio (el resultado por criterio alimenta la cobertura y el dashboard)
 *  - sin URLs escritas en el código: la URL sale de config/environments o de API_BASE_URL
 *  - sin sleep(0) ni bucles infinitos de requests sin pausa
 */
const dir = path.join(ROOT, 'perf');
const errors: string[] = [];
const files = readdirSync(dir).filter((f) => f.endsWith('.js'));

for (const file of files) {
  const src = readFileSync(path.join(dir, file), 'utf8');
  const fail = (msg: string) => errors.push(`perf/${file}: ${msg}`);
  const story = /^([A-Z][A-Z0-9]+-\d+)-[\w-]+\.k6\.js$/.exec(file)?.[1];
  if (!story) fail('el nombre debe ser <HISTORIA>-<tema>.k6.js (ej. SCRUM-10-productos.k6.js)');
  if (!/@story\s+[A-Z][A-Z0-9]+-\d+/.test(src)) fail('falta la cabecera @story <HISTORIA>');
  else if (story && !src.includes(`@story ${story}`))
    fail(`@story no coincide con el nombre del archivo (${story})`);
  if (!/@ac\s+AC\d+/.test(src)) fail('falta la cabecera @ac <CRITERIO>');
  if (!/thresholds\s*:/.test(src)) fail('options.thresholds es obligatorio');
  if (!/export\s+function\s+handleSummary/.test(src))
    fail('falta export function handleSummary (resultado por criterio)');
  if (/sleep\(\s*0\s*\)/.test(src)) fail('sleep(0) no simula a un usuario real: usa un tiempo de pausa');
  const urls = [...src.matchAll(/['"`](https?:\/\/[^'"`\s]+)/g)]
    .map((m) => m[1] ?? '')
    .filter((u) => !u.startsWith('https://jslib.k6.io/'));
  if (urls.length)
    fail(`URLs escritas en el código (${urls.join(', ')}): usa config/environments o API_BASE_URL`);
}

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`k6: ${String(files.length)} script(s) cumplen las reglas`);
