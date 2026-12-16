/**
 * Compara el resumen de una corrida de k6 (reports/k6/<HISTORIA>.json, lo escribe handleSummary) con su línea base
 * versionada (perf/baselines/<HISTORIA>.json). Lo usan `npm run perf:compare` y el agente agt-exe-svc-performance.
 */
export interface PerfSummary {
  story: string;
  environment?: string;
  profile?: string;
  p95Ms?: number;
  errorRate?: number;
  rps?: number;
}

export interface MetricDelta {
  metric: 'p95Ms' | 'errorRate' | 'rps';
  baseline: number;
  current: number;
  deltaPct: number;
  regression: boolean;
}

/** p95 y tasa de error empeoran al subir; el throughput (rps) empeora al bajar. */
const WORSE_WHEN_HIGHER: Record<MetricDelta['metric'], boolean> = {
  p95Ms: true,
  errorRate: true,
  rps: false,
};

export function comparePerf(
  current: PerfSummary,
  baseline: PerfSummary,
  tolerancePct: number,
): MetricDelta[] {
  const metrics: MetricDelta['metric'][] = ['p95Ms', 'errorRate', 'rps'];
  return metrics.flatMap((metric) => {
    const b = baseline[metric];
    const c = current[metric];
    if (b === undefined || c === undefined) return [];
    const deltaPct = b === 0 ? (c === 0 ? 0 : 100) : ((c - b) / b) * 100;
    const worse = WORSE_WHEN_HIGHER[metric] ? deltaPct : -deltaPct;
    // Una tasa de error que pasa de 0 a un valor ínfimo no es regresión: se exige además una diferencia absoluta.
    const meaningful = metric !== 'errorRate' || Math.abs(c - b) >= 0.001;
    return [
      {
        metric,
        baseline: b,
        current: c,
        deltaPct: Math.round(deltaPct * 10) / 10,
        regression: worse > tolerancePct && meaningful,
      },
    ];
  });
}

/** Solo se compara contra una línea base del mismo ambiente y perfil: otra carga no es comparable. */
export function comparable(current: PerfSummary, baseline: PerfSummary): boolean {
  return (
    (current.environment ?? 'qa') === (baseline.environment ?? 'qa') &&
    (current.profile ?? 'ci') === (baseline.profile ?? 'ci')
  );
}

export function deltaTable(story: string, deltas: MetricDelta[]): string {
  const rows = deltas.map(
    (d) =>
      `| ${d.metric} | ${String(d.baseline)} | ${String(d.current)} | ${d.deltaPct > 0 ? '+' : ''}${String(d.deltaPct)} % | ${d.regression ? 'regresión' : 'ok'} |`,
  );
  return [
    `### ${story}`,
    '',
    '| Métrica | Línea base | Actual | Cambio | Estado |',
    '| --- | --- | --- | --- | --- |',
    ...rows,
  ].join('\n');
}
