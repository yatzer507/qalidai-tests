import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/rules';
import {
  argumentosKiro,
  construirPrompt,
  interpretarSalida,
  nombreCorrida,
  validarEntrada,
} from '../lib/kiro';

/**
 * Lanza el agente de QA con Kiro CLI en modo headless (lo que ejecuta Jenkins al cambiar el estado en Jira).
 *
 *   npm run kiro:ejecutar -- --claves "SCRUM-11 SCRUM-12" --fase diseno|automatizacion [--tipos ui,api] [--ambiente qa]
 *                            [--agente agt-ctl-orchestrator] [--modelo <id>] [--exigir-mcp] [--dry-run]
 *
 * Autenticación: KIRO_API_KEY en el entorno (o una sesión local iniciada con `kiro-cli login`).
 * Binario: KIRO_BIN (por defecto kiro-cli). Salida: reports/kiro/<fase>-<claves>.jsonl y .resumen.json.
 */
const args = process.argv.slice(2);
const valor = (flag: string): string | undefined => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
};
const tiene = (flag: string) => args.includes(flag);

interface ConfigKiro {
  agente: string;
  herramientasConfiables: string[];
}
const config = JSON.parse(readFileSync(path.join(ROOT, 'kiro.config.json'), 'utf8')) as ConfigKiro;

const entrada = {
  claves: valor('--claves') ?? process.env.ISSUE_KEYS ?? '',
  fase: valor('--fase') ?? process.env.PHASE ?? '',
  tipos: valor('--tipos') ?? process.env.TEST_TYPES,
  ambiente: valor('--ambiente') ?? process.env.TEST_ENV ?? 'qa',
};
const errores = validarEntrada(entrada);
if (errores.length > 0) {
  console.error(errores.join('\n'));
  process.exit(2);
}

const agente = valor('--agente') ?? config.agente;
const prompt = construirPrompt({ ...entrada, agente });
const cli = argumentosKiro({
  agente,
  herramientas: config.herramientasConfiables,
  exigirMcp: tiene('--exigir-mcp'),
  modelo: valor('--modelo') ?? process.env.KIRO_MODEL,
});
const binario = process.env.KIRO_BIN ?? 'kiro-cli';

if (tiene('--dry-run')) {
  console.log(`${binario} ${cli.join(' ')}`);
  console.log('--- prompt (stdin) ---');
  console.log(prompt);
  process.exit(0);
}

const nombre = nombreCorrida(entrada.fase, entrada.claves);
const dir = path.join(ROOT, 'reports', 'kiro');
mkdirSync(dir, { recursive: true });
const log = createWriteStream(path.join(dir, `${nombre}.jsonl`));
let acumulado = '';

// El binario y los argumentos vienen de la configuración del repo y de variables del pipeline, no de Jira (validado arriba).
const hijo = spawn(binario, cli, { cwd: ROOT, stdio: ['pipe', 'pipe', 'inherit'], env: process.env });
hijo.on('error', (e) => {
  console.error(
    `No se pudo ejecutar ${binario}: ${e.message}. Instálalo (curl -fsSL https://cli.kiro.dev/install | bash).`,
  );
  process.exit(127);
});
hijo.stdout.on('data', (d: Buffer) => {
  acumulado += d.toString();
  log.write(d);
  process.stdout.write(d);
});
hijo.stdin.end(prompt);
hijo.on('close', (codigo) => {
  log.end();
  const resultado = interpretarSalida(acumulado, codigo ?? 1);
  writeFileSync(
    path.join(dir, `${nombre}.resumen.json`),
    `${JSON.stringify({ ...entrada, agente, codigo, ...resultado }, null, 2)}\n`,
  );
  console.log(
    `\n[kiro] ${resultado.ok ? 'OK' : 'FALLÓ'}: ${resultado.mensaje} (${resultado.eventos} eventos)`,
  );
  process.exit(resultado.ok ? 0 : (codigo ?? 1) || 1);
});
