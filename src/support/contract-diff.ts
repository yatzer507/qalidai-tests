/**
 * Detección de cambios que rompen entre dos versiones de una especificación OpenAPI (como oasdiff, en
 * pequeño y sin binarios). Rompe para el consumidor: quitar una ruta u operación, quitar o cambiar el tipo de un
 * campo de respuesta, dejar de garantizar un campo obligatorio, o exigir un parámetro o campo nuevo en la petición.
 */
export interface ContractChange {
  breaking: boolean;
  where: string;
  message: string;
}

type Json = Record<string, unknown>;
const METHODS = ['get', 'post', 'put', 'patch', 'delete'];

const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {});
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);

/** Sustituye los $ref locales (#/components/...) por su contenido. */
export function resolveRefs(node: unknown, spec: Json, depth = 0): unknown {
  if (depth > 20) return node;
  if (Array.isArray(node)) return node.map((n) => resolveRefs(n, spec, depth + 1));
  if (!node || typeof node !== 'object') return node;
  const ref = (node as Json).$ref;
  if (typeof ref === 'string' && ref.startsWith('#/')) {
    const target = ref
      .slice(2)
      .split('/')
      .reduce<unknown>((acc, key) => obj(acc)[key], spec);
    return resolveRefs(target, spec, depth + 1);
  }
  return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, resolveRefs(v, spec, depth + 1)]));
}

const typeOf = (schema: Json) => JSON.stringify(schema.type ?? null);

function compareResponse(before: Json, after: Json, where: string, out: ContractChange[]): void {
  if (typeOf(before) !== typeOf(after)) {
    out.push({ breaking: true, where, message: `cambió el tipo de ${typeOf(before)} a ${typeOf(after)}` });
    return;
  }
  const oldProps = obj(before.properties);
  const newProps = obj(after.properties);
  for (const name of Object.keys(oldProps)) {
    if (!(name in newProps))
      out.push({ breaking: true, where: `${where}.${name}`, message: 'se quitó el campo' });
    else compareResponse(obj(oldProps[name]), obj(newProps[name]), `${where}.${name}`, out);
  }
  for (const name of Object.keys(newProps).filter((n) => !(n in oldProps)))
    out.push({ breaking: false, where: `${where}.${name}`, message: 'campo nuevo en la respuesta' });
  for (const name of list(before.required).filter((n) => !list(after.required).includes(n)))
    out.push({ breaking: true, where: `${where}.${name}`, message: 'el campo dejó de ser obligatorio' });
  if (before.items || after.items) compareResponse(obj(before.items), obj(after.items), `${where}[]`, out);
}

function compareRequest(before: Json, after: Json, where: string, out: ContractChange[]): void {
  for (const name of list(after.required).filter((n) => !list(before.required).includes(n)))
    out.push({ breaking: true, where: `${where}.${name}`, message: 'la petición exige un campo nuevo' });
  const oldProps = obj(before.properties);
  const newProps = obj(after.properties);
  for (const name of Object.keys(newProps).filter((n) => n in oldProps))
    compareRequest(obj(oldProps[name]), obj(newProps[name]), `${where}.${name}`, out);
}

const jsonSchema = (node: unknown) => obj(obj(obj(obj(node).content)['application/json']).schema);
const paramKey = (p: Json) => `${String(p.in)}:${String(p.name)}`;

function compareOperation(before: Json, after: Json, where: string, out: ContractChange[]): void {
  const oldParams = new Set((before.parameters as Json[] | undefined)?.map(paramKey) ?? []);
  for (const p of (after.parameters as Json[] | undefined) ?? []) {
    if (p.required === true && !oldParams.has(paramKey(p)))
      out.push({ breaking: true, where: `${where} ${paramKey(p)}`, message: 'parámetro obligatorio nuevo' });
  }
  compareRequest(jsonSchema(before.requestBody), jsonSchema(after.requestBody), `${where} body`, out);
  const oldResponses = obj(before.responses);
  const newResponses = obj(after.responses);
  for (const status of Object.keys(oldResponses)) {
    if (!(status in newResponses)) {
      out.push({ breaking: true, where: `${where} ${status}`, message: 'se quitó la respuesta' });
      continue;
    }
    compareResponse(
      jsonSchema(oldResponses[status]),
      jsonSchema(newResponses[status]),
      `${where} ${status}`,
      out,
    );
  }
}

export function diffSpecs(oldSpec: Json, newSpec: Json): ContractChange[] {
  const before = obj(resolveRefs(oldSpec, oldSpec));
  const after = obj(resolveRefs(newSpec, newSpec));
  const out: ContractChange[] = [];
  const oldPaths = obj(before.paths);
  const newPaths = obj(after.paths);
  for (const path of Object.keys(oldPaths)) {
    for (const method of METHODS.filter((m) => m in obj(oldPaths[path]))) {
      const where = `${method.toUpperCase()} ${path}`;
      const next = obj(newPaths[path])[method];
      if (!next) out.push({ breaking: true, where, message: 'se quitó la operación' });
      else compareOperation(obj(obj(oldPaths[path])[method]), obj(next), where, out);
    }
  }
  return out;
}

export const hasBreaking = (changes: ContractChange[]) => changes.some((c) => c.breaking);
