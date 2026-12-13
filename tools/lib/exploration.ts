/** Nota de una sesión exploratoria (reports/exploratorio/<CLAVE>-sesion-<n>.md) reducida a lo que va a Jira. */
export type FindingKind = 'bug' | 'pregunta' | 'idea';

export interface Finding {
  kind: FindingKind;
  text: string;
}

export interface SessionSummary {
  charter: string;
  duration: string;
  findings: Finding[];
}

const KINDS: Record<string, FindingKind> = { bug: 'bug', pregunta: 'pregunta', idea: 'idea' };

function field(lines: string[], name: string): string {
  const prefix = `${name.toLowerCase()}:`;
  for (const raw of lines) {
    const line = raw
      .replace(/^[-*]\s*/, '')
      .replaceAll('*', '')
      .trim();
    if (line.toLowerCase().startsWith(prefix)) return line.slice(prefix.length).trim();
  }
  return '';
}

function bullet(line: string): Finding | undefined {
  if (!line.startsWith('- ') && !line.startsWith('* ')) return undefined;
  const body = line.slice(2).replaceAll('*', '');
  const colon = body.indexOf(':');
  if (colon < 0) return undefined;
  const kind = KINDS[body.slice(0, colon).trim().toLowerCase()];
  const text = body.slice(colon + 1).trim();
  return kind && text ? { kind, text } : undefined;
}

/** Hallazgos: viñetas "- Bug: ...", "- Pregunta: ...", "- Idea: ..." dentro de la sección "## Hallazgos". */
function findings(lines: string[]): Finding[] {
  const start = lines.findIndex((l) => /^#{2,3}\s+hallazgos/i.test(l.trim()));
  if (start < 0) return [];
  const out: Finding[] = [];
  for (const raw of lines.slice(start + 1)) {
    const line = raw.trim();
    if (line.startsWith('#')) break;
    const finding = bullet(line);
    if (finding) out.push(finding);
  }
  return out;
}

export function parseSession(markdown: string): SessionSummary {
  const lines = markdown.split(/\r?\n/);
  return { charter: field(lines, 'Carta'), duration: field(lines, 'Duración'), findings: findings(lines) };
}

export function countByKind(list: Finding[]): Record<FindingKind, number> {
  const counts: Record<FindingKind, number> = { bug: 0, pregunta: 0, idea: 0 };
  for (const f of list) counts[f.kind] += 1;
  return counts;
}
