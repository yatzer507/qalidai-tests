/**
 * Contratos de los conectores: la forma única con la que las pruebas preparan y observan sistemas externos
 * (base de datos, colas, correo, pagos, almacenamiento, trazas y logs, inyección de fallos).
 *
 * Cada conector tiene una implementación en memoria (src/connectors/memory, la que corre por defecto y en el CI)
 * y una o más reales (src/connectors/real: Postgres, AWS S3/SQS/CloudWatch, Mailpit, Stripe, Jaeger, Toxiproxy).
 * El driver se elige por ambiente en config/environments/<ambiente>.json (bloque "connectors") o con la variable
 * QA_CONNECTOR_<NOMBRE>; los pasos Gherkin no cambian. Guía: docs/CONECTORES.md.
 */

export type Row = Record<string, unknown> & { id: number };

/** Restricción de BD violada: la lanza el conector en memoria y la traduce el de Postgres (códigos SQLSTATE). */
export class DbConstraintError extends Error {
  constructor(
    readonly constraint: 'unique' | 'foreign_key' | 'not_null' | 'check',
    readonly table: string,
    readonly column: string,
  ) {
    super(`Restricción ${constraint} violada en ${table}.${column}`);
    this.name = 'DbConstraintError';
  }
}

/** La BD no responde (caída, red, timeout). */
export class DbUnavailableError extends Error {
  constructor(message = 'La base de datos no está disponible') {
    super(message);
    this.name = 'DbUnavailableError';
  }
}

export interface DbConnector {
  readonly driver: string;
  /** Aplica (up) o revierte (down) migraciones; devuelve los ids aplicados en esta llamada. */
  migrate(direction?: 'up' | 'down', steps?: number): Promise<string[]>;
  appliedMigrations(): Promise<string[]>;
  insert(table: string, values: Record<string, unknown>): Promise<Row>;
  /** Filtro por igualdad de columnas (se traduce a WHERE parametrizado en SQL). */
  select(table: string, where?: Record<string, unknown>): Promise<Row[]>;
  /** Devuelve las filas actualizadas; con where.version sirve de bloqueo optimista. */
  update(table: string, where: Record<string, unknown>, values: Record<string, unknown>): Promise<number>;
  delete(table: string, where: Record<string, unknown>): Promise<number>;
  /** Todo o nada: si fn lanza, se revierte. */
  transaction<T>(fn: (tx: DbConnector) => Promise<T>): Promise<T>;
  columns(table: string): Promise<string[]>;
  backup(): Promise<string>;
  restore(backupId: string): Promise<void>;
  /** Volcado legible para la evidencia del caso. */
  snapshot(): Promise<Record<string, Row[]>>;
  close(): Promise<void>;
}

export interface QueueMessage {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  headers: Record<string, string>;
  attempts?: number;
  error?: string;
}

export type QueueHandler = (message: QueueMessage) => Promise<void>;

export interface QueueConnector {
  readonly driver: string;
  publish(topic: string, message: QueueMessage): Promise<void>;
  /** Registra un consumidor (en memoria). En colas reales el consumidor es el sistema bajo prueba. */
  subscribe(topic: string, handler: QueueHandler, options?: { maxAttempts?: number }): void;
  /** Entrega lo pendiente a los consumidores y espera a que terminen. */
  drain(): Promise<void>;
  /** Mensajes publicados en el tópico (para verificar). */
  published(topic: string): Promise<QueueMessage[]>;
  deadLetters(topic: string): Promise<QueueMessage[]>;
}

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html?: string;
  headers?: Record<string, string>;
}

export interface MailConnector {
  readonly driver: string;
  send(mail: Mail): Promise<void>;
  inbox(to: string): Promise<Mail[]>;
  clear(): Promise<void>;
}

export type ChargeStatus = 'succeeded' | 'declined' | 'insufficient_funds' | 'requires_action';

export interface Charge {
  id: string;
  amount: number;
  currency: string;
  status: ChargeStatus;
  last4: string;
  idempotencyKey: string;
  refunded: number;
}

export interface PaymentsConnector {
  readonly driver: string;
  charge(input: { amount: number; currency: string; card: string; idempotencyKey: string }): Promise<Charge>;
  refund(chargeId: string, amount: number): Promise<Charge>;
  charges(): Promise<Charge[]>;
  /** Firma de webhooks (HMAC-SHA256 del cuerpo con el secreto compartido). */
  sign(body: string): string;
}

export interface StorageConnector {
  readonly driver: string;
  put(key: string, body: Buffer | string, contentType?: string): Promise<string>;
  get(key: string): Promise<Buffer | undefined>;
  list(prefix?: string): Promise<string[]>;
}

export interface Span {
  traceId: string;
  spanId: string;
  parentId?: string;
  name: string;
  service: string;
  status: 'ok' | 'error';
  attributes: Record<string, string | number | boolean>;
}

export interface LogEntry {
  level: 'debug' | 'info' | 'warn' | 'error';
  event: string;
  traceId?: string;
  [field: string]: unknown;
}

export interface TelemetryConnector {
  readonly driver: string;
  /** Escritura (la usa el servicio simulado; en sistemas reales escribe el propio sistema con OpenTelemetry). */
  recordSpan(span: Span): void;
  log(entry: LogEntry): void;
  /** Lectura (la usan las pruebas): Jaeger/Tempo para trazas, CloudWatch/Loki para logs. */
  spans(traceId: string): Promise<Span[]>;
  logs(filter?: { traceId?: string; level?: LogEntry['level'] }): Promise<LogEntry[]>;
  /** Líneas tal como quedaron escritas (JSON por línea), para buscar datos personales. */
  rawLogs(): Promise<string[]>;
}

export type FaultTarget = 'db' | 'payments' | 'mail' | 'queue';
export type FaultMode = 'timeout' | 'error' | 'down';

/** Inyección de fallos (caos): en memoria o con Toxiproxy delante de la dependencia real. */
export interface FaultInjector {
  readonly driver: string;
  inject(target: FaultTarget, mode: FaultMode, times?: number): Promise<void>;
  clear(target?: FaultTarget): Promise<void>;
  /** Lo consulta el servicio simulado antes de llamar a la dependencia (en Toxiproxy no aplica). */
  check(target: FaultTarget): FaultMode | undefined;
}

export interface Connectors {
  db: DbConnector;
  queue: QueueConnector;
  mail: MailConnector;
  payments: PaymentsConnector;
  storage: StorageConnector;
  telemetry: TelemetryConnector;
  faults: FaultInjector;
}
