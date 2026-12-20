/** Lógica pura de la instalación de agentes desde un bundle versionado (sin red ni disco, para poder probarla). */
const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const SHA256 = /^[0-9a-f]{64}$/;

export function validarVersion(version: string): string {
  const v = version.replace(/^v/, '');
  if (!VERSION.test(v)) throw new Error(`Versión del bundle inválida (usa 1.2.3): ${version}`);
  return v;
}

/** Plantilla con {version} → URL del bundle. Solo https: el token del repo no debe viajar por http. */
export function urlBundle(plantilla: string, version: string): string {
  const url = plantilla.replaceAll('{version}', validarVersion(version));
  if (!url.startsWith('https://')) throw new Error(`La URL del bundle debe ser https: ${url}`);
  return url;
}

/** Lee el hash de un archivo `.sha256` con el formato "hash  nombre". */
export function leerSha256(texto: string): string {
  const hash = texto.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
  if (!SHA256.test(hash)) throw new Error('El archivo .sha256 no tiene un hash válido');
  return hash;
}

export function coincideSha(calculado: string, esperado: string): boolean {
  return calculado.toLowerCase() === esperado.toLowerCase();
}

/** Carpetas del bundle que hay que extraer según el objetivo (kiro, claude o ambos). */
export function carpetasDelBundle(objetivo: string): string[] {
  if (objetivo === 'kiro') return ['.kiro'];
  if (objetivo === 'claude') return ['.claude'];
  if (objetivo === 'ambos') return ['.kiro', '.claude'];
  throw new Error(`Objetivo inválido: ${objetivo}`);
}

/** Carpetas generadas que se borran antes de extraer, para que no queden agentes viejos. */
export function generadasAntesDeExtraer(objetivo: string): string[] {
  const kiro = ['.kiro/agents', '.kiro/prompts', '.kiro/skills'];
  const claude = ['.claude/agents', '.claude/skills'];
  if (objetivo === 'kiro') return kiro;
  if (objetivo === 'claude') return claude;
  return [...kiro, ...claude];
}
