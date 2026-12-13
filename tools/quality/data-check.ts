import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { compareEnvironments, requiredVars } from '../lib/data-check';
import { ROOT } from '../lib/rules';

/**
 * npm run data:check — los tres ambientes tienen los mismos archivos y claves de datos, con el mismo tipo, y lista las
 * variables ${VAR} sin valor por defecto (deben existir como secreto en CI). Sale con 1 si hay errores.
 */
type Json = Parameters<typeof compareEnvironments>[0][string][string];
const dataDir = path.join(ROOT, 'data');
const envs = readdirSync(dataDir).filter((d) => statSync(path.join(dataDir, d)).isDirectory());
const data: Record<string, Record<string, Json>> = {};
for (const env of envs) {
  const dir = path.join(dataDir, env);
  data[env] = Object.fromEntries(
    readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => [f, JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as Json]),
  );
}

const findings = compareEnvironments(data);
for (const f of findings)
  console.log(`${f.level.toUpperCase()}  ${f.file}${f.path ? ` ${f.path}` : ''}: ${f.message}`);
const vars = [...new Set(Object.values(data).flatMap((files) => Object.values(files).flatMap(requiredVars)))];
console.log(`Ambientes: ${envs.join(', ')} · hallazgos: ${String(findings.length)}`);
if (vars.length)
  console.log(
    `Variables obligatorias (sin defecto): ${vars.toSorted((a, b) => a.localeCompare(b)).join(', ')}`,
  );
if (findings.some((f) => f.level === 'error')) process.exit(1);
