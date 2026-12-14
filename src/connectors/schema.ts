/**
 * Esquema del servicio de referencia (tienda) como migraciones versionadas.
 * Una sola fuente para los dos drivers: el conector en memoria aplica `table`/`addColumn` y el de Postgres
 * ejecuta `sql`/`rollbackSql`. Con una BD real propia, reemplaza este archivo por las migraciones del producto
 * (o apunta QA_MIGRATIONS_DIR a ellas) y deja las pruebas igual.
 */
export interface ColumnSpec {
  name: string;
  type: 'int' | 'text' | 'numeric' | 'timestamp';
  notNull?: boolean;
  unique?: boolean;
  /** Clave foránea: tabla referenciada (columna id). */
  references?: string;
  /** Regla CHECK (memoria) con su equivalente SQL en la migración. */
  check?: (value: unknown) => boolean;
}

export interface Migration {
  id: string;
  description: string;
  createTables?: { name: string; columns: ColumnSpec[] }[];
  addColumns?: { table: string; column: ColumnSpec }[];
  sql: string;
  rollbackSql: string;
}

const id: ColumnSpec = { name: 'id', type: 'int', notNull: true, unique: true };
const positive = (v: unknown) => typeof v === 'number' && v >= 1;
const nonNegative = (v: unknown) => typeof v === 'number' && v >= 0;

export const MIGRATIONS: Migration[] = [
  {
    id: '001_tienda_base',
    description: 'Usuarios, productos, órdenes, líneas y eventos procesados',
    createTables: [
      {
        name: 'users',
        columns: [
          id,
          { name: 'email', type: 'text', notNull: true, unique: true },
          { name: 'name', type: 'text', notNull: true },
          { name: 'password_hash', type: 'text', notNull: true },
          { name: 'role', type: 'text', notNull: true },
          { name: 'locale', type: 'text', notNull: true },
          { name: 'timezone', type: 'text', notNull: true },
        ],
      },
      {
        name: 'products',
        columns: [
          id,
          { name: 'sku', type: 'text', notNull: true, unique: true },
          { name: 'name', type: 'text', notNull: true },
          { name: 'price', type: 'numeric', notNull: true, check: nonNegative },
          { name: 'stock', type: 'int', notNull: true, check: nonNegative },
          { name: 'version', type: 'int', notNull: true },
        ],
      },
      {
        name: 'orders',
        columns: [
          id,
          { name: 'user_id', type: 'int', notNull: true, references: 'users' },
          { name: 'status', type: 'text', notNull: true },
          { name: 'total', type: 'numeric', notNull: true, check: nonNegative },
          { name: 'currency', type: 'text', notNull: true },
          { name: 'card_last4', type: 'text' },
          { name: 'charge_id', type: 'text' },
          { name: 'note', type: 'text' },
          { name: 'idempotency_key', type: 'text', notNull: true, unique: true },
          { name: 'created_at', type: 'timestamp', notNull: true },
        ],
      },
      {
        name: 'order_lines',
        columns: [
          id,
          { name: 'order_id', type: 'int', notNull: true, references: 'orders' },
          { name: 'product_id', type: 'int', notNull: true, references: 'products' },
          { name: 'quantity', type: 'int', notNull: true, check: positive },
          { name: 'unit_price', type: 'numeric', notNull: true },
        ],
      },
      {
        name: 'processed_events',
        columns: [id, { name: 'event_id', type: 'text', notNull: true, unique: true }],
      },
    ],
    sql: `
CREATE TABLE users (id SERIAL PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, password_hash TEXT NOT NULL,
  role TEXT NOT NULL, locale TEXT NOT NULL, timezone TEXT NOT NULL);
CREATE TABLE products (id SERIAL PRIMARY KEY, sku TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  price NUMERIC(12,2) NOT NULL CHECK (price >= 0), stock INT NOT NULL CHECK (stock >= 0), version INT NOT NULL);
CREATE TABLE orders (id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id), status TEXT NOT NULL,
  total NUMERIC(12,2) NOT NULL CHECK (total >= 0), currency TEXT NOT NULL, card_last4 TEXT, charge_id TEXT, note TEXT,
  idempotency_key TEXT NOT NULL UNIQUE, created_at TIMESTAMPTZ NOT NULL);
CREATE TABLE order_lines (id SERIAL PRIMARY KEY, order_id INT NOT NULL REFERENCES orders(id),
  product_id INT NOT NULL REFERENCES products(id), quantity INT NOT NULL CHECK (quantity >= 1), unit_price NUMERIC(12,2) NOT NULL);
CREATE TABLE processed_events (id SERIAL PRIMARY KEY, event_id TEXT NOT NULL UNIQUE);`,
    rollbackSql:
      'DROP TABLE processed_events; DROP TABLE order_lines; DROP TABLE orders; DROP TABLE products; DROP TABLE users;',
  },
  {
    id: '002_codigo_seguimiento',
    description: 'Código de seguimiento opcional en las órdenes (expand: columna nueva que admite nulos)',
    addColumns: [{ table: 'orders', column: { name: 'tracking_code', type: 'text' } }],
    sql: 'ALTER TABLE orders ADD COLUMN IF NOT EXISTS tracking_code TEXT;',
    rollbackSql: 'ALTER TABLE orders DROP COLUMN IF EXISTS tracking_code;',
  },
];
