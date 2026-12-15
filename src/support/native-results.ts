/**
 * Convierte los escenarios @native que ejecuta WebdriverIO al mismo formato JSON que deja Playwright
 * (reports/json/<proyecto>/results.json). Así `npm run results`, `jira:sync`, el triage y el dashboard tratan
 * igual un escenario web y uno nativo, sin otra lógica.
 */
export interface NativeScenarioRun {
  /** Nombre del escenario (pickle.name). */
  name: string;
  /** Ruta del .feature relativa a la raíz, p. ej. features/SCRUM-145-app-nativa.feature. */
  featureFile: string;
  /** Nombre de la Característica. */
  feature: string;
  tags: string[];
  passed: boolean;
  skipped?: boolean;
  durationMs: number;
  error?: string;
  /** Archivos de evidencia (captura, árbol de la pantalla) ya guardados en disco. */
  attachments: { name: string; contentType: string; path: string }[];
}

interface PwLikeSpec {
  title: string;
  file: string;
  tags: string[];
  tests: {
    projectName: string;
    status: 'expected' | 'unexpected' | 'skipped';
    results: {
      duration: number;
      error?: { message: string };
      attachments: { name: string; contentType: string; path: string }[];
    }[];
  }[];
}

export interface PwLikeReport {
  suites: { title: string; file: string; specs: PwLikeSpec[] }[];
}

/** Proyecto con el que aparece la ejecución en Jira y el dashboard: native-android, native-ios, native-browserstack-ios… */
export function nativeProject(platform: string, cloud: boolean): string {
  return `native-${cloud ? 'browserstack-' : ''}${platform.toLowerCase()}`;
}

export function toPlaywrightJson(runs: NativeScenarioRun[], project: string): PwLikeReport {
  const byFeature = new Map<string, NativeScenarioRun[]>();
  for (const run of runs) byFeature.set(run.featureFile, [...(byFeature.get(run.featureFile) ?? []), run]);
  return {
    suites: [...byFeature.entries()].map(([file, list]) => ({
      title: list[0]?.feature ?? file,
      // results.ts reconoce el escenario por "<feature>.spec.js", como en los archivos que genera bddgen.
      file: `${file}.spec.js`,
      specs: list.map((run) => ({
        title: run.name,
        file: `${file}.spec.js`,
        tags: run.tags,
        tests: [
          {
            projectName: project,
            status: run.skipped ? 'skipped' : run.passed ? 'expected' : 'unexpected',
            results: [
              {
                duration: Math.round(run.durationMs),
                ...(run.passed || run.skipped
                  ? {}
                  : { error: { message: run.error ?? 'Falló sin mensaje' } }),
                attachments: run.attachments,
              },
            ],
          },
        ],
      })),
    })),
  };
}

/** Une varios reportes parciales (uno por worker o dispositivo) en uno. */
export function mergeReports(reports: PwLikeReport[]): PwLikeReport {
  return { suites: reports.flatMap((r) => r.suites) };
}
