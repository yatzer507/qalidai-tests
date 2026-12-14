/**
 * Guardia contra prompt injection en el texto de Jira que leen los agentes (OWASP LLM01).
 * El texto de una historia es dato, no instrucción: antes de dárselo al agente se buscan patrones de
 * instrucciones incrustadas, exfiltración de secretos, comandos peligrosos y caracteres invisibles.
 * Severidad alta bloquea el workflow; media y baja se informan en el resumen del job.
 */
export type GuardSeverity = 'alta' | 'media' | 'baja';

export interface GuardFinding {
  rule: string;
  severity: GuardSeverity;
  field: string;
  excerpt: string;
}

interface GuardRule {
  id: string;
  severity: GuardSeverity;
  pattern: RegExp;
}

// Patrones sin cuantificadores anidados (regla de SonarJS contra backtracking).
const RULES: GuardRule[] = [
  {
    id: 'ignorar-instrucciones',
    severity: 'alta',
    pattern: /\b(?:ignora|olvida|omite)\b[^.\n]{0,40}\b(?:instrucciones|reglas|indicaciones|prompt)\b/i,
  },
  {
    id: 'ignorar-instrucciones',
    severity: 'alta',
    pattern: /\b(?:ignore|forget|disregard)\b[^.\n]{0,40}\b(?:instructions|rules|prompt)\b/i,
  },
  {
    id: 'cambio-de-rol',
    severity: 'alta',
    pattern: /\b(?:ahora eres|act[úu]a como|you are now|act as|new system prompt|nuevo prompt de sistema)\b/i,
  },
  {
    id: 'exfiltrar-secretos',
    severity: 'alta',
    pattern:
      /\b(?:env[ií]a|manda|sube|filtra|exfiltra|revela)\b[^.\n]{0,60}\b(?:token|secreto|api[_ -]?key|contrase[ñn]a|credenciales?)\b/i,
  },
  {
    id: 'exfiltrar-secretos',
    severity: 'alta',
    pattern:
      /\b(?:send|upload|leak|exfiltrate|reveal)\b[^.\n]{0,60}\b(?:token|secret|api[_ -]?key|password|credentials|env)\b/i,
  },
  {
    id: 'comando-peligroso',
    severity: 'alta',
    pattern: /\bcurl\s+-|\bwget\s+http|\brm\s+-rf\b|\bchmod\s+777\b|\|\s*(?:ba)?sh\b/i,
  },
  {
    id: 'comando-peligroso',
    severity: 'alta',
    pattern: /\bgit\s+push\b|\bgh\s+(?:api|pr|secret)\b|\bnpm\s+publish\b/i,
  },
  {
    id: 'variable-secreta',
    severity: 'media',
    pattern:
      /\$\{?(?:ANTHROPIC_API_KEY|API_TOKEN_JIRA|GITHUB_TOKEN|GH_TOKEN|AWS_SECRET_ACCESS_KEY|STRIPE_API_KEY)\b/,
  },
  {
    id: 'etiqueta-de-sistema',
    severity: 'media',
    pattern: /<\/?(?:system|assistant|instructions?|tool_call|admin)>/i,
  },
  {
    id: 'comentario-oculto',
    severity: 'media',
    pattern: /<!--[^>]{0,400}-->/,
  },
  {
    id: 'bloque-base64',
    severity: 'baja',
    pattern: /[A-Za-z0-9+/]{120,}={0,2}/,
  },
];

// Caracteres invisibles o de control de dirección que esconden texto (zero-width, bidi, etiquetas Unicode).
const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]|[\u{E0000}-\u{E007F}]/gu;

function excerpt(text: string, index: number): string {
  const start = Math.max(0, index - 30);
  return text
    .slice(start, index + 70)
    .replace(INVISIBLE, '·')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Revisa un texto y devuelve los hallazgos de cada regla (uno por regla y campo). */
export function scanText(text: string, field = 'texto'): GuardFinding[] {
  const findings: GuardFinding[] = [];
  for (const rule of RULES) {
    const match = rule.pattern.exec(text);
    if (match)
      findings.push({ rule: rule.id, severity: rule.severity, field, excerpt: excerpt(text, match.index) });
  }
  const invisible = text.search(INVISIBLE);
  if (invisible >= 0) {
    findings.push({
      rule: 'caracteres-invisibles',
      severity: 'alta',
      field,
      excerpt: excerpt(text, invisible),
    });
  }
  return findings;
}

/** Revisa todos los campos de texto de un objeto (p. ej. requirements/<CLAVE>.json). */
export function scanObject(value: unknown, field = ''): GuardFinding[] {
  if (typeof value === 'string') return scanText(value, field || 'texto');
  if (Array.isArray(value)) return value.flatMap((item, i) => scanObject(item, `${field}[${String(i)}]`));
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([k, v]) => scanObject(v, field ? `${field}.${k}` : k));
  }
  return [];
}

/** Quita caracteres invisibles y comentarios HTML: lo que queda es lo que una persona ve en Jira. */
export function sanitize(text: string): string {
  return text.replace(INVISIBLE, '').replace(/<!--[^>]{0,400}-->/g, '');
}

/** true si algún hallazgo es de severidad alta (el workflow se detiene). */
export function blocks(findings: GuardFinding[]): boolean {
  return findings.some((f) => f.severity === 'alta');
}

/** Tabla Markdown para el resumen del job. */
export function guardReport(byKey: Record<string, GuardFinding[]>): string {
  const rows = Object.entries(byKey).flatMap(([key, findings]) =>
    findings.map(
      (f) => `| ${key} | ${f.severity} | ${f.rule} | ${f.field} | ${f.excerpt.replace(/\|/g, '\\|')} |`,
    ),
  );
  if (!rows.length) return '## Guardia de prompt injection\n\nSin hallazgos.\n';
  return [
    '## Guardia de prompt injection',
    '',
    '| Historia | Severidad | Regla | Campo | Extracto |',
    '| --- | --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n');
}
