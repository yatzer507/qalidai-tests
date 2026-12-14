/**
 * Utilidades de los conectores reales. Los SDK (pg, @aws-sdk/*) son dependencias opcionales: se cargan solo
 * cuando un ambiente elige ese driver, así el repositorio y el CI no los necesitan para correr con mocks.
 */
export async function optionalImport<T>(pkg: string): Promise<T> {
  try {
    return (await import(pkg)) as T;
  } catch {
    throw new Error(
      `Este conector necesita el paquete "${pkg}". Instálalo con: npm i -D ${pkg} (ver docs/CONECTORES.md)`,
    );
  }
}

/** Variable de entorno obligatoria para un driver real (las URLs y secretos nunca van en el código). */
export function required(name: string, driver: string): string {
  const value = process.env[name];
  if (!value)
    throw new Error(`El driver "${driver}" necesita la variable de entorno ${name} (ver docs/CONECTORES.md)`);
  return value;
}

export async function httpJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) throw new Error(`${init.method ?? 'GET'} ${url} respondió ${String(response.status)}`);
  const text = await response.text();
  return (text ? JSON.parse(text) : {}) as T;
}

export function trimSlash(url: string): string {
  let end = url.length;
  while (end > 0 && url.charAt(end - 1) === '/') end--;
  return url.slice(0, end);
}
