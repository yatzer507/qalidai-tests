import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ROOT } from '../lib/rules';

/**
 * Instala los agentes y skills del repo de agentes (qalidai-agents) en este repo, para Kiro y/o Claude Code.
 *
 *   npm run kiro:instalar [-- --objetivo kiro|claude|ambos]
 *
 * Variables: AGENTS_DIR (carpeta local del repo de agentes: no clona), AGENTS_REPO, AGENTS_REF (rama, etiqueta o commit),
 * AGENTS_TOKEN (token de GitHub para repos privados; viaja en un encabezado, no en la URL).
 */
interface Config {
  agentes: { repo: string; ref: string; objetivo: string };
}
const config = JSON.parse(readFileSync(path.join(ROOT, 'kiro.config.json'), 'utf8')) as Config;
const args = process.argv.slice(2);
const objetivo = args[args.indexOf('--objetivo') + 1] ?? config.agentes.objetivo;
if (!['kiro', 'claude', 'ambos'].includes(objetivo)) {
  console.error(`Objetivo inválido: ${objetivo}`);
  process.exit(2);
}
// Jenkins pasa las variables vacías cuando el parámetro no se llenó: vacío = usar kiro.config.json
const dato = (nombre: string): string | undefined =>
  process.env[nombre]?.trim() ? process.env[nombre] : undefined;
const repo = dato('AGENTS_REPO') ?? config.agentes.repo;
const ref = dato('AGENTS_REF') ?? config.agentes.ref;
const token = dato('AGENTS_TOKEN');

// eslint-disable-next-line sonarjs/no-os-command-from-path -- git del sistema, argumentos fijos (sin shell)
const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' }).trim();

let origen = dato('AGENTS_DIR');
let temporal: string | undefined;
if (!origen) {
  temporal = mkdtempSync(path.join(tmpdir(), 'qalidai-agents-'));
  origen = temporal;
  const cabecera = token
    ? [
        '-c',
        `http.extraheader=AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`).toString('base64')}`,
      ]
    : [];
  git(ROOT, ...cabecera, 'clone', '--quiet', repo, temporal);
  git(temporal, ...cabecera, 'checkout', '--quiet', ref);
}
if (!existsSync(path.join(origen, 'tools', 'generar.mjs'))) {
  console.error(`${origen} no parece el repo de agentes (falta tools/generar.mjs).`);
  process.exit(1);
}
const salida = execFileSync(
  process.execPath,
  [path.join(origen, 'tools', 'generar.mjs'), '--destino', ROOT, '--objetivo', objetivo],
  {
    encoding: 'utf8',
  },
).trim();
console.log(salida);
const commit = git(origen, 'rev-parse', 'HEAD');
writeFileSync(
  path.join(ROOT, '.kiro', 'agents-version.json'),
  `${JSON.stringify({ repo, ref, commit, objetivo }, null, 2)}\n`,
);
console.log(`Agentes de ${repo} @ ${ref} (${commit.slice(0, 7)})`);
if (temporal) rmSync(temporal, { recursive: true, force: true });
