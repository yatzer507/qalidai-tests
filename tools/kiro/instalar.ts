import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  carpetasDelBundle,
  coincideSha,
  generadasAntesDeExtraer,
  leerSha256,
  urlBundle,
  validarVersion,
} from '../lib/kiro-bundle';
import { ROOT } from '../lib/rules';

/**
 * Instala los agentes y skills del repo de agentes (qalidai-agents) en este repo, para Kiro y/o Claude Code.
 *
 *   npm run kiro:instalar [-- --objetivo kiro|claude|ambos]
 *
 * Tres orígenes, en este orden de prioridad:
 *   1. AGENTS_DIR: carpeta local del repo de agentes (genera con su tools/generar.mjs; sirve para desarrollar los agentes).
 *   2. Bundle versionado (recomendado en Jenkins): agentes.bundle.url de kiro.config.json con {version}, la versión en
 *      AGENTS_BUNDLE_VERSION o agentes.bundle.version, o un archivo local en AGENTS_BUNDLE_FILE. Se verifica el sha256.
 *   3. Clon del repo (AGENTS_REPO, AGENTS_REF: rama, etiqueta o commit).
 * AGENTS_TOKEN: token de lectura del repo de agentes; viaja en un encabezado, nunca en la URL.
 */
interface Config {
  agentes: { repo: string; ref: string; objetivo: string; bundle?: { url: string; version?: string } };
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
const token = dato('AGENTS_TOKEN');
const basic = token ? Buffer.from(`x-token-auth:${token}`).toString('base64') : undefined;

// eslint-disable-next-line sonarjs/no-os-command-from-path -- git del sistema, argumentos fijos (sin shell)
const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' }).trim();

function guardarVersion(datos: Record<string, string>) {
  writeFileSync(path.join(ROOT, '.kiro', 'agents-version.json'), `${JSON.stringify(datos, null, 2)}\n`);
}

function desdeCarpetaOClon(origenLocal: string | undefined) {
  const repo = dato('AGENTS_REPO') ?? config.agentes.repo;
  const ref = dato('AGENTS_REF') ?? config.agentes.ref;
  let origen = origenLocal;
  let temporal: string | undefined;
  if (!origen) {
    temporal = mkdtempSync(path.join(tmpdir(), 'qalidai-agents-'));
    origen = temporal;
    const cabecera = basic ? ['-c', `http.extraheader=AUTHORIZATION: basic ${basic}`] : [];
    git(ROOT, ...cabecera, 'clone', '--quiet', repo, temporal);
    git(temporal, ...cabecera, 'checkout', '--quiet', ref);
  }
  if (!existsSync(path.join(origen, 'tools', 'generar.mjs'))) {
    console.error(`${origen} no parece el repo de agentes (falta tools/generar.mjs).`);
    process.exit(1);
  }
  const generar = path.join(origen, 'tools', 'generar.mjs');
  console.log(
    execFileSync(process.execPath, [generar, '--destino', ROOT, '--objetivo', objetivo], {
      encoding: 'utf8',
    }).trim(),
  );
  const commit = git(origen, 'rev-parse', 'HEAD');
  guardarVersion({ origen: 'repo', repo, ref, commit, objetivo });
  console.log(`Agentes de ${repo} @ ${ref} (${commit.slice(0, 7)})`);
  if (temporal) rmSync(temporal, { recursive: true, force: true });
}

async function bajar(url: string): Promise<Buffer> {
  // fetch quita el encabezado Authorization al seguir la redirección a la URL firmada (otro origen), como se espera
  const res = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    redirect: 'follow',
  });
  if (!res.ok) throw new Error(`No se pudo bajar ${url}: HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

async function desdeBundle(archivoLocal: string | undefined, version: string | undefined) {
  const temporal = mkdtempSync(path.join(tmpdir(), 'bundle-'));
  try {
    let archivo = archivoLocal;
    let origen = `archivo ${archivoLocal ?? ''}`;
    if (!archivo) {
      const plantilla = config.agentes.bundle?.url ?? '';
      const url = urlBundle(plantilla, version ?? '');
      archivo = path.join(temporal, 'bundle.tar.gz');
      writeFileSync(archivo, await bajar(url));
      const esperado = leerSha256((await bajar(`${url}.sha256`)).toString('utf8'));
      const real = createHash('sha256').update(readFileSync(archivo)).digest('hex');
      if (!coincideSha(real, esperado))
        throw new Error(`sha256 del bundle no coincide (esperado ${esperado}, real ${real})`);
      origen = `bundle ${validarVersion(version ?? '')}`;
    }
    for (const carpeta of generadasAntesDeExtraer(objetivo))
      rmSync(path.join(ROOT, carpeta), { recursive: true, force: true });
    // eslint-disable-next-line sonarjs/no-os-command-from-path -- tar del sistema, argumentos fijos (sin shell)
    execFileSync('tar', ['-xzf', archivo, '-C', ROOT, ...carpetasDelBundle(objetivo)]);
    const manifiesto = path.join(ROOT, '.kiro', 'agents-bundle.json');
    const info = existsSync(manifiesto)
      ? (JSON.parse(readFileSync(manifiesto, 'utf8')) as { version?: string; commit?: string })
      : {};
    const version2 = info.version ?? version ?? 'local';
    const commit = info.commit ?? 'desconocido';
    guardarVersion({ origen: 'bundle', version: version2, commit, objetivo });
    console.log(`Agentes instalados desde ${origen}: versión ${version2} (${commit.slice(0, 7)})`);
  } finally {
    rmSync(temporal, { recursive: true, force: true });
  }
}

const carpeta = dato('AGENTS_DIR');
const archivoBundle = dato('AGENTS_BUNDLE_FILE');
const versionBundle = dato('AGENTS_BUNDLE_VERSION') ?? config.agentes.bundle?.version;
try {
  if (carpeta) desdeCarpetaOClon(carpeta);
  else if (archivoBundle ?? (config.agentes.bundle && versionBundle))
    await desdeBundle(archivoBundle, versionBundle);
  else desdeCarpetaOClon(undefined);
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
}
