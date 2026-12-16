import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/rules';
import { bugLayer, type BugLayer } from '../lib/bug-draft';
import { classify, type TriageCategory, type TriageRun } from '../lib/triage';
import { buildModel } from './model';

/**
 * Clasifica cada escenario que falló en la última ejecución (reports/coverage/results.json, de `npm run results`):
 * producto, prueba, ambiente, inestable o desconocido. Escribe reports/triage/triage.json y triage.md.
 *
 *   npm run triage
 *
 * jira:sync lo lee para abrir bugs solo de lo que es del producto (o desconocido), y el agente agt-dgn-failure-triage lo
 * confirma o corrige (puede editar `category` y `reason` y marcar `confirmed: true`) antes de llamar al healer.
 */
interface Scenario {
  id: string;
  name: string;
  status: string;
  runs: TriageRun[];
}
interface Results {
  environment?: string;
  stories: { key: string; scenarios: Scenario[] }[];
}

export interface TriageItem {
  story: string;
  scenarioId: string;
  name: string;
  category: TriageCategory;
  reason: string;
  signature: string;
  projects: string[];
  error?: string;
  /** Capa que falla (app, web, backend, datos, diseño, rendimiento): el bug va a esa capa. */
  layer?: BugLayer;
  layerReason?: string;
  confirmed?: boolean;
}

const resultsFile = path.join(ROOT, 'reports', 'coverage', 'results.json');
if (!existsSync(resultsFile)) {
  console.log('Sin reports/coverage/results.json: ejecuta las pruebas y npm run results antes.');
  process.exit(0);
}
const results = JSON.parse(readFileSync(resultsFile, 'utf8')) as Results;
const tagsOf = new Map(
  buildModel().stories.flatMap((st) => st.scenarios.map((sc) => [`${st.key}|${sc.id}`, sc.tags] as const)),
);

const items: TriageItem[] = results.stories.flatMap((story) =>
  story.scenarios
    .filter((sc) => sc.status === 'failed' || sc.status === 'flaky')
    .map((sc) => {
      const { category, reason, signature } = classify(sc.status, sc.runs);
      const failed = sc.runs.filter((r) => r.status === 'failed' || sc.status === 'flaky');
      const error = failed.find((r) => r.error)?.error;
      const projects = failed.map((r) => r.project);
      const capa = bugLayer({ tags: tagsOf.get(`${story.key}|${sc.id}`) ?? [], projects, error });
      return {
        story: story.key,
        scenarioId: sc.id,
        name: sc.name,
        category,
        reason,
        signature,
        projects,
        error: error?.slice(0, 1500),
        layer: capa.layer,
        layerReason: capa.reason,
      };
    }),
);

const counts = items.reduce<Partial<Record<TriageCategory, number>>>((acc, i) => {
  acc[i.category] = (acc[i.category] ?? 0) + 1;
  return acc;
}, {});
const outDir = path.join(ROOT, 'reports', 'triage');
mkdirSync(outDir, { recursive: true });
writeFileSync(
  path.join(outDir, 'triage.json'),
  `${JSON.stringify({ generatedAt: new Date().toISOString(), environment: results.environment, counts, items }, null, 2)}\n`,
);

const next: Record<TriageCategory, string> = {
  producto: 'borrador de bug (aprueba QA)',
  desconocido: 'borrador de bug (revisar)',
  prueba: 'healer abre un PR',
  ambiente: 'reintentar; sin bug',
  inestable: 'vigilar; sin bug',
};
const md = [
  `## Triage de fallos (${String(items.length)})`,
  '',
  items.length
    ? '| Historia | Escenario | Clase | Capa | Motivo | Proyectos | Qué sigue |\n| --- | --- | --- | --- | --- | --- | --- |'
    : 'Sin fallos que clasificar.',
  ...items.map(
    (i) =>
      `| ${i.story} | ${i.name.replace(/\|/g, '/')} | ${i.category} | ${i.layer ?? '-'} | ${i.reason} | ${i.projects.join(', ')} | ${next[i.category]} |`,
  ),
  '',
].join('\n');
writeFileSync(path.join(outDir, 'triage.md'), md);
console.log(md);
