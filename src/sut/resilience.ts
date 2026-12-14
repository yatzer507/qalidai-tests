/** Patrones de resiliencia del servicio simulado: reintento con la misma clave y circuit breaker. */
export class CircuitOpenError extends Error {
  constructor() {
    super('Circuito abierto: la pasarela de pago está fallando');
    this.name = 'CircuitOpenError';
  }
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  options: { attempts: number; retryOn: (error: unknown) => boolean },
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= options.attempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (!options.retryOn(error)) throw error;
    }
  }
  throw lastError;
}

/** Cerrado -> abierto tras `threshold` fallos seguidos; tras `cooldownMs` deja pasar una llamada de prueba. */
export class CircuitBreaker {
  private failures = 0;
  private openedAt: number | undefined;

  constructor(
    private readonly threshold: number,
    private readonly cooldownMs: number,
    private readonly now: () => number,
  ) {}

  get state(): 'cerrado' | 'abierto' | 'semiabierto' {
    if (this.openedAt === undefined) return 'cerrado';
    return this.now() - this.openedAt >= this.cooldownMs ? 'semiabierto' : 'abierto';
  }

  async call<T>(fn: () => Promise<T>): Promise<T> {
    if (this.state === 'abierto') throw new CircuitOpenError();
    try {
      const result = await fn();
      this.failures = 0;
      this.openedAt = undefined;
      return result;
    } catch (error) {
      this.failures += 1;
      if (this.state === 'semiabierto' || this.failures >= this.threshold) this.openedAt = this.now();
      throw error;
    }
  }
}
