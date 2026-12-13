/**
 * Estabilidad de cada escenario a lo largo del historial de ejecuciones (qa/history.json del dashboard).
 * Un escenario es inestable cuando pasa y falla sin cambios en el código: cuenta los "flaky" (pasó al
 * reintentar) y los cambios de estado entre ejecuciones seguidas. Lo usa `npm run estabilidad`.
 */
export type RunStatus = 'passed' | 'failed' | 'flaky' | 'skipped' | 'not-run' | 'manual';

export interface HistoryRun {
  id: string;
  date: string;
  /** Estado por escenario: clave "<HISTORIA>::<nombre del escenario>". */
  scenarios?: Record<string, RunStatus>;
}

export interface StabilityRules {
  /** Ejecuciones recientes que se miran. */
  window: number;
  /** Cambios pasa/falla entre ejecuciones seguidas a partir de los cuales es inestable. */
  minFlips: number;
  /** Veces "flaky" a partir de las cuales es inestable. */
  minFlaky: number;
}

export interface StabilityItem {
  id: string;
  story: string;
  name: string;
  executed: number;
  passed: number;
  failed: number;
  flaky: number;
  flips: number;
  /** % de ejecuciones con un resultado distinto de "pasó a la primera". */
  instabilityPct: number;
  unstable: boolean;
  last: RunStatus;
}

const EXECUTED: ReadonlySet<RunStatus> = new Set(['passed', 'failed', 'flaky']);

export function scenarioKey(story: string, name: string): string {
  return `${story}::${name}`;
}

/** Cuenta los cambios entre "pasa" y "falla" en ejecuciones seguidas (flaky cuenta como falla). */
export function countFlips(statuses: RunStatus[]): number {
  const outcomes = statuses.filter((s) => EXECUTED.has(s)).map((s) => s === 'passed');
  let flips = 0;
  for (let i = 1; i < outcomes.length; i++) if (outcomes.at(i) !== outcomes.at(i - 1)) flips++;
  return flips;
}

/** Historial de la más nueva a la más vieja (como qa/history.json). */
export function analyzeStability(history: HistoryRun[], rules: StabilityRules): StabilityItem[] {
  const recent = history.slice(0, rules.window).reverse();
  const keys = new Set(recent.flatMap((r) => Object.keys(r.scenarios ?? {})));
  const items: StabilityItem[] = [];
  for (const id of keys) {
    const statuses = recent.map((r) => r.scenarios?.[id]).filter((s): s is RunStatus => Boolean(s));
    const executed = statuses.filter((s) => EXECUTED.has(s));
    if (!executed.length) continue;
    const count = (st: RunStatus) => executed.filter((s) => s === st).length;
    const [story = '', name = id] = id.split('::');
    const flaky = count('flaky');
    const flips = countFlips(statuses);
    items.push({
      id,
      story,
      name,
      executed: executed.length,
      passed: count('passed'),
      failed: count('failed'),
      flaky,
      flips,
      instabilityPct: Math.round(((executed.length - count('passed')) / executed.length) * 1000) / 10,
      unstable: flaky >= rules.minFlaky || flips >= rules.minFlips,
      last: statuses.at(-1) ?? 'not-run',
    });
  }
  return items.sort(
    (a, b) => Number(b.unstable) - Number(a.unstable) || b.flips + b.flaky - (a.flips + a.flaky),
  );
}
