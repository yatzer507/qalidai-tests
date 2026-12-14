import { env } from '../config/env';
import { MemoryFaults } from './faults';
import { MemoryDatabase } from './memory/database';
import { MemoryMail } from './memory/mail';
import { MemoryPayments } from './memory/payments';
import { MemoryQueue } from './memory/queue';
import { MemoryStorage } from './memory/storage';
import { MemoryTelemetry } from './memory/telemetry';
import { DbUnavailableError, type Connectors } from './types';

export * from './types';

export type ConnectorName = keyof typeof env.connectors;

/** Driver activo: QA_CONNECTOR_<NOMBRE> (ej. QA_CONNECTOR_DB=postgres) o el del ambiente (memory por defecto). */
export function driverOf(name: ConnectorName): string {
  return process.env[`QA_CONNECTOR_${name.toUpperCase()}`] ?? env.connectors[name];
}

export function drivers(): Record<ConnectorName, string> {
  return Object.fromEntries(
    (Object.keys(env.connectors) as ConnectorName[]).map((n) => [n, driverOf(n)]),
  ) as Record<ConnectorName, string>;
}

/** Secreto de firma de webhooks del servicio simulado (en real: STRIPE_WEBHOOK_SECRET). */
const WEBHOOK_SECRET = process.env.PAYMENTS_WEBHOOK_SECRET ?? 'firma-de-prueba-solo-memoria';

/**
 * Crea los conectores del escenario. En memoria se cablean con la inyección de fallos (cada dependencia
 * consulta faults.check antes de responder). Los drivers reales se cargan bajo demanda: los SDK son opcionales.
 */
export async function createConnectors(): Promise<Connectors> {
  const faults = driverOf('faults') === 'toxiproxy' ? await real('faults') : new MemoryFaults();
  const down = (target: 'db' | 'queue' | 'mail', error: () => Error) => () => {
    if (faults.check(target)) throw error();
  };
  const memory: Connectors = {
    faults,
    db: new MemoryDatabase(
      undefined,
      down('db', () => new DbUnavailableError()),
    ),
    queue: new MemoryQueue(down('queue', () => new Error('La cola no está disponible'))),
    mail: new MemoryMail(down('mail', () => new Error('El servidor de correo no responde'))),
    payments: new MemoryPayments(WEBHOOK_SECRET, () => faults.check('payments')),
    storage: new MemoryStorage(),
    telemetry: new MemoryTelemetry(),
  };
  const bundle = { ...memory } as Record<string, unknown>;
  for (const name of ['db', 'queue', 'mail', 'payments', 'storage', 'telemetry'] as const) {
    if (driverOf(name) !== 'memory') bundle[name] = await real(name);
  }
  const connectors = bundle as unknown as Connectors;
  await connectors.db.migrate('up');
  return connectors;
}

async function real(name: Exclude<ConnectorName, 'sut'>): Promise<never> {
  const driver = driverOf(name);
  const aws = () => import('./real/aws');
  const http = () => import('./real/http-services');
  const factories: Record<string, () => Promise<unknown>> = {
    'db:postgres': async () => (await import('./real/postgres')).PostgresDatabase.connect(),
    'storage:s3': async () => (await aws()).S3Storage.connect(),
    'queue:sqs': async () => (await aws()).SqsQueue.connect(),
    'mail:mailpit': async () => new (await http()).MailpitMail(),
    'payments:stripe': async () => new (await http()).StripePayments(),
    'telemetry:otel': async () => new (await http()).RealTelemetry(),
    'faults:toxiproxy': async () => new (await http()).ToxiproxyFaults(),
  };
  const factory = factories[`${name}:${driver}`];
  if (!factory)
    throw new Error(`Driver "${driver}" desconocido para el conector ${name} (ver docs/CONECTORES.md)`);
  return (await factory()) as never;
}
