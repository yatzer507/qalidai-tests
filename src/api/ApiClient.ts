import { expect, type APIRequestContext, type APIResponse } from '@playwright/test';
import type { ApiExchange } from '../support/evidence';

/**
 * Cliente base para pruebas de API. Centraliza headers, token y validaciones comunes.
 * Extiéndelo por dominio (ej. ProductsApi, UsersApi) en lugar de llamar a request directamente.
 */
export class ApiClient {
  private token?: string;

  constructor(
    protected readonly request: APIRequestContext,
    /** Recibe cada petición y respuesta para guardarlas como evidencia del caso. */
    private readonly onExchange?: (exchange: ApiExchange) => void,
  ) {}

  private async record(
    method: string,
    url: string,
    request: unknown,
    send: () => Promise<APIResponse>,
  ): Promise<APIResponse> {
    const started = Date.now();
    const response = await send();
    if (this.onExchange) {
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        body = (await response.text()).slice(0, 2000);
      }
      this.onExchange({
        method,
        url: response.url(),
        request,
        status: response.status(),
        durationMs: Date.now() - started,
        response: body,
      });
    }
    return response;
  }

  setToken(token: string): void {
    this.token = token;
  }

  private headers(extra?: Record<string, string>): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
      ...extra,
    };
  }

  get(url: string, params?: Record<string, string | number | boolean>): Promise<APIResponse> {
    return this.record('GET', url, params, () => this.request.get(url, { headers: this.headers(), params }));
  }

  post(url: string, data?: unknown): Promise<APIResponse> {
    return this.record('POST', url, data, () => this.request.post(url, { headers: this.headers(), data }));
  }

  put(url: string, data?: unknown): Promise<APIResponse> {
    return this.record('PUT', url, data, () => this.request.put(url, { headers: this.headers(), data }));
  }

  patch(url: string, data?: unknown): Promise<APIResponse> {
    return this.record('PATCH', url, data, () => this.request.patch(url, { headers: this.headers(), data }));
  }

  delete(url: string): Promise<APIResponse> {
    return this.record('DELETE', url, undefined, () => this.request.delete(url, { headers: this.headers() }));
  }

  /** Valida el status y devuelve el cuerpo JSON tipado. */
  async json<T>(response: APIResponse, expectedStatus = 200): Promise<T> {
    expect(response.status(), `Status inesperado en ${response.url()}`).toBe(expectedStatus);
    return (await response.json()) as T;
  }
}
