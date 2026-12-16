/**
 * Semáforo de salida por historia y por sprint ("¿podemos salir?"). Cruza la cobertura, los resultados de la
 * última ejecución y lo sincronizado con Jira. Lo usan `npm run release:gate`, el agente agt-gov-release-gate y el
 * dashboard (qa/release.json).
 *
 *   rojo      un criterio sin cubrir, un criterio de riesgo alto sin prueba automatizada que pase,
 *             una prueba que falla o un bug abierto en un caso de riesgo alto
 *   amarillo  pruebas sin ejecutar, omitidas, inestables o en cuarentena, casos manuales pendientes,
 *             bugs abiertos de riesgo medio o bajo, o riesgo mitigado por debajo del 100 %
 *   verde     todo lo demás
 */
export type Light = 'verde' | 'amarillo' | 'rojo';

export interface GateCriterion {
  id: string;
  risk: string;
  /** Estado del criterio en la cobertura: automatizado | solo-manual | sin-cobertura */
  coverage: string;
  /** Resultado del criterio en la última ejecución (results.json). */
  result?: string;
}

export interface GateCase {
  name: string;
  execution: string;
  status?: string;
  risk?: string;
  bug?: string;
  manualState?: string;
}

export interface GateStory {
  key: string;
  summary: string;
  riskMitigatedPct?: number;
  criteria: GateCriterion[];
  scenarioStatuses: string[];
  cases: GateCase[];
}

export interface GateVerdict {
  key: string;
  summary: string;
  light: Light;
  reasons: string[];
}

const RANK: Record<Light, number> = { verde: 0, amarillo: 1, rojo: 2 };
const DONE_MANUAL = new Set(['Finalizado', 'Done', 'Hecho']);

export function worst(lights: Light[]): Light {
  return lights.reduce<Light>((a, b) => (RANK[b] > RANK[a] ? b : a), 'verde');
}

function redReasons(s: GateStory): string[] {
  const out: string[] = [];
  const uncovered = s.criteria.filter((c) => c.coverage === 'sin-cobertura').map((c) => c.id);
  if (uncovered.length) out.push(`criterios sin cubrir: ${uncovered.join(', ')}`);
  const highNotPassed = s.criteria
    .filter((c) => c.risk === 'high' && c.coverage !== 'sin-cobertura' && c.result !== 'passed')
    .map((c) => c.id);
  if (highNotPassed.length) out.push(`riesgo alto sin prueba que pase: ${highNotPassed.join(', ')}`);
  const failed = s.scenarioStatuses.filter((st) => st === 'failed').length;
  if (failed) out.push(`${String(failed)} escenario(s) fallan`);
  const highBugs = s.cases.filter((c) => c.bug && c.risk === 'high').map((c) => c.bug);
  if (highBugs.length) out.push(`bugs abiertos de riesgo alto: ${[...new Set(highBugs)].join(', ')}`);
  return out;
}

function yellowReasons(s: GateStory): string[] {
  const out: string[] = [];
  const pending = s.scenarioStatuses.filter((st) => ['not-run', 'skipped', 'flaky'].includes(st)).length;
  if (pending) out.push(`${String(pending)} escenario(s) sin ejecutar, omitidos o inestables`);
  const manual = s.cases.filter(
    (c) => c.execution === 'manual' && !DONE_MANUAL.has(c.manualState ?? ''),
  ).length;
  if (manual) out.push(`${String(manual)} caso(s) manuales pendientes`);
  const bugs = s.cases.filter((c) => c.bug && c.risk !== 'high').map((c) => c.bug);
  if (bugs.length) out.push(`bugs abiertos: ${[...new Set(bugs)].join(', ')}`);
  if (s.riskMitigatedPct !== undefined && s.riskMitigatedPct < 100)
    out.push(`riesgo mitigado ${String(s.riskMitigatedPct)} %`);
  return out;
}

export function storyVerdict(s: GateStory): GateVerdict {
  const red = redReasons(s);
  if (red.length) return { key: s.key, summary: s.summary, light: 'rojo', reasons: red };
  const yellow = yellowReasons(s);
  return {
    key: s.key,
    summary: s.summary,
    light: yellow.length ? 'amarillo' : 'verde',
    reasons: yellow.length ? yellow : ['cubierta, automatizada y en verde'],
  };
}
