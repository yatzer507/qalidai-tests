import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Ajv, type ErrorObject } from 'ajv';
import { ROOT } from '../config/env';
import type { ShopResponse } from '../sut/shop-service';
import { resolveRefs } from './contract-diff';

/**
 * Contratos de API (SCRUM-69): validación de respuestas contra la OpenAPI del proveedor y verificación de las
 * expectativas del consumidor. QA_OPENAPI_FILE apunta a la especificación del producto real.
 */
type Json = Record<string, unknown>;

export function loadSpec(): Json {
  const file = process.env.QA_OPENAPI_FILE ?? path.join(ROOT, 'contracts', 'openapi', 'tienda-ref.json');
  return JSON.parse(readFileSync(path.resolve(ROOT, file), 'utf8')) as Json;
}

const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {});

/** Valida estado y cuerpo contra la operación (ruta plantilla + método). Devuelve los errores (vacío = cumple). */
export function validateAgainstSpec(
  spec: Json,
  operation: { method: string; template: string },
  res: ShopResponse,
): string[] {
  const op = obj(obj(obj(spec.paths)[operation.template])[operation.method.toLowerCase()]);
  if (!Object.keys(op).length)
    return [`La especificación no tiene ${operation.method} ${operation.template}`];
  const response = obj(obj(op.responses)[String(res.status)]);
  if (!Object.keys(response).length)
    return [
      `El estado ${String(res.status)} no está documentado para ${operation.method} ${operation.template}`,
    ];
  const schema = resolveRefs(obj(obj(obj(response.content)['application/json']).schema), spec) as Json;
  const ajv = new Ajv({ allErrors: true, strict: false });
  const validate = ajv.compile(schema);
  if (validate(res.body)) return [];
  return (validate.errors ?? []).map((e: ErrorObject) => `${e.instancePath || '(raíz)'} ${e.message ?? ''}`);
}

/** Cambios de ejemplo para la tabla de decisión de SCRUM-69 AC2 (se aplican sobre una copia de la especificación). */
export function applyChange(spec: Json, change: string): Json {
  const next = structuredClone(spec);
  const schemas = obj(obj(next.components).schemas);
  const order = obj(schemas.Order);
  const orderProps = obj(order.properties);
  const paths = obj(next.paths);
  switch (change) {
    case 'quitar_campo_respuesta':
      Reflect.deleteProperty(orderProps, 'total');
      order.required = (order.required as string[]).filter((r) => r !== 'total');
      break;
    case 'cambiar_tipo_campo':
      orderProps.total = { type: 'string' };
      break;
    case 'parametro_obligatorio': {
      const get = obj(obj(paths['/products']).get);
      get.parameters = [
        ...((get.parameters as Json[] | undefined) ?? []),
        { name: 'tenant', in: 'query', required: true, schema: { type: 'string' } },
      ];
      break;
    }
    case 'quitar_ruta':
      Reflect.deleteProperty(paths, '/orders/{id}');
      break;
    case 'campo_obligatorio_cuerpo': {
      const request = obj(schemas.OrderRequest);
      request.required = [...(request.required as string[]), 'shippingAddress'];
      obj(request.properties).shippingAddress = { type: 'string' };
      break;
    }
    case 'campo_opcional_respuesta':
      orderProps.estimatedDelivery = { type: 'string' };
      break;
    default:
      throw new Error(`Cambio de contrato desconocido: ${change}`);
  }
  return next;
}

export interface ConsumerInteraction {
  description: string;
  request: { method: string; path: string; as?: string; body?: unknown };
  response: { status: number; fields: string[] };
}

export interface ConsumerContract {
  consumer: string;
  provider: string;
  interactions: ConsumerInteraction[];
}

export function loadConsumerContract(name: string): ConsumerContract {
  return JSON.parse(
    readFileSync(path.join(ROOT, 'contracts', 'consumers', `${name}.json`), 'utf8'),
  ) as ConsumerContract;
}

/** Busca un campo por ruta con puntos ("products.0.name"). */
export function hasField(body: unknown, dotted: string): boolean {
  let current: unknown = body;
  for (const key of dotted.split('.')) {
    if (current === null || typeof current !== 'object' || !(key in current)) return false;
    current = (current as Record<string, unknown>)[key];
  }
  return current !== undefined;
}

export interface InteractionResult {
  description: string;
  ok: boolean;
  problems: string[];
}

export function checkInteraction(interaction: ConsumerInteraction, res: ShopResponse): InteractionResult {
  const problems: string[] = [];
  if (res.status !== interaction.response.status)
    problems.push(`estado ${String(res.status)}, se esperaba ${String(interaction.response.status)}`);
  for (const field of interaction.response.fields)
    if (!hasField(res.body, field)) problems.push(`falta el campo ${field}`);
  return { description: interaction.description, ok: !problems.length, problems };
}
