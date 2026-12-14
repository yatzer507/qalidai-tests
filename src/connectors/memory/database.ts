import { randomUUID } from 'node:crypto';
import { MIGRATIONS, type ColumnSpec, type Migration } from '../schema';
import { DbConstraintError, type DbConnector, type Row } from '../types';

interface Table {
  columns: ColumnSpec[];
  rows: Row[];
  seq: number;
}

type Undo = () => void;

/** Copia profunda de filas; las columnas se copian por referencia (tienen funciones CHECK). */
const cloneTables = (tables: Map<string, Table>) =>
  new Map(
    [...tables].map(([name, t]) => [
      name,
      { columns: [...t.columns], rows: structuredClone(t.rows), seq: t.seq },
    ]),
  );

/** Como un driver real: los errores llegan como promesa rechazada, nunca como excepción síncrona. */
const attempt = <T>(fn: () => T): Promise<T> => {
  try {
    return Promise.resolve(fn());
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error(String(error)));
  }
};

const matches = (row: Row, where: Record<string, unknown> = {}) =>
  Object.entries(where).every(([k, v]) => row[k] === v);

/**
 * Base de datos en memoria con las garantías que se prueban en una real: NOT NULL, UNIQUE, claves foráneas,
 * CHECK, transacciones con reversión (registro de deshacer, así una transacción fallida no pisa a otra
 * concurrente), bloqueo optimista por columna version, migraciones up/down y respaldo/restauración.
 * `guard` se llama antes de cada operación: la usa la inyección de fallos para simular la BD caída.
 */
export class MemoryDatabase implements DbConnector {
  readonly driver: string = 'memory';
  private tables = new Map<string, Table>();
  private applied: string[] = [];
  private readonly backups = new Map<string, { tables: Map<string, Table>; applied: string[] }>();

  constructor(
    private readonly migrations: Migration[] = MIGRATIONS,
    private readonly guard: () => void = () => undefined,
  ) {}

  migrate(direction: 'up' | 'down' = 'up', steps = Number.POSITIVE_INFINITY): Promise<string[]> {
    const done: string[] = [];
    if (direction === 'up') {
      for (const m of this.migrations.filter((x) => !this.applied.includes(x.id)).slice(0, steps)) {
        this.applyUp(m);
        this.applied.push(m.id);
        done.push(m.id);
      }
    } else {
      for (let i = 0; i < steps && this.applied.length; i++) {
        const last = this.applied.pop();
        const m = this.migrations.find((x) => x.id === last);
        if (m) this.applyDown(m);
        if (last) done.push(last);
      }
    }
    return Promise.resolve(done);
  }

  appliedMigrations(): Promise<string[]> {
    return Promise.resolve([...this.applied]);
  }

  insert(table: string, values: Record<string, unknown>): Promise<Row> {
    return attempt(() => this.insertRaw(table, values).row);
  }

  select(table: string, where?: Record<string, unknown>): Promise<Row[]> {
    return attempt(() => {
      this.guard();
      return structuredClone(this.table(table).rows.filter((r) => matches(r, where)));
    });
  }

  update(table: string, where: Record<string, unknown>, values: Record<string, unknown>): Promise<number> {
    return attempt(() => this.updateRaw(table, where, values).count);
  }

  delete(table: string, where: Record<string, unknown>): Promise<number> {
    return attempt(() => this.deleteRaw(table, where).count);
  }

  async transaction<T>(fn: (tx: DbConnector) => Promise<T>): Promise<T> {
    const undo: Undo[] = [];
    const tx = new MemoryTransaction(this, undo);
    try {
      return await fn(tx);
    } catch (error) {
      for (const step of undo.reverse()) step();
      throw error;
    }
  }

  columns(table: string): Promise<string[]> {
    return Promise.resolve(this.table(table).columns.map((c) => c.name));
  }

  backup(): Promise<string> {
    const backupId = `respaldo-${randomUUID()}`;
    this.backups.set(backupId, { tables: cloneTables(this.tables), applied: [...this.applied] });
    return Promise.resolve(backupId);
  }

  restore(backupId: string): Promise<void> {
    return attempt(() => {
      const saved = this.backups.get(backupId);
      if (!saved) throw new Error(`No existe el respaldo ${backupId}`);
      this.tables = cloneTables(saved.tables);
      this.applied = [...saved.applied];
    });
  }

  snapshot(): Promise<Record<string, Row[]>> {
    return Promise.resolve(
      Object.fromEntries([...this.tables].map(([name, t]) => [name, structuredClone(t.rows)])),
    );
  }

  close(): Promise<void> {
    return Promise.resolve();
  }

  // --- operaciones con su deshacer (las usa la transacción) ---

  insertRaw(table: string, values: Record<string, unknown>): { row: Row; undo: Undo } {
    this.guard();
    const t = this.table(table);
    this.assertKnownColumns(table, t, values);
    const row: Row = { ...values, id: t.seq + 1 };
    for (const column of t.columns) this.validate(table, t, column, row);
    t.seq += 1;
    t.rows.push(row);
    return {
      row: structuredClone(row),
      undo: () => {
        t.rows = t.rows.filter((r) => r.id !== row.id);
      },
    };
  }

  updateRaw(
    table: string,
    where: Record<string, unknown>,
    values: Record<string, unknown>,
  ): { count: number; undo: Undo } {
    this.guard();
    const t = this.table(table);
    this.assertKnownColumns(table, t, values);
    const targets = t.rows.filter((r) => matches(r, where));
    const before = targets.map((r) => structuredClone(r));
    for (const row of targets) {
      const next: Row = { ...row, ...values, id: row.id };
      for (const column of t.columns.filter((c) => c.name in values)) this.validate(table, t, column, next);
    }
    for (const row of targets) Object.assign(row, values);
    return {
      count: targets.length,
      undo: () => {
        for (const old of before) {
          const current = t.rows.find((r) => r.id === old.id);
          if (current) Object.assign(current, old);
        }
      },
    };
  }

  deleteRaw(table: string, where: Record<string, unknown>): { count: number; undo: Undo } {
    this.guard();
    const t = this.table(table);
    const removed = t.rows.filter((r) => matches(r, where));
    for (const [name, other] of this.tables) {
      const fk = other.columns.find((c) => c.references === table);
      if (fk && other.rows.some((r) => removed.some((x) => x.id === r[fk.name])))
        throw new DbConstraintError('foreign_key', name, fk.name);
    }
    t.rows = t.rows.filter((r) => !removed.includes(r));
    return {
      count: removed.length,
      undo: () => {
        t.rows.push(...removed);
      },
    };
  }

  private table(name: string): Table {
    const t = this.tables.get(name);
    if (!t) throw new Error(`La tabla ${name} no existe (¿faltan migraciones?)`);
    return t;
  }

  private assertKnownColumns(name: string, t: Table, values: Record<string, unknown>): void {
    const unknown = Object.keys(values).filter((k) => !t.columns.some((c) => c.name === k));
    if (unknown.length) throw new Error(`Columnas inexistentes en ${name}: ${unknown.join(', ')}`);
  }

  private validate(name: string, t: Table, column: ColumnSpec, row: Row): void {
    const value = row[column.name];
    const empty = value === undefined || value === null || value === '';
    if (column.notNull && empty) throw new DbConstraintError('not_null', name, column.name);
    if (empty) return;
    if (column.unique && t.rows.some((r) => r.id !== row.id && r[column.name] === value))
      throw new DbConstraintError('unique', name, column.name);
    if (column.references && !this.table(column.references).rows.some((r) => r.id === value))
      throw new DbConstraintError('foreign_key', name, column.name);
    if (column.check && !column.check(value)) throw new DbConstraintError('check', name, column.name);
  }

  private applyUp(m: Migration): void {
    for (const spec of m.createTables ?? [])
      this.tables.set(spec.name, { columns: [...spec.columns], rows: [], seq: 0 });
    for (const { table, column } of m.addColumns ?? []) {
      const t = this.table(table);
      if (!t.columns.some((c) => c.name === column.name)) t.columns.push(column);
    }
  }

  private applyDown(m: Migration): void {
    for (const { table, column } of m.addColumns ?? []) {
      const t = this.table(table);
      t.columns = t.columns.filter((c) => c.name !== column.name);
      for (const row of t.rows) Reflect.deleteProperty(row, column.name);
    }
    for (const spec of [...(m.createTables ?? [])].reverse()) this.tables.delete(spec.name);
  }
}

/** Vista transaccional: cada escritura deja su deshacer; si la función falla se aplican en orden inverso. */
class MemoryTransaction implements DbConnector {
  readonly driver: string;

  constructor(
    private readonly db: MemoryDatabase,
    private readonly undo: Undo[],
  ) {
    this.driver = db.driver;
  }

  migrate(): Promise<string[]> {
    return Promise.reject(new Error('Las migraciones no se ejecutan dentro de una transacción'));
  }

  appliedMigrations(): Promise<string[]> {
    return this.db.appliedMigrations();
  }

  async insert(table: string, values: Record<string, unknown>): Promise<Row> {
    await Promise.resolve();
    const { row, undo } = this.db.insertRaw(table, values);
    this.undo.push(undo);
    return row;
  }

  select(table: string, where?: Record<string, unknown>): Promise<Row[]> {
    return this.db.select(table, where);
  }

  async update(
    table: string,
    where: Record<string, unknown>,
    values: Record<string, unknown>,
  ): Promise<number> {
    await Promise.resolve();
    const { count, undo } = this.db.updateRaw(table, where, values);
    this.undo.push(undo);
    return count;
  }

  async delete(table: string, where: Record<string, unknown>): Promise<number> {
    await Promise.resolve();
    const { count, undo } = this.db.deleteRaw(table, where);
    this.undo.push(undo);
    return count;
  }

  transaction<T>(fn: (tx: DbConnector) => Promise<T>): Promise<T> {
    return fn(this);
  }

  columns(table: string): Promise<string[]> {
    return this.db.columns(table);
  }

  backup(): Promise<string> {
    return this.db.backup();
  }

  restore(backupId: string): Promise<void> {
    return this.db.restore(backupId);
  }

  snapshot(): Promise<Record<string, Row[]>> {
    return this.db.snapshot();
  }

  close(): Promise<void> {
    return Promise.resolve();
  }
}
