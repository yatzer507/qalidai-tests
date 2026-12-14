import { MIGRATIONS, type Migration } from '../schema';
import { DbConstraintError, DbUnavailableError, type DbConnector, type Row } from '../types';
import { optionalImport, required } from './support';

interface QueryResult {
  rows: Record<string, unknown>[];
  rowCount: number | null;
}
interface PgClient {
  query(text: string, params?: unknown[]): Promise<QueryResult>;
}
interface PgPoolClient extends PgClient {
  release(): void;
}
interface PgPool extends PgClient {
  connect(): Promise<PgPoolClient>;
  end(): Promise<void>;
}
interface PgModule {
  default: { Pool: new (config: { connectionString: string; max?: number }) => PgPool };
}

const IDENT = /^[a-z_][a-z0-9_]*$/;
const ident = (name: string) => {
  if (!IDENT.test(name)) throw new Error(`Identificador SQL no permitido: ${name}`);
  return `"${name}"`;
};

const SQLSTATE: Record<string, DbConstraintError['constraint']> = {
  '23505': 'unique',
  '23503': 'foreign_key',
  '23502': 'not_null',
  '23514': 'check',
};

/** Traduce los errores de Postgres a los mismos que lanza el conector en memoria. */
function translate(error: unknown): Error {
  const e = error as {
    code?: string;
    table?: string;
    column?: string;
    constraint?: string;
    message?: string;
  };
  const constraint = e.code ? SQLSTATE[e.code] : undefined;
  if (constraint) return new DbConstraintError(constraint, e.table ?? '?', e.column ?? e.constraint ?? '?');
  if (e.code === 'ECONNREFUSED' || e.code === '57P01' || e.code === 'ETIMEDOUT')
    return new DbUnavailableError(e.message);
  return error instanceof Error ? error : new Error(String(error));
}

function whereClause(where: Record<string, unknown> = {}, offset = 0) {
  const keys = Object.keys(where);
  return {
    sql: keys.length
      ? ` WHERE ${keys.map((k, i) => `${ident(k)} = $${String(i + 1 + offset)}`).join(' AND ')}`
      : '',
    params: keys.map((k) => where[k]),
  };
}

/**
 * Conector Postgres (DATABASE_URL). Usa las mismas migraciones que la BD en memoria (schema.ts) y una tabla
 * qa_migrations para el control de versiones. Pensado para una BD efímera (Testcontainers, docker compose,
 * un esquema de QA): nunca lo apuntes a producción.
 */
export class PostgresDatabase implements DbConnector {
  readonly driver: string = 'postgres';

  private constructor(
    private readonly client: PgClient,
    private readonly pool?: PgPool,
    private readonly migrations: Migration[] = MIGRATIONS,
  ) {}

  static async connect(): Promise<PostgresDatabase> {
    const pg = await optionalImport<PgModule>('pg');
    const pool = new pg.default.Pool({ connectionString: required('DATABASE_URL', 'postgres'), max: 5 });
    const db = new PostgresDatabase(pool, pool);
    await db.run(
      'CREATE TABLE IF NOT EXISTS qa_migrations (id TEXT PRIMARY KEY, applied_at TIMESTAMPTZ DEFAULT now())',
    );
    return db;
  }

  async migrate(direction: 'up' | 'down' = 'up', steps = Number.POSITIVE_INFINITY): Promise<string[]> {
    const applied = await this.appliedMigrations();
    const done: string[] = [];
    if (direction === 'up') {
      for (const m of this.migrations.filter((x) => !applied.includes(x.id)).slice(0, steps)) {
        await this.sqlTransaction(async (tx) => {
          await tx.run(m.sql);
          await tx.run('INSERT INTO qa_migrations (id) VALUES ($1)', [m.id]);
        });
        done.push(m.id);
      }
      return done;
    }
    for (const migrationId of applied.toReversed().slice(0, steps)) {
      const m = this.migrations.find((x) => x.id === migrationId);
      if (!m) continue;
      await this.sqlTransaction(async (tx) => {
        await tx.run(m.rollbackSql);
        await tx.run('DELETE FROM qa_migrations WHERE id = $1', [m.id]);
      });
      done.push(m.id);
    }
    return done;
  }

  async appliedMigrations(): Promise<string[]> {
    const { rows } = await this.run('SELECT id FROM qa_migrations ORDER BY id');
    return rows.map((r) => String(r.id));
  }

  async insert(table: string, values: Record<string, unknown>): Promise<Row> {
    const keys = Object.keys(values);
    const sql = `INSERT INTO ${ident(table)} (${keys.map(ident).join(', ')}) VALUES (${keys
      .map((_, i) => `$${String(i + 1)}`)
      .join(', ')}) RETURNING *`;
    const { rows } = await this.run(
      sql,
      keys.map((k) => values[k]),
    );
    return rows[0] as Row;
  }

  async select(table: string, where?: Record<string, unknown>): Promise<Row[]> {
    const w = whereClause(where);
    const { rows } = await this.run(`SELECT * FROM ${ident(table)}${w.sql} ORDER BY id`, w.params);
    return rows as Row[];
  }

  async update(
    table: string,
    where: Record<string, unknown>,
    values: Record<string, unknown>,
  ): Promise<number> {
    const keys = Object.keys(values);
    const set = keys.map((k, i) => `${ident(k)} = $${String(i + 1)}`).join(', ');
    const w = whereClause(where, keys.length);
    const result = await this.run(`UPDATE ${ident(table)} SET ${set}${w.sql}`, [
      ...keys.map((k) => values[k]),
      ...w.params,
    ]);
    return result.rowCount ?? 0;
  }

  async delete(table: string, where: Record<string, unknown>): Promise<number> {
    const w = whereClause(where);
    const result = await this.run(`DELETE FROM ${ident(table)}${w.sql}`, w.params);
    return result.rowCount ?? 0;
  }

  transaction<T>(fn: (tx: DbConnector) => Promise<T>): Promise<T> {
    return this.sqlTransaction(fn);
  }

  /** Igual que transaction, pero entrega el driver de Postgres (para SQL crudo de migraciones y respaldos). */
  private async sqlTransaction<T>(fn: (tx: PostgresDatabase) => Promise<T>): Promise<T> {
    if (!this.pool) return fn(this);
    const client = await this.pool.connect();
    const tx = new PostgresDatabase(client, undefined, this.migrations);
    try {
      await client.query('BEGIN');
      const result = await fn(tx);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async columns(table: string): Promise<string[]> {
    const { rows } = await this.run(
      'SELECT column_name FROM information_schema.columns WHERE table_name = $1 ORDER BY ordinal_position',
      [table],
    );
    return rows.map((r) => String(r.column_name));
  }

  /** Respaldo lógico en un esquema aparte. En RDS/Aurora el simulacro real se hace con snapshots (ver docs). */
  async backup(): Promise<string> {
    const schema = `qa_respaldo_${String(Date.now())}`;
    await this.run(`CREATE SCHEMA ${ident(schema)}`);
    for (const table of await this.userTables())
      await this.run(`CREATE TABLE ${ident(schema)}.${ident(table)} AS TABLE public.${ident(table)}`);
    return schema;
  }

  async restore(backupId: string): Promise<void> {
    const tables = await this.userTables();
    await this.sqlTransaction(async (t) => {
      await t.run(`TRUNCATE ${tables.map((x) => `public.${ident(x)}`).join(', ')} RESTART IDENTITY CASCADE`);
      for (const table of tables)
        await t.run(`INSERT INTO public.${ident(table)} SELECT * FROM ${ident(backupId)}.${ident(table)}`);
    });
  }

  async snapshot(): Promise<Record<string, Row[]>> {
    const out: Record<string, Row[]> = {};
    for (const table of await this.userTables()) out[table] = await this.select(table);
    return out;
  }

  async close(): Promise<void> {
    await this.pool?.end();
  }

  private async userTables(): Promise<string[]> {
    const { rows } = await this.run(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name <> 'qa_migrations'",
    );
    return rows.map((r) => String(r.table_name));
  }

  private async run(sql: string, params: unknown[] = []): Promise<QueryResult> {
    try {
      return await this.client.query(sql, params);
    } catch (error) {
      throw translate(error);
    }
  }
}
