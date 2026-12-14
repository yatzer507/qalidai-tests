import type { FaultInjector, FaultMode, FaultTarget } from './types';

/**
 * Inyección de fallos en memoria: el servicio simulado consulta check() antes de usar cada dependencia.
 * `times` = cuántas llamadas fallan (por defecto 1; "down" sin límite hasta clear()).
 */
export class MemoryFaults implements FaultInjector {
  readonly driver: string = 'memory';
  private readonly active = new Map<FaultTarget, { mode: FaultMode; remaining: number }>();

  inject(target: FaultTarget, mode: FaultMode, times?: number): Promise<void> {
    const remaining = times ?? (mode === 'down' ? Number.POSITIVE_INFINITY : 1);
    this.active.set(target, { mode, remaining });
    return Promise.resolve();
  }

  clear(target?: FaultTarget): Promise<void> {
    if (target) this.active.delete(target);
    else this.active.clear();
    return Promise.resolve();
  }

  check(target: FaultTarget): FaultMode | undefined {
    const fault = this.active.get(target);
    if (!fault) return undefined;
    fault.remaining -= 1;
    if (fault.remaining <= 0) this.active.delete(target);
    return fault.mode;
  }
}
