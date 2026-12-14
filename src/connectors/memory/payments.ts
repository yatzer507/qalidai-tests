import { createHmac, randomUUID } from 'node:crypto';
import type { Charge, ChargeStatus, FaultMode, PaymentsConnector } from '../types';

/** La pasarela no respondió a tiempo (el cobro pudo haberse hecho: por eso se reintenta con la misma clave). */
export class PaymentTimeoutError extends Error {
  constructor() {
    super('La pasarela de pago no respondió a tiempo');
    this.name = 'PaymentTimeoutError';
  }
}

export class PaymentUnavailableError extends Error {
  constructor() {
    super('La pasarela de pago no está disponible');
    this.name = 'PaymentUnavailableError';
  }
}

/**
 * Tarjetas de prueba con el mismo comportamiento que las de Stripe en modo test: el número decide el resultado.
 * Se pueden sobrescribir desde data/<ambiente>/integracion.json (tarjetas).
 */
export const TEST_CARDS: Record<string, ChargeStatus> = {
  '4242424242424242': 'succeeded',
  '4000000000000002': 'declined',
  '4000000000009995': 'insufficient_funds',
  '4000002500003155': 'requires_action',
};

/**
 * Pasarela de pagos en memoria: idempotencia por clave (el mismo cobro no se repite), reembolsos con tope
 * y firma de webhooks HMAC. `fault` lo consulta antes de cobrar: "timeout" cobra pero no responde (el caso
 * peligroso de doble cobro), "error"/"down" no cobra.
 */
export class MemoryPayments implements PaymentsConnector {
  readonly driver: string = 'memory';
  private readonly list: Charge[] = [];

  constructor(
    private readonly webhookSecret: string,
    private readonly fault: () => FaultMode | undefined = () => undefined,
  ) {}

  charge(input: { amount: number; currency: string; card: string; idempotencyKey: string }): Promise<Charge> {
    const mode = this.fault();
    if (mode === 'error' || mode === 'down') return Promise.reject(new PaymentUnavailableError());
    const existing = this.list.find((c) => c.idempotencyKey === input.idempotencyKey);
    const charge = existing ?? this.create(input);
    if (mode === 'timeout') return Promise.reject(new PaymentTimeoutError());
    return Promise.resolve(structuredClone(charge));
  }

  refund(chargeId: string, amount: number): Promise<Charge> {
    const charge = this.list.find((c) => c.id === chargeId);
    if (!charge) return Promise.reject(new Error(`No existe el cobro ${chargeId}`));
    if (charge.status !== 'succeeded')
      return Promise.reject(new Error('Solo se reembolsan cobros aprobados'));
    const available = Math.round((charge.amount - charge.refunded) * 100) / 100;
    if (amount <= 0 || amount > available)
      return Promise.reject(new Error(`El reembolso supera lo disponible (${String(available)})`));
    charge.refunded = Math.round((charge.refunded + amount) * 100) / 100;
    return Promise.resolve(structuredClone(charge));
  }

  charges(): Promise<Charge[]> {
    return Promise.resolve(structuredClone(this.list));
  }

  sign(body: string): string {
    return createHmac('sha256', this.webhookSecret).update(body).digest('hex');
  }

  private create(input: { amount: number; currency: string; card: string; idempotencyKey: string }): Charge {
    const charge: Charge = {
      id: `ch_${randomUUID().replaceAll('-', '').slice(0, 16)}`,
      amount: input.amount,
      currency: input.currency,
      status: TEST_CARDS[input.card.replace(/\s+/g, '')] ?? 'declined',
      last4: input.card.slice(-4),
      idempotencyKey: input.idempotencyKey,
      refunded: 0,
    };
    this.list.push(charge);
    return charge;
  }
}
