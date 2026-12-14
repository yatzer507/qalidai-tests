/**
 * Mutación de sistema: se apaga a propósito un control del sistema bajo prueba (un "mutante") y se corre la suite.
 * Si alguna prueba falla, el mutante muere (la suite lo detecta); si todo pasa, sobrevive y hay un hueco de pruebas.
 * Complementa a Stryker, que muta el código de las pruebas y helpers; esto mide la suite contra el producto.
 */
export interface MutantRun {
  mutant: string;
  /** Proyecto de Playwright donde se midió (integracion, ui-chromium...). */
  project: string;
  total: number;
  failed: number;
  /** Títulos de las pruebas que fallaron (las que detectaron el mutante). */
  detectedBy: string[];
}

export interface MutantResult extends MutantRun {
  status: 'muerto' | 'sobrevive' | 'sin-pruebas';
}

interface JsonSpec {
  title: string;
  tests: { results: { status: string }[] }[];
}
interface JsonSuite {
  title?: string;
  specs?: JsonSpec[];
  suites?: JsonSuite[];
}

/** Recorre el JSON del reporter de Playwright y cuenta pruebas y fallos (el último intento manda). */
export function countResults(report: { suites?: JsonSuite[] }): { total: number; failed: string[] } {
  let total = 0;
  const failed: string[] = [];
  const walk = (suite: JsonSuite) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests) {
        total++;
        const last = test.results.at(-1)?.status;
        if (last && last !== 'passed' && last !== 'skipped') failed.push(spec.title);
      }
    }
    for (const child of suite.suites ?? []) walk(child);
  };
  for (const suite of report.suites ?? []) walk(suite);
  return { total, failed };
}

export function classify(run: MutantRun): MutantResult {
  if (run.total === 0) return { ...run, status: 'sin-pruebas' };
  return { ...run, status: run.failed > 0 ? 'muerto' : 'sobrevive' };
}

/** Suma dos corridas del mismo mutante en proyectos distintos (p. ej. integracion y security). */
export function mergeRuns(a: MutantRun, b: MutantRun): MutantResult {
  return classify({
    mutant: a.mutant,
    project: `${a.project}+${b.project}`,
    total: a.total + b.total,
    failed: a.failed + b.failed,
    detectedBy: [...a.detectedBy, ...b.detectedBy],
  });
}

/** Porcentaje de mutantes muertos sobre los que tenían pruebas (redondeado hacia abajo). */
export function detectionRate(results: MutantResult[]): number {
  const measured = results.filter((r) => r.status !== 'sin-pruebas');
  if (!measured.length) return 0;
  return Math.floor((measured.filter((r) => r.status === 'muerto').length * 100) / measured.length);
}

export function mutationReport(results: MutantResult[], threshold: number): string {
  const rate = detectionRate(results);
  const rows = results.map(
    (r) =>
      `| ${r.mutant} | ${r.project} | ${r.status} | ${String(r.failed)}/${String(r.total)} | ${r.detectedBy.slice(0, 2).join('; ')} |`,
  );
  return [
    '## Mutación de sistema',
    '',
    `Detección: **${String(rate)} %** (mínimo ${String(threshold)} %).`,
    '',
    '| Mutante | Proyecto | Estado | Fallos | Detectado por |',
    '| --- | --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n');
}
