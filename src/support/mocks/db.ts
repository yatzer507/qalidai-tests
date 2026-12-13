/**
 * Base de datos simulada (en memoria) para evidencia de persistencia.
 * La app demo no expone su base de datos: este mock registra lo que la prueba observa (ej. la orden confirmada)
 * y deja una "consulta" como evidencia, igual que se haría con una BD real en un ambiente propio.
 * Para una BD real, reemplaza esta clase por un cliente (pg, mysql2...) con la misma interfaz.
 */
export interface Row {
  id: number;
  [column: string]: unknown;
}

export class MockDatabase {
  private readonly tables = new Map<string, Row[]>();

  insert(table: string, values: Record<string, unknown>): Row {
    const rows = this.tables.get(table) ?? [];
    const row: Row = { ...values, id: rows.length + 1 };
    rows.push(row);
    this.tables.set(table, rows);
    return row;
  }

  select(table: string, where: (row: Row) => boolean = () => true): Row[] {
    return (this.tables.get(table) ?? []).filter(where);
  }

  isEmpty(): boolean {
    return [...this.tables.values()].every((rows) => !rows.length);
  }

  /** Volcado de todas las tablas para adjuntarlo como evidencia. */
  snapshot(): Record<string, Row[]> {
    return Object.fromEntries(this.tables);
  }
}
