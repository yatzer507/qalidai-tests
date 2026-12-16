/**
 * Pre-clasificación determinista de fallos para el agente agt-dgn-failure-triage y para jira:sync.
 * El agente la confirma o corrige mirando trace, consola y red; las reglas solo dan un punto de partida reproducible.
 */
export type TriageCategory = 'producto' | 'prueba' | 'ambiente' | 'inestable' | 'desconocido';

export interface TriageRun {
  project: string;
  status: string;
  error?: string;
}

export interface TriageResult {
  category: TriageCategory;
  reason: string;
  signature: string;
}

type Rule = [RegExp, string];

/** El ambiente no respondió: red, DNS, 5xx de infraestructura o servicio caído. */
const ENVIRONMENT: Rule[] = [
  [/ECONNREFUSED|ECONNRESET|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|socket hang up/i, 'sin conexión con el ambiente'],
  [/net::ERR_[A-Z_]+/, 'el navegador no pudo cargar la página'],
  [
    /\b(?:502|503|504)\b|Bad Gateway|Service Unavailable|Gateway Timeout/i,
    'el servidor devolvió un error de infraestructura',
  ],
  [/page\.goto: Timeout/i, 'la página no cargó a tiempo'],
];

/** La prueba está rota: selector, paso faltante o error de código de la prueba. */
const TEST: Rule[] = [
  [/strict mode violation/i, 'el selector encuentra varios elementos'],
  [/resolved to \d+ elements/i, 'el selector encuentra varios elementos'],
  [/waiting for (?:locator|getBy\w+)/i, 'el selector no encuentra el elemento (¿cambió la página?)'],
  [/Missing step|Undefined step|step definition/i, 'falta implementar un paso'],
  [/TypeError|ReferenceError|SyntaxError|Cannot find module/, 'error de código en la prueba'],
  [/Alias "[^"]+" no existe|no existe en data\//i, 'falta un dato de prueba'],
];

/** La aplicación no cumple lo esperado: aserción con valor distinto, contrato roto o cálculo erróneo. */
const PRODUCT: Rule[] = [
  [/ZodError|invalid_type|"code":\s*"invalid/i, 'la respuesta no cumple el contrato'],
  [/Expected(?: value)?:[\s\S]{0,400}Received/i, 'la aplicación devolvió un valor distinto al esperado'],
  [
    /toHave(?:Text|Count|URL|Value|Length)|toBe(?:Visible|Enabled)|toEqual|toContain/,
    'una aserción del criterio falló',
  ],
  [/threshold|p\(95\)/i, 'no cumple el umbral de rendimiento'],
];

const ANSI = new RegExp(String.raw`\u001b\[[0-9;]*m`, 'g');

/** Firma estable de un error para agrupar fallos con la misma causa (sin números, rutas ni espacios repetidos). */
export function errorSignature(error: string | undefined): string {
  const first =
    (error ?? '')
      .replace(ANSI, '')
      .split('\n')
      .find((l) => l.trim()) ?? '';
  return first.replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().slice(0, 120);
}

function match(rules: Rule[], text: string): string | undefined {
  return rules.find(([re]) => re.test(text))?.[1];
}

export function classify(status: string, runs: TriageRun[]): TriageResult {
  const failed = runs.filter((r) => r.status === 'failed');
  const errors = failed.map((r) => (r.error ?? '').replace(ANSI, '')).join('\n');
  const signature = errorSignature(failed.find((r) => r.error)?.error);
  if (status === 'flaky') return { category: 'inestable', reason: 'pasó al reintentar', signature };
  const env = match(ENVIRONMENT, errors);
  if (env) return { category: 'ambiente', reason: env, signature };
  const test = match(TEST, errors);
  if (test) return { category: 'prueba', reason: test, signature };
  const product = match(PRODUCT, errors);
  if (product) {
    const passedElsewhere = runs.some((r) => r.status === 'passed');
    const where = passedElsewhere ? ` (solo en ${failed.map((r) => r.project).join(', ')})` : '';
    return { category: 'producto', reason: `${product}${where}`, signature };
  }
  return { category: 'desconocido', reason: 'sin patrón conocido: revisar el trace', signature };
}
