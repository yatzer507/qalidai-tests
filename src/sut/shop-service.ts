import { randomBytes, randomInt, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import {
  DbConstraintError,
  DbUnavailableError,
  type Connectors,
  type QueueMessage,
  type Row,
} from '../connectors';
import { PaymentTimeoutError } from '../connectors/memory/payments';
import { TestClock } from './clock';
import { byName, dateTime, money, text } from './i18n';
import { CircuitBreaker, CircuitOpenError, withRetry } from './resilience';
import { TokenService, type TokenClaims } from './tokens';

/**
 * Servicio de referencia (tienda) que corre en memoria sobre los conectores. Hace de "sistema bajo prueba"
 * mientras no haya uno real: implementa los controles que piden SCRUM-68..75 (transacciones, bloqueo optimista,
 * idempotencia, circuit breaker, OWASP, eventos, correo, pagos, trazas e i18n). Con un sistema real, el
 * driver "http" de ShopApi apunta a su API y este archivo deja de usarse (ver docs/CONECTORES.md).
 */
export interface ShopRequest {
  method: string;
  path: string;
  headers?: Record<string, string>;
  body?: unknown;
}

export interface ShopResponse {
  status: number;
  headers: Record<string, string>;
  body: unknown;
}

export interface ShopSettings {
  trackingBaseUrl: string;
  currency: string;
  maxQuantity: number;
  loginAttemptsPerMinute: number;
  otpTtlMs: number;
  breaker: { threshold: number; cooldownMs: number };
  /** Mutación de sistema (QA_SUT_MUTANTE): apaga un control a propósito para medir si las pruebas lo detectan. */
  mutant?: SutMutant;
}

/** Controles que la mutación de sistema puede apagar (npm run mutacion:sistema). */
export const SUT_MUTANTS = [
  'sin-idempotencia',
  'sin-bola',
  'sin-bfla',
  'sin-escape',
  'sin-limite-cantidad',
  'sin-rate-limit',
  'sin-control-stock',
] as const;
export type SutMutant = (typeof SUT_MUTANTS)[number];

/** Lee QA_SUT_MUTANTE; un nombre desconocido es un error para no medir sin querer el sistema sano. */
export function mutantFromEnv(value = process.env.QA_SUT_MUTANTE): SutMutant | undefined {
  if (!value) return undefined;
  if (!(SUT_MUTANTS as readonly string[]).includes(value))
    throw new Error(`QA_SUT_MUTANTE desconocido: ${value}. Opciones: ${SUT_MUTANTS.join(', ')}`);
  return value as SutMutant;
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const SECURITY_HEADERS: Record<string, string> = {
  'content-security-policy': "default-src 'self'; frame-ancestors 'none'",
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'x-content-type-options': 'nosniff',
  'content-type': 'application/json; charset=utf-8',
};

export const ORDER_TOPIC = 'orders';

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );

const hashPassword = (password: string) => {
  const salt = randomBytes(16).toString('hex');
  return `scrypt$${salt}$${scryptSync(password, salt, 32).toString('hex')}`;
};

const checkPassword = (password: string, stored: string) => {
  const [, salt, hash] = stored.split('$');
  if (!salt || !hash) return false;
  const given = scryptSync(password, salt, 32);
  return timingSafeEqual(given, Buffer.from(hash, 'hex'));
};

const maskEmail = (email: string) => {
  const at = email.lastIndexOf('@');
  return at > 0 ? `${email.charAt(0)}***${email.slice(at)}` : '***';
};

class ConflictError extends Error {}

interface Trace {
  traceId: string;
  parentId: string;
}

export class ShopService {
  readonly clock = new TestClock();
  readonly tokens: TokenService;
  readonly breaker: CircuitBreaker;
  /** Correos que no se pudieron enviar y esperan reintento (outbox). */
  readonly pendingMail: { to: string; subject: string; text: string }[] = [];
  private readonly loginFailures = new Map<string, number[]>();
  private readonly otps = new Map<string, { code: string; expiresAt: number; used: boolean }>();

  constructor(
    readonly connectors: Connectors,
    readonly settings: ShopSettings,
  ) {
    this.tokens = new TokenService(randomUUID(), () => this.clock.now());
    this.breaker = new CircuitBreaker(settings.breaker.threshold, settings.breaker.cooldownMs, () =>
      this.clock.now(),
    );
    connectors.queue.subscribe(ORDER_TOPIC, (m) => this.onOrderEvent(m), { maxAttempts: 3 });
  }

  private mutated(name: SutMutant): boolean {
    return this.settings.mutant === name;
  }

  // ---------- preparación ----------

  async seedUser(u: {
    email: string;
    name: string;
    password: string;
    role: string;
    locale: string;
    timezone: string;
  }) {
    const { password, ...rest } = u;
    return this.connectors.db.insert('users', { ...rest, password_hash: hashPassword(password) });
  }

  async seedProduct(p: { sku: string; name: string; price: number; stock: number }) {
    return this.connectors.db.insert('products', { ...p, version: 1 });
  }

  // ---------- entrada HTTP ----------

  async handle(req: ShopRequest): Promise<ShopResponse> {
    const trace = this.traceFrom(req.headers?.traceparent);
    const started = this.clock.now();
    let status = 500;
    try {
      const body = typeof req.body === 'string' ? this.parseJson(req.body) : req.body;
      const result = await this.route({ ...req, body }, trace);
      status = result.status;
      return {
        status,
        headers: { ...SECURITY_HEADERS, traceparent: this.traceparent(trace) },
        body: result.body,
      };
    } catch (error) {
      const http = this.toHttp(error);
      status = http.status;
      return {
        status,
        headers: { ...SECURITY_HEADERS, traceparent: this.traceparent(trace) },
        body: { error: http.code, message: http.message },
      };
    } finally {
      this.connectors.telemetry.recordSpan({
        traceId: trace.traceId,
        spanId: trace.parentId,
        name: `${req.method} ${req.path.replace(/\d+/g, ':id')}`,
        service: 'api',
        status: status >= 500 ? 'error' : 'ok',
        attributes: { 'http.status_code': status, 'duration.ms': this.clock.now() - started },
      });
      this.connectors.telemetry.log({
        level: status >= 500 ? 'error' : 'info',
        event: 'http.request',
        traceId: trace.traceId,
        method: req.method,
        path: req.path,
        status,
      });
    }
  }

  /** Procesa los eventos pendientes de la cola (consumidores) y reintenta los correos pendientes. */
  async processBackground(): Promise<void> {
    await this.connectors.queue.drain();
  }

  async retryPendingMail(): Promise<number> {
    let sent = 0;
    while (this.pendingMail.length) {
      const mail = this.pendingMail[0];
      if (!mail) break;
      await this.connectors.mail.send(mail);
      this.pendingMail.shift();
      sent += 1;
    }
    return sent;
  }

  // ---------- rutas ----------

  private route(req: ShopRequest, trace: Trace): Promise<{ status: number; body: unknown }> {
    const key = `${req.method.toUpperCase()} ${req.path.split('?')[0]?.replace(/\/\d+/g, '/:id') ?? ''}`;
    const routes: Record<string, () => Promise<{ status: number; body: unknown }>> = {
      'POST /auth/login': () => this.login(req.body),
      'POST /auth/logout': () => this.logout(req),
      'POST /auth/otp': () => this.requestOtp(req.body),
      'POST /auth/otp/verify': () => this.verifyOtp(req.body),
      'POST /users': () => this.register(req.body),
      'GET /users/me': () => this.me(req),
      'GET /products': () => this.products(req),
      'POST /orders': () => this.placeOrder(req, trace),
      'GET /orders/:id': () => this.getOrder(req),
      'GET /orders/:id/receipt': () => this.receipt(req),
      'POST /orders/:id/cancel': () => this.cancelOrder(req),
      'POST /orders/:id/refunds': () => this.refund(req),
      'GET /admin/users': () => this.adminUsers(req),
      'POST /webhooks/payments': () => this.webhook(req),
    };
    const handler = routes[key];
    if (!handler) throw new HttpError(404, 'no_encontrado', 'Recurso no encontrado');
    return handler();
  }

  private async login(body: unknown) {
    const { email, password } = (body ?? {}) as { email?: string; password?: string };
    const key = (email ?? '').toLowerCase();
    const recent = (this.loginFailures.get(key) ?? []).filter((t) => this.clock.now() - t < 60_000);
    if (recent.length >= this.settings.loginAttemptsPerMinute && !this.mutated('sin-rate-limit'))
      throw new HttpError(429, 'demasiados_intentos', 'Demasiados intentos. Espera un minuto.');
    const [user] = await this.connectors.db.select('users', { email: key });
    if (!user || !password || !checkPassword(password, String(user.password_hash))) {
      this.loginFailures.set(key, [...recent, this.clock.now()]);
      throw new HttpError(401, 'credenciales_invalidas', 'Credenciales inválidas');
    }
    this.loginFailures.delete(key);
    return { status: 200, body: { token: this.tokens.issue(user.id, String(user.role)) } };
  }

  private logout(req: ShopRequest) {
    this.auth(req);
    this.tokens.revoke(this.bearer(req) ?? '');
    return Promise.resolve({ status: 204, body: null });
  }

  private async register(body: unknown) {
    const b = (body ?? {}) as Record<string, unknown>;
    const name = typeof b.name === 'string' ? b.name.normalize('NFC') : '';
    if (!name || typeof b.email !== 'string' || typeof b.password !== 'string')
      throw new HttpError(400, 'datos_invalidos', 'Nombre, correo y contraseña son obligatorios');
    const user = await this.seedUser({
      email: b.email.toLowerCase(),
      name,
      password: b.password,
      role: 'customer',
      locale: typeof b.locale === 'string' ? b.locale : 'es-PA',
      timezone: typeof b.timezone === 'string' ? b.timezone : 'America/Panama',
    });
    return { status: 201, body: { id: user.id, name: user.name, email: user.email } };
  }

  private async me(req: ShopRequest) {
    const user = await this.currentUser(req);
    return { status: 200, body: { id: user.id, name: user.name, email: user.email, role: user.role } };
  }

  private async products(req: ShopRequest) {
    const params = new URLSearchParams(req.path.split('?')[1] ?? '');
    const q = (params.get('q') ?? '').toLowerCase();
    const locale = params.get('locale') ?? 'es';
    const list = (await this.connectors.db.select('products'))
      .filter((p) => String(p.name).toLowerCase().includes(q))
      .map((p) => ({
        id: p.id,
        sku: String(p.sku),
        name: String(p.name),
        price: Number(p.price),
        stock: Number(p.stock),
      }));
    if (params.get('sort') === 'name') list.sort(byName(locale));
    return { status: 200, body: { products: list, total: list.length } };
  }

  private async placeOrder(req: ShopRequest, trace: Trace) {
    const user = await this.currentUser(req);
    const b = (req.body ?? {}) as {
      lines?: { sku?: string; quantity?: number }[];
      card?: string;
      note?: string;
    };
    const header = this.mutated('sin-idempotencia') ? undefined : req.headers?.['idempotency-key'];
    const idempotencyKey = header ?? randomUUID();
    const existing = await this.connectors.db.select('orders', { idempotency_key: idempotencyKey });
    if (existing[0]) return { status: 200, body: await this.orderView(existing[0]) };
    const lines = this.validLines(b.lines);
    const order = await withRetry(() => this.orderTransaction(user, lines, b, idempotencyKey, trace), {
      attempts: 3,
      retryOn: (e) => e instanceof ConflictError,
    });
    await this.connectors.queue.publish(ORDER_TOPIC, {
      id: `evt_${randomUUID()}`,
      type: 'order.created',
      payload: { orderId: order.id, total: Number(order.total), status: order.status },
      headers: { traceparent: this.traceparent(trace) },
    });
    this.span(trace, 'queue.publish', 'cola', 'ok');
    if (order.status === 'pagada') await this.sendConfirmation(user, order, trace);
    return { status: 201, body: await this.orderView(order) };
  }

  private validLines(lines: { sku?: string; quantity?: number }[] | undefined) {
    if (!Array.isArray(lines) || !lines.length)
      throw new HttpError(400, 'datos_invalidos', 'La orden no tiene líneas');
    for (const line of lines) {
      const q = line.quantity;
      const max = this.mutated('sin-limite-cantidad') ? Number.MAX_SAFE_INTEGER : this.settings.maxQuantity;
      if (typeof q !== 'number' || !Number.isInteger(q) || q < 1 || q > max)
        throw new HttpError(
          400,
          'cantidad_invalida',
          `La cantidad debe estar entre 1 y ${String(this.settings.maxQuantity)}`,
        );
    }
    return lines as { sku: string; quantity: number }[];
  }

  private async orderTransaction(
    user: Row,
    lines: { sku: string; quantity: number }[],
    b: { card?: string; note?: string },
    idempotencyKey: string,
    trace: Trace,
  ): Promise<Row> {
    try {
      const order = await this.connectors.db.transaction(async (tx) => {
        let total = 0;
        const priced: { product: Row; quantity: number }[] = [];
        for (const line of lines) {
          const [product] = await tx.select('products', { sku: line.sku });
          if (!product) throw new HttpError(400, 'producto_inexistente', `No existe el producto ${line.sku}`);
          if (Number(product.stock) < line.quantity && !this.mutated('sin-control-stock'))
            throw new HttpError(409, 'sin_stock', 'No hay stock suficiente');
          const updated = await tx.update(
            'products',
            { id: product.id, version: product.version },
            { stock: Number(product.stock) - line.quantity, version: Number(product.version) + 1 },
          );
          if (!updated) throw new ConflictError('El producto cambió mientras se compraba');
          total += Number(product.price) * line.quantity;
          priced.push({ product, quantity: line.quantity });
        }
        total = Math.round(total * 100) / 100;
        const created = await tx.insert('orders', {
          user_id: user.id,
          status: 'creada',
          total,
          currency: this.settings.currency,
          note: b.note ?? null,
          idempotency_key: idempotencyKey,
          created_at: this.clock.now(),
        });
        for (const p of priced)
          await tx.insert('order_lines', {
            order_id: created.id,
            product_id: p.product.id,
            quantity: p.quantity,
            unit_price: Number(p.product.price),
          });
        const charge = await this.charge(total, b.card ?? '', idempotencyKey, trace, user);
        const status = charge.status === 'requires_action' ? 'pendiente_autenticacion' : 'pagada';
        await tx.update(
          'orders',
          { id: created.id },
          { status, card_last4: charge.last4, charge_id: charge.id },
        );
        return { ...created, status, card_last4: charge.last4, charge_id: charge.id };
      });
      this.span(trace, 'db.transaction', 'db', 'ok');
      return order;
    } catch (error) {
      this.span(trace, 'db.transaction', 'db', 'error');
      throw error;
    }
  }

  private async charge(amount: number, card: string, idempotencyKey: string, trace: Trace, user: Row) {
    try {
      const charge = await this.breaker.call(() =>
        withRetry(
          () =>
            this.connectors.payments.charge({
              amount,
              currency: this.settings.currency,
              card,
              idempotencyKey,
            }),
          { attempts: 3, retryOn: (e) => e instanceof PaymentTimeoutError },
        ),
      );
      this.span(trace, 'payments.charge', 'pagos', 'ok');
      if (charge.status === 'declined' || charge.status === 'insufficient_funds') {
        this.connectors.telemetry.log({
          level: 'error',
          event: 'payment.failed',
          traceId: trace.traceId,
          reason: charge.status,
          customer: maskEmail(String(user.email)),
        });
        throw new HttpError(
          402,
          charge.status === 'declined' ? 'tarjeta_rechazada' : 'fondos_insuficientes',
          charge.status === 'declined'
            ? 'La tarjeta fue rechazada. Usa otro medio de pago.'
            : 'La tarjeta no tiene fondos suficientes.',
        );
      }
      return charge;
    } catch (error) {
      if (error instanceof HttpError) throw error;
      this.span(trace, 'payments.charge', 'pagos', 'error');
      this.connectors.telemetry.log({
        level: 'error',
        event: 'payment.failed',
        traceId: trace.traceId,
        reason: error instanceof Error ? error.name : 'desconocido',
        customer: maskEmail(String(user.email)),
      });
      throw new HttpError(
        503,
        error instanceof CircuitOpenError ? 'circuito_abierto' : 'pasarela_no_disponible',
        'El pago no está disponible en este momento. Intenta de nuevo en unos minutos.',
      );
    }
  }

  private async sendConfirmation(user: Row, order: Row, trace: Trace) {
    const locale = String(user.locale);
    const vars = {
      name: String(user.name),
      orderId: String(order.id),
      total: money(Number(order.total), String(order.currency), locale),
      trackingUrl: `${this.settings.trackingBaseUrl}/${String(order.id)}`,
    };
    const mail = {
      to: String(user.email),
      subject: text(locale, 'subject', vars),
      text: (['greeting', 'order', 'total', 'tracking'] as const)
        .map((k) => text(locale, k, vars))
        .join('\n'),
    };
    try {
      await this.connectors.mail.send(mail);
      this.span(trace, 'mail.send', 'correo', 'ok');
    } catch {
      this.pendingMail.push(mail);
      this.span(trace, 'mail.send', 'correo', 'error');
      this.connectors.telemetry.log({
        level: 'warn',
        event: 'mail.pending',
        traceId: trace.traceId,
        orderId: order.id,
      });
    }
  }

  private async orderView(order: Row) {
    const lines = await this.connectors.db.select('order_lines', { order_id: order.id });
    return {
      id: order.id,
      userId: order.user_id,
      status: order.status,
      total: Number(order.total),
      currency: order.currency,
      cardLast4: order.card_last4 ?? null,
      note: typeof order.note === 'string' ? this.escapeNote(order.note) : null,
      lines: lines.map((l) => ({
        productId: l.product_id,
        quantity: l.quantity,
        unitPrice: Number(l.unit_price),
      })),
    };
  }

  private async ownOrder(req: ShopRequest): Promise<{ user: Row; order: Row }> {
    const user = await this.currentUser(req);
    const id = Number(/\/orders\/(\d+)/.exec(req.path)?.[1]);
    const [order] = await this.connectors.db.select('orders', { id });
    // BOLA: la orden de otro cliente responde igual que una que no existe
    const owner = order?.user_id === user.id || user.role === 'admin' || this.mutated('sin-bola');
    if (!order || !owner) throw new HttpError(404, 'no_encontrado', 'Recurso no encontrado');
    return { user, order };
  }

  private async getOrder(req: ShopRequest) {
    const { order } = await this.ownOrder(req);
    return { status: 200, body: await this.orderView(order) };
  }

  private async receipt(req: ShopRequest) {
    const { user, order } = await this.ownOrder(req);
    const locale = String(user.locale);
    return {
      status: 200,
      body: {
        orderId: order.id,
        total: money(Number(order.total), String(order.currency), locale),
        createdAt: dateTime(Number(order.created_at), locale, String(user.timezone)),
      },
    };
  }

  private async cancelOrder(req: ShopRequest) {
    const { order } = await this.ownOrder(req);
    await this.connectors.db.update('orders', { id: order.id }, { status: 'cancelada' });
    return { status: 200, body: { id: order.id, status: 'cancelada' } };
  }

  private async refund(req: ShopRequest) {
    this.requireRole(req, 'admin');
    const { order } = await this.ownOrder(req);
    const amount = Number((req.body as { amount?: number } | undefined)?.amount);
    try {
      const charge = await this.connectors.payments.refund(String(order.charge_id), amount);
      return { status: 200, body: { orderId: order.id, refunded: charge.refunded, charged: charge.amount } };
    } catch (error) {
      throw new HttpError(
        400,
        'reembolso_invalido',
        error instanceof Error ? error.message : 'Reembolso inválido',
      );
    }
  }

  private async adminUsers(req: ShopRequest) {
    this.requireRole(req, 'admin');
    const users = await this.connectors.db.select('users');
    return { status: 200, body: { users: users.map((u) => ({ id: u.id, email: u.email, role: u.role })) } };
  }

  private async webhook(req: ShopRequest) {
    const raw = JSON.stringify(req.body ?? {});
    if (req.headers?.['x-signature'] !== this.connectors.payments.sign(raw))
      throw new HttpError(401, 'firma_invalida', 'Firma del webhook inválida');
    const event = (req.body ?? {}) as { eventId?: string; type?: string; chargeId?: string };
    try {
      await this.connectors.db.insert('processed_events', { event_id: event.eventId });
    } catch (error) {
      if (error instanceof DbConstraintError && error.constraint === 'unique')
        return { status: 200, body: { recibido: true, duplicado: true } };
      throw error;
    }
    if (event.type === 'payment.succeeded') {
      await this.connectors.db.update('orders', { charge_id: event.chargeId }, { status: 'pagada' });
      this.connectors.telemetry.log({
        level: 'info',
        event: 'order.status_changed',
        chargeId: event.chargeId,
        status: 'pagada',
      });
    }
    return { status: 200, body: { recibido: true, duplicado: false } };
  }

  private async requestOtp(body: unknown) {
    const email = ((body as { email?: string } | undefined)?.email ?? '').toLowerCase();
    const [user] = await this.connectors.db.select('users', { email });
    if (user) {
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
      this.otps.set(email, { code, expiresAt: this.clock.now() + this.settings.otpTtlMs, used: false });
      await this.connectors.mail.send({
        to: email,
        subject: 'OTP',
        text: text(String(user.locale), 'otp', { code }),
      });
    }
    // Misma respuesta exista o no el correo (no revela usuarios)
    return { status: 202, body: { enviado: true } };
  }

  private verifyOtp(body: unknown) {
    const { email, code } = (body ?? {}) as { email?: string; code?: string };
    const otp = this.otps.get(String(email).toLowerCase());
    if (!otp || otp.used || otp.code !== code || this.clock.now() > otp.expiresAt)
      throw new HttpError(400, 'codigo_invalido', 'El código no es válido o venció');
    otp.used = true;
    return Promise.resolve({ status: 200, body: { verificado: true } });
  }

  // ---------- consumidor de eventos ----------

  private async onOrderEvent(message: QueueMessage): Promise<void> {
    if (message.type !== 'order.created') throw new Error(`Tipo de evento desconocido: ${message.type}`);
    const orderId = Number(message.payload.orderId);
    if (!Number.isInteger(orderId)) throw new Error('Evento sin orderId');
    const done = await this.connectors.db.select('processed_events', { event_id: message.id });
    if (done.length) return;
    await this.connectors.db.transaction(async (tx) => {
      await tx.insert('processed_events', { event_id: message.id });
      await tx.update('orders', { id: orderId, status: 'pagada' }, { status: 'preparando' });
    });
    const traceId = message.headers.traceparent?.split('-')[1];
    this.connectors.telemetry.log({ level: 'info', event: 'order.preparing', traceId, orderId });
  }

  // ---------- utilidades ----------

  private bearer(req: ShopRequest): string | undefined {
    return req.headers?.authorization?.replace(/^Bearer\s+/i, '');
  }

  private auth(req: ShopRequest): TokenClaims {
    const claims = this.tokens.verify(this.bearer(req));
    if (!claims) throw new HttpError(401, 'no_autenticado', 'Sesión inválida o vencida');
    return claims;
  }

  private escapeNote(note: string): string {
    return this.mutated('sin-escape') ? note : escapeHtml(note);
  }

  private requireRole(req: ShopRequest, role: string): void {
    if (this.auth(req).role !== role && !this.mutated('sin-bfla'))
      throw new HttpError(403, 'prohibido', 'No tienes permiso para esta acción');
  }

  private async currentUser(req: ShopRequest): Promise<Row> {
    const claims = this.auth(req);
    const [user] = await this.connectors.db.select('users', { id: claims.sub });
    if (!user) throw new HttpError(401, 'no_autenticado', 'Sesión inválida o vencida');
    return user;
  }

  private parseJson(raw: string): unknown {
    try {
      return JSON.parse(raw);
    } catch {
      throw new HttpError(400, 'json_invalido', 'El cuerpo de la petición no es JSON válido');
    }
  }

  private toHttp(error: unknown): HttpError {
    if (error instanceof HttpError) return error;
    if (error instanceof DbUnavailableError)
      return new HttpError(
        503,
        'servicio_no_disponible',
        'Estamos teniendo problemas. Intenta de nuevo en unos minutos.',
      );
    if (error instanceof DbConstraintError && error.constraint === 'unique')
      return new HttpError(409, 'duplicado', 'El registro ya existe');
    if (error instanceof DbConstraintError)
      return new HttpError(400, 'datos_invalidos', 'Los datos no son válidos');
    return new HttpError(500, 'error_interno', 'Ocurrió un error inesperado');
  }

  private traceFrom(header: string | undefined): Trace {
    const match = /^00-([0-9a-f]{32})-([0-9a-f]{16})-0[01]$/.exec(header ?? '');
    return {
      traceId: match?.[1] ?? randomBytes(16).toString('hex'),
      parentId: randomBytes(8).toString('hex'),
    };
  }

  private traceparent(trace: Trace): string {
    return `00-${trace.traceId}-${trace.parentId}-01`;
  }

  private span(trace: Trace, name: string, service: string, status: 'ok' | 'error'): void {
    this.connectors.telemetry.recordSpan({
      traceId: trace.traceId,
      spanId: randomBytes(8).toString('hex'),
      parentId: trace.parentId,
      name,
      service,
      status,
      attributes: {},
    });
  }
}
