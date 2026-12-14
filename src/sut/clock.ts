/** Reloj controlable del servicio simulado: las pruebas avanzan el tiempo (OTP, tokens, ventanas, enfriamiento). */
export class TestClock {
  private offset = 0;

  now(): number {
    return Date.now() + this.offset;
  }

  /** Fija la hora actual (ej. la fecha de una orden para probar zonas horarias). */
  set(epochMs: number): void {
    this.offset = epochMs - Date.now();
  }

  advance(ms: number): void {
    this.offset += ms;
  }
}
