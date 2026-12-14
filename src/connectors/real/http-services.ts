import { createHmac } from 'node:crypto';
import type {
  Charge,
  ChargeStatus,
  FaultInjector,
  FaultMode,
  FaultTarget,
  LogEntry,
  Mail,
  MailConnector,
  PaymentsConnector,
  Span,
  TelemetryConnector,
} from '../types';
import { cloudWatchLogs, parseLogLines } from './aws';
import { httpJson, required, trimSlash } from './support';

/** Mailpit (SMTP de pruebas con API HTTP): MAILPIT_URL. También sirve MailHog con cambios menores. */
export class MailpitMail implements MailConnector {
  readonly driver: string = 'mailpit';
  private readonly base = trimSlash(required('MAILPIT_URL', 'mailpit'));

  async send(mail: Mail): Promise<void> {
    await httpJson(`${this.base}/api/v1/send`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        From: { Email: process.env.QA_MAIL_FROM ?? 'qa@tienda.test' },
        To: [{ Email: mail.to }],
        Subject: mail.subject,
        Text: mail.text,
        HTML: mail.html ?? '',
      }),
    });
  }

  async inbox(to: string): Promise<Mail[]> {
    const list = await httpJson<{ messages?: { ID: string }[] }>(
      `${this.base}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`,
    );
    const out: Mail[] = [];
    for (const m of list.messages ?? []) {
      const full = await httpJson<{ Subject: string; Text: string; HTML: string }>(
        `${this.base}/api/v1/message/${m.ID}`,
      );
      out.push({ to, subject: full.Subject, text: full.Text, html: full.HTML });
    }
    return out;
  }

  async clear(): Promise<void> {
    await httpJson(`${this.base}/api/v1/messages`, { method: 'DELETE' });
  }
}

/** Tarjetas de prueba -> métodos de pago de prueba de Stripe (modo test: STRIPE_API_KEY sk_test_...). */
const STRIPE_TEST_METHODS: Record<string, string> = {
  '4242424242424242': 'pm_card_visa',
  '4000000000000002': 'pm_card_chargeDeclined',
  '4000000000009995': 'pm_card_chargeDeclinedInsufficientFunds',
  '4000002500003155': 'pm_card_authenticationRequired',
};

const STRIPE_STATUS = (intent: {
  status?: string;
  last_payment_error?: { decline_code?: string };
}): ChargeStatus => {
  if (intent.status === 'succeeded') return 'succeeded';
  if (intent.status === 'requires_action') return 'requires_action';
  return intent.last_payment_error?.decline_code === 'insufficient_funds' ? 'insufficient_funds' : 'declined';
};

/** Stripe en modo test (STRIPE_API_URL, STRIPE_API_KEY, STRIPE_WEBHOOK_SECRET). Nunca con claves live. */
export class StripePayments implements PaymentsConnector {
  readonly driver: string = 'stripe';
  private readonly base = trimSlash(required('STRIPE_API_URL', 'stripe'));
  private readonly key = required('STRIPE_API_KEY', 'stripe');

  constructor() {
    if (!this.key.startsWith('sk_test_'))
      throw new Error('El conector de Stripe solo acepta claves de prueba (sk_test_)');
  }

  async charge(input: {
    amount: number;
    currency: string;
    card: string;
    idempotencyKey: string;
  }): Promise<Charge> {
    const intent = await this.post(
      '/v1/payment_intents',
      {
        amount: String(Math.round(input.amount * 100)),
        currency: input.currency.toLowerCase(),
        payment_method: STRIPE_TEST_METHODS[input.card] ?? 'pm_card_chargeDeclined',
        confirm: 'true',
        'automatic_payment_methods[enabled]': 'true',
        'automatic_payment_methods[allow_redirects]': 'never',
      },
      input.idempotencyKey,
    );
    return this.toCharge(intent, input);
  }

  async refund(chargeId: string, amount: number): Promise<Charge> {
    await this.post('/v1/refunds', { payment_intent: chargeId, amount: String(Math.round(amount * 100)) });
    const intent = await httpJson<Record<string, unknown>>(`${this.base}/v1/payment_intents/${chargeId}`, {
      headers: { authorization: `Bearer ${this.key}` },
    });
    return this.toCharge(intent);
  }

  async charges(): Promise<Charge[]> {
    const list = await httpJson<{ data: Record<string, unknown>[] }>(
      `${this.base}/v1/payment_intents?limit=20`,
      {
        headers: { authorization: `Bearer ${this.key}` },
      },
    );
    return list.data.map((i) => this.toCharge(i));
  }

  sign(body: string): string {
    return createHmac('sha256', required('STRIPE_WEBHOOK_SECRET', 'stripe')).update(body).digest('hex');
  }

  private post(path: string, form: Record<string, string>, idempotencyKey?: string) {
    return httpJson<Record<string, unknown>>(`${this.base}${path}`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.key}`,
        'content-type': 'application/x-www-form-urlencoded',
        ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}),
      },
      body: new URLSearchParams(form).toString(),
    });
  }

  private toCharge(
    intent: Record<string, unknown>,
    input?: { card: string; idempotencyKey: string },
  ): Charge {
    return {
      id: String(intent.id),
      amount: Number(intent.amount) / 100,
      currency: String(intent.currency).toUpperCase(),
      status: STRIPE_STATUS(intent),
      last4: input?.card.slice(-4) ?? '',
      idempotencyKey: input?.idempotencyKey ?? '',
      refunded: Number(intent.amount_refunded ?? 0) / 100,
    };
  }
}

/**
 * Lectura de telemetría real: trazas en Jaeger o Tempo con API compatible (JAEGER_URL) y logs en
 * CloudWatch (QA_LOG_SOURCE=cloudwatch) o Loki (QA_LOG_SOURCE=loki, LOKI_URL). La escritura la hace el sistema.
 */
export class RealTelemetry implements TelemetryConnector {
  readonly driver: string = 'otel';

  recordSpan(): void {
    throw new Error('Con telemetría real las trazas las emite el sistema bajo prueba (OpenTelemetry)');
  }

  log(): void {
    throw new Error('Con telemetría real los logs los escribe el sistema bajo prueba');
  }

  async spans(traceId: string): Promise<Span[]> {
    interface JaegerSpan {
      traceID: string;
      spanID: string;
      operationName: string;
      processID: string;
      references?: { spanID: string }[];
      tags?: { key: string; value: string | number | boolean }[];
    }
    const out = await httpJson<{
      data?: { spans: JaegerSpan[]; processes: Record<string, { serviceName: string }> }[];
    }>(`${trimSlash(required('JAEGER_URL', 'jaeger'))}/api/traces/${traceId}`);
    return (out.data ?? []).flatMap((trace) =>
      trace.spans.map((s) => {
        const tags = Object.fromEntries((s.tags ?? []).map((t) => [t.key, t.value]));
        return {
          traceId: s.traceID,
          spanId: s.spanID,
          name: s.operationName,
          service: trace.processes[s.processID]?.serviceName ?? '?',
          status: tags.error === true ? 'error' : 'ok',
          attributes: tags,
          ...(s.references?.[0] ? { parentId: s.references[0].spanID } : {}),
        } satisfies Span;
      }),
    );
  }

  async logs(filter: { traceId?: string; level?: LogEntry['level'] } = {}): Promise<LogEntry[]> {
    const entries = parseLogLines(await this.rawLogs(filter.traceId));
    return entries.filter((e) => !filter.level || e.level === filter.level);
  }

  async rawLogs(traceId?: string): Promise<string[]> {
    if ((process.env.QA_LOG_SOURCE ?? 'cloudwatch') === 'cloudwatch')
      return cloudWatchLogs(traceId ? { traceId } : {});
    const query = traceId ? `{app="tienda"} |= "${traceId}"` : '{app="tienda"}';
    const out = await httpJson<{ data?: { result?: { values: [string, string][] }[] } }>(
      `${trimSlash(required('LOKI_URL', 'loki'))}/loki/api/v1/query_range?query=${encodeURIComponent(query)}`,
    );
    return (out.data?.result ?? []).flatMap((r) => r.values.map(([, line]) => line));
  }
}

/**
 * Toxiproxy delante de las dependencias reales (TOXIPROXY_URL y TOXIPROXY_PROXIES="db=postgres,payments=stripe").
 * timeout -> latencia de 30 s; error/down -> proxy deshabilitado.
 */
export class ToxiproxyFaults implements FaultInjector {
  readonly driver: string = 'toxiproxy';
  private readonly base = trimSlash(required('TOXIPROXY_URL', 'toxiproxy'));
  private readonly proxies = Object.fromEntries(
    (process.env.TOXIPROXY_PROXIES ?? '').split(',').map((pair) => pair.split('=').map((s) => s.trim())),
  ) as Record<string, string | undefined>;

  async inject(target: FaultTarget, mode: FaultMode): Promise<void> {
    const proxy = this.proxy(target);
    if (mode === 'timeout') {
      await httpJson(`${this.base}/proxies/${proxy}/toxics`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'qa_timeout', type: 'latency', attributes: { latency: 30000 } }),
      });
      return;
    }
    await httpJson(`${this.base}/proxies/${proxy}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ enabled: false }),
    });
  }

  async clear(target?: FaultTarget): Promise<void> {
    const targets = target ? [target] : (Object.keys(this.proxies) as FaultTarget[]);
    for (const t of targets) {
      const proxy = this.proxy(t);
      await fetch(`${this.base}/proxies/${proxy}/toxics/qa_timeout`, { method: 'DELETE' });
      await httpJson(`${this.base}/proxies/${proxy}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ enabled: true }),
      });
    }
  }

  check(): FaultMode | undefined {
    return undefined;
  }

  private proxy(target: FaultTarget): string {
    const name = this.proxies[target];
    if (!name) throw new Error(`TOXIPROXY_PROXIES no define un proxy para "${target}"`);
    return name;
  }
}
