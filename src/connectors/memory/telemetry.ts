import type { LogEntry, Span, TelemetryConnector } from '../types';

/**
 * Trazas y logs en memoria (equivale a un colector OpenTelemetry + Jaeger/Tempo y a CloudWatch/Loki).
 * Los logs se guardan también como líneas JSON tal cual se escribirían, para buscar datos personales.
 */
export class MemoryTelemetry implements TelemetryConnector {
  readonly driver: string = 'memory';
  private readonly spanList: Span[] = [];
  private readonly lines: string[] = [];

  recordSpan(span: Span): void {
    this.spanList.push(structuredClone(span));
  }

  log(entry: LogEntry): void {
    this.lines.push(JSON.stringify({ ts: new Date().toISOString(), ...entry }));
  }

  spans(traceId: string): Promise<Span[]> {
    return Promise.resolve(structuredClone(this.spanList.filter((s) => s.traceId === traceId)));
  }

  logs(filter: { traceId?: string; level?: LogEntry['level'] } = {}): Promise<LogEntry[]> {
    const entries = this.lines.map((l) => JSON.parse(l) as LogEntry);
    return Promise.resolve(
      entries.filter(
        (e) =>
          (!filter.traceId || e.traceId === filter.traceId) && (!filter.level || e.level === filter.level),
      ),
    );
  }

  rawLogs(): Promise<string[]> {
    return Promise.resolve([...this.lines]);
  }
}
