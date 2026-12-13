import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { z } from 'zod';
import { env } from '../config/env';

/**
 * Carga un archivo de datos del ambiente activo (data/<ambiente>/<nombre>.json o DATA_DIR).
 *
 * Los valores pueden referenciar variables de entorno con ${VARIABLE} o ${VARIABLE:-valor_por_defecto},
 * así los secretos (contraseñas, tokens) se inyectan desde el CI y nunca quedan en el código.
 * Cada archivo se valida con un esquema zod para fallar pronto si los datos están mal.
 */
const PLACEHOLDER = /\$\{([A-Z0-9_]+)(?::-([^}]*))?\}/g;

export function interpolate(value: unknown, file: string): unknown {
  if (typeof value === 'string') {
    return value.replace(PLACEHOLDER, (_match, name: string, fallback?: string) => {
      const resolved = process.env[name] ?? fallback;
      if (resolved === undefined) {
        throw new Error(`El dato de ${file} necesita la variable de entorno ${name}`);
      }
      return resolved;
    });
  }
  if (Array.isArray(value)) return value.map((item) => interpolate(item, file));
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, interpolate(v, file)]));
  }
  return value;
}

const cache = new Map<string, unknown>();

export function loadData<S extends z.ZodType>(name: string, schema: S): z.infer<S> {
  const file = path.join(env.dataDir, `${name}.json`);
  const cached = cache.get(file);
  if (cached !== undefined) return cached as z.infer<S>;
  if (!existsSync(file)) throw new Error(`No existe el archivo de datos ${file}`);
  const raw: unknown = JSON.parse(readFileSync(file, 'utf8'));
  const result = schema.safeParse(interpolate(raw, file));
  if (!result.success) {
    throw new Error(`Datos inválidos en ${file}:\n${result.error.message}`);
  }
  cache.set(file, result.data);
  return result.data;
}

/** Busca una clave (alias usado en Gherkin) y da un error claro si no existe. */
export function pick<T>(record: Record<string, T>, alias: string, file: string): T {
  const value = record[alias];
  if (value === undefined) {
    throw new Error(`"${alias}" no existe en ${file}.json. Opciones: ${Object.keys(record).join(', ')}`);
  }
  return value;
}
