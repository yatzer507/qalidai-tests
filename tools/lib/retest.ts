/**
 * Retest de bugs corregidos (skl-gov-tracker-sync): el desarrollo deja el bug en rules.bugs.retestStatus y QA vuelve a correr
 * los escenarios que lo abrieron. El bug se reconoce por su etiqueta <label>-<hash(historia|escenario)>.
 */
export interface RetestScenario {
  story: string;
  name: string;
}
export interface RetestBug {
  key: string;
  labels: string[];
}
export interface RetestTarget {
  bug: string;
  scenarios: RetestScenario[];
}

export function retestTargets(
  bugs: RetestBug[],
  scenarios: RetestScenario[],
  labelOf: (s: RetestScenario) => string,
): { targets: RetestTarget[]; orphans: string[] } {
  const byLabel = new Map<string, RetestScenario[]>();
  for (const s of scenarios) byLabel.set(labelOf(s), [...(byLabel.get(labelOf(s)) ?? []), s]);
  const targets: RetestTarget[] = [];
  const orphans: string[] = [];
  for (const bug of bugs) {
    const found = bug.labels.flatMap((l) => byLabel.get(l) ?? []);
    if (found.length) targets.push({ bug: bug.key, scenarios: found });
    else orphans.push(bug.key);
  }
  return { targets, orphans };
}

/** Patrón --grep de Playwright que selecciona exactamente esos escenarios (nombres escapados). */
export function grepFor(scenarios: RetestScenario[]): string {
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return [...new Set(scenarios.map((s) => esc(s.name)))].join('|');
}
