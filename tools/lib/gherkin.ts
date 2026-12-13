import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { AstBuilder, GherkinClassicTokenMatcher, Parser } from '@cucumber/gherkin';
import { IdGenerator, type Feature, type Scenario } from '@cucumber/messages';
import { ROOT } from './rules';

/** Un escenario ya "aplanado": tags heredados de Feature y Rule, y los de cada bloque de Ejemplos. */
export interface ScenarioInfo {
  file: string;
  line: number;
  feature: string;
  name: string;
  keyword: string;
  steps: string[];
  /** Texto de cada paso sin la palabra clave (para compararlo con las definiciones). */
  stepTexts: string[];
  /** Tags del escenario (incluye Feature/Rule). */
  tags: string[];
  /** Si es un Esquema: un grupo por bloque de Ejemplos, con sus tags efectivos y cuántas filas tiene. */
  examples: { name: string; tags: string[]; rows: number }[];
}

export const FEATURES_DIR = path.join(ROOT, 'features');

function listFeatures(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return listFeatures(full);
    return entry.name.endsWith('.feature') ? [full] : [];
  });
}

function parse(file: string): Feature | undefined {
  const parser = new Parser(new AstBuilder(IdGenerator.uuid()), new GherkinClassicTokenMatcher('es'));
  return parser.parse(readFileSync(file, 'utf8')).feature;
}

export function loadScenarios(dir = FEATURES_DIR): ScenarioInfo[] {
  const out: ScenarioInfo[] = [];
  for (const file of listFeatures(dir)) {
    const feature = parse(file);
    if (!feature) continue;
    const featureTags = feature.tags.map((t) => t.name);
    const rel = path.relative(ROOT, file).replaceAll('\\', '/');
    const visit = (scenario: Scenario, inherited: string[]) => {
      const tags = [...new Set([...inherited, ...scenario.tags.map((t) => t.name)])];
      out.push({
        file: rel,
        line: scenario.location.line,
        feature: feature.name,
        name: scenario.name,
        keyword: scenario.keyword,
        steps: scenario.steps.map((s) => `${s.keyword.trim()} ${s.text}`),
        stepTexts: scenario.steps.map((s) => s.text),
        tags,
        examples: scenario.examples.map((ex) => ({
          name: ex.name,
          tags: [...new Set([...tags, ...ex.tags.map((t) => t.name)])],
          rows: ex.tableBody.length,
        })),
      });
    };
    for (const child of feature.children) {
      if (child.scenario) visit(child.scenario, featureTags);
      if (child.rule) {
        const ruleTags = [...featureTags, ...child.rule.tags.map((t) => t.name)];
        const ruleScenarios = child.rule.children.flatMap((rc) => (rc.scenario ? [rc.scenario] : []));
        for (const scenario of ruleScenarios) visit(scenario, ruleTags);
      }
    }
  }
  return out;
}

/** Tags efectivos de cada "variante" ejecutable del escenario (uno por bloque de Ejemplos, o el escenario). */
export function variants(s: ScenarioInfo): string[][] {
  return s.examples.length ? s.examples.map((e) => e.tags) : [s.tags];
}
