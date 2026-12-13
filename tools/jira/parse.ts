import { withRisk, type Requirement } from '../lib/requirements';
import { rules } from '../lib/rules';

/**
 * Convierte el markdown de una historia en un Requirement.
 * Convención esperada en la descripción (ver README):
 *   ## Historia / ## Criterios de aceptación (AC1: ..., AC2: ...) / ## Riesgo (Impacto: n, Probabilidad: n) / ## Notas
 * Si los criterios no están numerados, cada viñeta de la sección se numera en orden (AC1, AC2...).
 */
export interface IssueInput {
  key: string;
  summary: string;
  issueType: string;
  status: string;
  priority?: string;
  labels: string[];
  epic?: string;
  markdown: string;
}

function sections(markdown: string): Map<string, string[]> {
  const map = new Map<string, string[]>();
  let current = '';
  for (const line of markdown.split('\n')) {
    const heading = /^#{1,6}\s(.*)$/.exec(line.trim());
    if (heading?.[1]) {
      current = normalize(heading[1]);
      map.set(current, []);
    } else {
      const list = map.get(current) ?? [];
      list.push(line);
      map.set(current, list);
    }
  }
  return map;
}

const normalize = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

function findSection(map: Map<string, string[]>, ...names: string[]): string[] {
  for (const [title, lines] of map) if (names.some((n) => title.startsWith(n))) return lines;
  return [];
}

export function toRequirement(issue: IssueInput): Requirement {
  const map = sections(issue.markdown);
  const bullets = (lines: string[]) =>
    lines.map((l) => /^(?:[-*]|\d+\.)\s(.*)$/.exec(l.trim())?.[1]?.trim()).filter((l): l is string => !!l);

  // Criterios como lista (- AC1: ...) o como líneas sueltas que empiezan por AC1:, AC2:... (párrafos en Jira).
  const acSection = findSection(map, 'criterios de aceptacion', 'acceptance criteria');
  const listed = bullets(acSection);
  const acLines = listed.length
    ? listed
    : acSection.map((l) => l.trim()).filter((l) => /^AC\s*\d+\s*[:.)-]/i.test(l));
  const acceptanceCriteria = acLines.map((line, i) => {
    const numbered = /^(AC ?\d+) ?[:.)-](.*)$/i.exec(line.trim());
    return numbered?.[1] && numbered[2]
      ? { id: numbered[1].replace(/\s+/g, '').toUpperCase(), text: numbered[2].trim() }
      : { id: `AC${String(i + 1)}`, text: line };
  });

  const riskText = findSection(map, 'riesgo', 'risk').join('\n');
  const impact = Number(/impacto\s*[:=]\s*([1-5])/i.exec(riskText)?.[1] ?? NaN);
  const probability = Number(/probabilidad\s*[:=]\s*([1-5])/i.exec(riskText)?.[1] ?? NaN);
  const fallback = rules.risk.defaultFromPriority[issue.priority ?? 'Medium'] ?? {
    impact: 3,
    probability: 3,
  };
  const risk =
    Number.isFinite(impact) && Number.isFinite(probability)
      ? withRisk(impact, probability, 'historia')
      : withRisk(fallback.impact, fallback.probability, 'prioridad');

  const technical =
    issue.labels.includes(rules.jira.technicalLabel) || /^\s*\[(tecnica|técnica|tech)\]/i.test(issue.summary);
  const prefix = rules.jira.testTypeLabelPrefix;
  const fromLabels = issue.labels
    .filter((l) => l.startsWith(prefix) && l !== `${prefix}demo`)
    .map((l) => l.slice(prefix.length));

  return {
    key: issue.key,
    summary: issue.summary,
    issueType: issue.issueType,
    status: issue.status,
    priority: issue.priority ?? 'Medium',
    technical,
    ...(issue.epic ? { epic: issue.epic } : {}),
    labels: [...issue.labels].sort((a, b) => a.localeCompare(b)),
    testTypes: fromLabels.length
      ? [...new Set(fromLabels)].sort((a, b) => a.localeCompare(b))
      : [technical ? 'api' : 'ui'],
    narrative: findSection(map, 'historia', 'story').join(' ').replace(/\s+/g, ' ').trim(),
    acceptanceCriteria,
    risk,
    notes: findSection(map, 'notas', 'notes').join(' ').replace(/\s+/g, ' ').trim(),
    fetchedAt: new Date().toISOString(),
  };
}
