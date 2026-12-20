import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/rules';

/** Diagnóstico de la instalación de Kiro: npm run kiro:doctor. Sale con 1 si falta algo necesario para correr headless. */
const binario = process.env.KIRO_BIN ?? 'kiro-cli';
const filas: [boolean, string, string][] = [];

let version: string;
try {
  version = execFileSync(binario, ['--version'], { encoding: 'utf8' }).trim();
} catch {
  version = '';
}
filas.push([
  version !== '',
  `Kiro CLI (${binario})`,
  version || 'no está instalado: curl -fsSL https://cli.kiro.dev/install | bash',
]);
filas.push([
  Boolean(process.env.KIRO_API_KEY),
  'KIRO_API_KEY',
  process.env.KIRO_API_KEY ? 'definida' : 'falta (o inicia sesión local con: kiro-cli login)',
]);
const agentes = path.join(ROOT, '.kiro', 'agents');
const n = existsSync(agentes) ? readdirSync(agentes).filter((f) => f.endsWith('.json')).length : 0;
filas.push([
  n > 0,
  'Agentes de Kiro instalados',
  n > 0 ? `${n} en .kiro/agents` : 'corre npm run kiro:instalar',
]);
for (const v of ['JIRA_BASE_URL', 'JIRA_EMAIL', 'API_TOKEN_JIRA']) {
  filas.push([
    Boolean(process.env[v]),
    v,
    process.env[v] ? 'definida' : 'falta (el pipeline la necesita para Jira)',
  ]);
}
for (const [ok, nombre, detalle] of filas) console.log(`${ok ? '✔' : '✘'} ${nombre}: ${detalle}`);
const necesarios =
  filas.slice(0, 3).every(([ok]) => ok) || (version !== '' && n > 0 && !process.env.KIRO_API_KEY);
process.exit(necesarios ? 0 : 1);
