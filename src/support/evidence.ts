import type { TestInfo } from '@playwright/test';

/**
 * Evidencia por caso de prueba, además de lo que guarda Playwright (captura, video y trace):
 * consola del navegador, errores de la página, peticiones fallidas o con estado >= 400 y el intercambio con la API.
 * Todo se adjunta al reporte (HTML, Allure y JSON), y de ahí sale a la subtarea [Ejecución] de Jira.
 */
const SENSITIVE = /pass(word)?|token|secret|authorization|cookie/i;

/** Oculta valores sensibles (contraseñas, tokens) antes de guardarlos como evidencia. */
export function mask(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(mask);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [
        k,
        SENSITIVE.test(k) ? '***' : mask(v),
      ]),
    );
  }
  return value;
}

export interface ApiExchange {
  method: string;
  url: string;
  request?: unknown;
  status: number;
  durationMs: number;
  response?: unknown;
}

export class EvidenceLog {
  readonly console: string[] = [];
  readonly network: string[] = [];
  readonly api: ApiExchange[] = [];

  addConsole(type: string, text: string): void {
    this.console.push(`[${new Date().toISOString()}] ${type.toUpperCase()} ${text}`);
  }

  addNetwork(line: string): void {
    this.network.push(`[${new Date().toISOString()}] ${line}`);
  }

  addApi(exchange: ApiExchange): void {
    this.api.push({ ...exchange, request: mask(exchange.request), response: mask(exchange.response) });
  }

  async attachTo(testInfo: TestInfo): Promise<void> {
    if (this.console.length)
      await testInfo.attach('consola.log', { body: this.console.join('\n'), contentType: 'text/plain' });
    if (this.network.length)
      await testInfo.attach('red.log', { body: this.network.join('\n'), contentType: 'text/plain' });
    if (this.api.length)
      await testInfo.attach('api.json', {
        body: JSON.stringify(this.api, null, 2),
        contentType: 'application/json',
      });
  }
}
