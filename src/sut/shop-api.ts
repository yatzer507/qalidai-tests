import type { APIRequestContext } from '@playwright/test';
import { driverOf, type Connectors } from '../connectors';
import { data } from '../data';
import type { ApiExchange } from '../support/evidence';
import { ShopService, mutantFromEnv, type ShopResponse } from './shop-service';

/**
 * Cliente de la tienda que usan los pasos. Dos drivers con la misma interfaz:
 *  - memory (por defecto): ShopService en proceso, sembrado con data/<ambiente>/integracion.json.
 *  - http: la API real del producto en SHOP_API_URL (los clientes y productos ya deben existir en ese ambiente).
 */
export interface RequestOptions {
  token?: string;
  body?: unknown;
  headers?: Record<string, string>;
}

export interface ShopApi {
  readonly driver: string;
  /** Solo con el driver memory: acceso al servicio (reloj, outbox, circuit breaker). */
  readonly service?: ShopService;
  request(method: string, path: string, options?: RequestOptions): Promise<ShopResponse>;
  /** Token de sesión del cliente con ese alias (data/<ambiente>/integracion.json); `fresh` ignora la caché. */
  login(alias: string, fresh?: boolean): Promise<string>;
  /** Procesa colas y tareas en segundo plano (memoria); en http no hace nada: el sistema real lo hace solo. */
  background(): Promise<void>;
  dispose(): Promise<void>;
}

type Recorder = (exchange: ApiExchange) => void;

abstract class BaseShopApi implements ShopApi {
  abstract readonly driver: string;
  readonly service?: ShopService;
  private readonly tokens = new Map<string, string>();

  constructor(protected readonly record: Recorder) {}

  abstract request(method: string, path: string, options?: RequestOptions): Promise<ShopResponse>;
  abstract background(): Promise<void>;
  abstract dispose(): Promise<void>;

  async login(alias: string, fresh = false): Promise<string> {
    const cached = this.tokens.get(alias);
    if (cached && !fresh) return cached;
    const c = data.cliente(alias);
    const res = await this.request('POST', '/auth/login', { body: { email: c.email, password: c.password } });
    const token = (res.body as { token?: string } | undefined)?.token;
    if (res.status !== 200 || !token)
      throw new Error(`No se pudo iniciar sesión con "${alias}" (${String(res.status)})`);
    this.tokens.set(alias, token);
    return token;
  }

  protected headers(options: RequestOptions): Record<string, string> {
    return {
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
      ...(options.headers ?? {}),
    };
  }
}

class MemoryShopApi extends BaseShopApi {
  readonly driver = 'memory';

  constructor(
    override readonly service: ShopService,
    record: Recorder,
  ) {
    super(record);
  }

  async request(method: string, path: string, options: RequestOptions = {}): Promise<ShopResponse> {
    const started = Date.now();
    const res = await this.service.handle({
      method,
      path,
      headers: this.headers(options),
      body: options.body,
    });
    this.record({
      method,
      url: `memoria:${path}`,
      request: options.body,
      status: res.status,
      durationMs: Date.now() - started,
      response: res.body,
    });
    return res;
  }

  background(): Promise<void> {
    return this.service.processBackground();
  }

  dispose(): Promise<void> {
    return Promise.resolve();
  }
}

class HttpShopApi extends BaseShopApi {
  readonly driver = 'http';

  constructor(
    private readonly context: APIRequestContext,
    record: Recorder,
  ) {
    super(record);
  }

  async request(method: string, path: string, options: RequestOptions = {}): Promise<ShopResponse> {
    const started = Date.now();
    const res = await this.context.fetch(path, {
      method,
      headers: { 'content-type': 'application/json', ...this.headers(options) },
      ...(options.body === undefined ? {} : { data: options.body }),
    });
    const text = await res.text();
    let body: unknown = text;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      // respuesta no JSON: se deja como texto
    }
    this.record({
      method,
      url: res.url(),
      request: options.body,
      status: res.status(),
      durationMs: Date.now() - started,
      response: body,
    });
    return { status: res.status(), headers: res.headers(), body };
  }

  background(): Promise<void> {
    return Promise.resolve();
  }

  dispose(): Promise<void> {
    return this.context.dispose();
  }
}

/** Arma el servicio simulado con las reglas de data/<ambiente>/integracion.json y siembra clientes y productos. */
export async function createMemoryService(connectors: Connectors): Promise<ShopService> {
  const d = data.integracion();
  const service = new ShopService(connectors, {
    trackingBaseUrl: d.seguimiento,
    currency: d.reglas.moneda,
    maxQuantity: d.reglas.cantidadMaxima,
    loginAttemptsPerMinute: d.reglas.intentosLoginPorMinuto,
    otpTtlMs: d.reglas.otpVigenciaSegundos * 1000,
    breaker: {
      threshold: d.reglas.circuito.fallos,
      cooldownMs: d.reglas.circuito.enfriamientoSegundos * 1000,
    },
    mutant: mutantFromEnv(),
  });
  for (const c of Object.values(d.clientes)) await service.seedUser(c);
  for (const p of Object.values(d.productos)) await service.seedProduct(p);
  return service;
}

export async function createShopApi(
  connectors: Connectors,
  newContext: (baseURL: string) => Promise<APIRequestContext>,
  record: Recorder,
): Promise<ShopApi> {
  if (driverOf('sut') === 'http') {
    const baseURL = process.env.SHOP_API_URL;
    if (!baseURL)
      throw new Error('El driver http de la tienda necesita SHOP_API_URL (ver docs/CONECTORES.md)');
    return new HttpShopApi(await newContext(baseURL), record);
  }
  return new MemoryShopApi(await createMemoryService(connectors), record);
}
