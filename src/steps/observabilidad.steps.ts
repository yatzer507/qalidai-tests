import { expect } from '@playwright/test';
import { data } from '../data';
import { alertFires } from '../sut/alerts';
import { Given, Then, When } from './fixtures';

/** Pasos de observabilidad (SCRUM-74): trazas W3C, logs JSON sin datos personales y regla de alerta. */
const traceIdOf = (values: Record<string, unknown>) => (values.purchase as { traceId: string }).traceId;

Then(
  'la traza de la orden tiene pasos de {string} con el trace id enviado',
  async ({ connectors, integ }, list: string) => {
    const spans = await connectors.telemetry.spans(traceIdOf(integ.values));
    const services = new Set(spans.map((s) => s.service));
    for (const service of list.split(',').map((s) => s.trim()))
      expect(services, `Falta el paso del servicio ${service} en la traza`).toContain(service);
  },
);

When(
  'consulto la lista de productos de la tienda con el traceparent {string}',
  async ({ shop, integ }, value: string) => {
    integ.last = await shop.request('GET', '/products', { headers: { traceparent: value } });
  },
);

Then('la respuesta trae un traceparent válido con un trace id nuevo', ({ integ }) => {
  const header = integ.last?.headers.traceparent ?? '';
  expect(header).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-0[01]$/);
  expect(header.split('-')[1]).not.toMatch(/^0+$/);
});

Then('cada línea de log es JSON con nivel, evento y trace id', async ({ connectors }) => {
  const lines = await connectors.telemetry.rawLogs();
  expect(lines.length).toBeGreaterThan(0);
  for (const line of lines) {
    const entry = JSON.parse(line) as Record<string, unknown>;
    expect(entry, line).toHaveProperty('level');
    expect(entry, line).toHaveProperty('event');
    expect(entry, line).toHaveProperty('traceId');
  }
});

Then(
  'los logs no contienen el correo, la contraseña ni el número de tarjeta del cliente',
  async ({ connectors, integ }) => {
    const raw = (await connectors.telemetry.rawLogs()).join('\n');
    const client = data.cliente(integ.client ?? 'ana');
    expect(raw).not.toContain(client.email);
    expect(raw).not.toContain(client.password);
    for (const card of Object.values(data.integracion().tarjetas)) expect(raw).not.toContain(card);
  },
);

Then(
  'hay un log de nivel error {string} con el trace id enviado',
  async ({ connectors, integ }, event: string) => {
    const errors = await connectors.telemetry.logs({ level: 'error', traceId: traceIdOf(integ.values) });
    expect(errors.map((e) => e.event)).toContain(event);
  },
);

Given(
  'que en la ventana hubo {int} peticiones con {int} errores del servidor',
  async ({ shop, connectors, integ }, total: number, errors: number) => {
    integ.values.windowStart = (await connectors.telemetry.rawLogs()).length;
    for (let i = 0; i < total; i++) {
      if (i < errors) await connectors.faults.inject('db', 'error', 1);
      const res = await shop.request('GET', '/products');
      expect(res.status).toBe(i < errors ? 503 : 200);
    }
  },
);

When('evalúo la regla de alerta de tasa de errores', async ({ connectors, integ }) => {
  const window = (await connectors.telemetry.logs()).slice(Number(integ.values.windowStart));
  integ.values.alert = alertFires(window, data.integracion().reglas.umbralAlertaErrores);
});

Then('la alerta se dispara', ({ integ }) => {
  expect(integ.values.alert).toBe(true);
});

Then('la alerta no se dispara', ({ integ }) => {
  expect(integ.values.alert).toBe(false);
});
