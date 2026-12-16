import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

/**
 * Configuración del ambiente de pruebas.
 *
 * - TEST_ENV elige el archivo config/environments/<ambiente>.json (por defecto "qa").
 * - BASE_URL y API_BASE_URL, si existen, sobrescriben las URLs del archivo: así se apunta a
 *   cualquier ambiente (un PR preview, un ambiente efímero) sin tocar el repositorio.
 * - Un archivo .env local (no versionado) se carga primero si existe.
 */
export const ROOT = path.resolve(import.meta.dirname, '..', '..');

const envFile = path.join(ROOT, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

// En CI un secret no definido llega como cadena vacía: se trata como "no definido".
for (const [key, value] of Object.entries(process.env)) {
  if (value === '') Reflect.deleteProperty(process.env, key);
}

const EnvironmentSchema = z.object({
  name: z.string(),
  baseUrl: z.url(),
  apiBaseUrl: z.url(),
  timeouts: z.object({
    test: z.number().int().positive(),
    expect: z.number().int().positive(),
    action: z.number().int().positive(),
    navigation: z.number().int().positive(),
  }),
  retries: z.object({ ci: z.number().int().min(0), local: z.number().int().min(0) }),
  /** Driver de cada conector (src/connectors). Por defecto todo en memoria; ver docs/CONECTORES.md. */
  connectors: z
    .object({
      sut: z.enum(['memory', 'http']).default('memory'),
      db: z.enum(['memory', 'postgres']).default('memory'),
      queue: z.enum(['memory', 'sqs']).default('memory'),
      mail: z.enum(['memory', 'mailpit']).default('memory'),
      payments: z.enum(['memory', 'stripe']).default('memory'),
      storage: z.enum(['memory', 's3']).default('memory'),
      telemetry: z.enum(['memory', 'otel']).default('memory'),
      faults: z.enum(['memory', 'toxiproxy']).default('memory'),
      design: z.enum(['memory', 'figma']).default('memory'),
    })
    .prefault({}),
});

export type Environment = z.infer<typeof EnvironmentSchema> & { isCI: boolean; dataDir: string };

function loadEnvironment(): Environment {
  const name = (process.env.TEST_ENV ?? 'qa').toLowerCase();
  const file = path.join(ROOT, 'config', 'environments', `${name}.json`);
  if (!existsSync(file)) {
    throw new Error(`TEST_ENV="${name}" no existe. Crea config/environments/${name}.json`);
  }
  const parsed = EnvironmentSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
  return {
    ...parsed,
    baseUrl: process.env.BASE_URL ?? parsed.baseUrl,
    apiBaseUrl: process.env.API_BASE_URL ?? parsed.apiBaseUrl,
    isCI: Boolean(process.env.CI),
    // DATA_DIR permite traer los datos desde fuera del repo (otro repo, un volumen, un bucket montado)
    dataDir: path.resolve(ROOT, process.env.DATA_DIR ?? path.join('data', name)),
  };
}

export const env = loadEnvironment();
