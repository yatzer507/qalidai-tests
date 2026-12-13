import { existsSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from './rules';

let loaded = false;

/** Quita las barras finales de una URL sin expresiones regulares (evita backtracking). */
export function stripTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') end--;
  return url.slice(0, end);
}

/** Carga el .env local (no versionado) una sola vez; en CI las variables ya vienen del entorno. */
export function loadLocalEnv(): void {
  if (loaded) return;
  loaded = true;
  const file = path.join(ROOT, '.env');
  if (existsSync(file)) process.loadEnvFile(file);
  for (const [key, value] of Object.entries(process.env)) {
    if (value === '') Reflect.deleteProperty(process.env, key);
  }
}
