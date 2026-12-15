import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { loadScenarios, variants, type ScenarioInfo } from '../lib/gherkin';
import { issueUrl, loadRequirements, type Requirement } from '../lib/requirements';
import { RISK_ORDER, ROOT, rules, scenarioRisk, type RiskLevel } from '../lib/rules';

/**
 * Modelo de cobertura y riesgo: cruza las historias (requirements/) con los escenarios Gherkin (features/).
 * Lo usan coverage.ts (validación + reportes), results.ts (resultados de ejecución) y publish.ts (Jira).
 */
export interface Finding {
  level: 'error' | 'warning';
  story?: string;
  where?: string;
  message: string;
}

export interface ScenarioCoverage {
  id: string;
  story: string;
  name: string;
  file: string;
  line: number;
  acs: string[];
  tags: string[];
  path: 'happy' | 'unhappy' | '?';
  execution: 'automated' | 'manual' | '?';
  critical: boolean;
  suites: string[];
  types: string[];
  cases: number;
  risk: { impact: number; probability: number; score: number; level: RiskLevel };
  recommendedExecution: 'automated' | 'manual';
  steps: string[];
  /** Técnicas de diseño ISTQB del escenario (equivalence, boundary, decision-table...). */
  techniques: string[];
  /** Otras historias que comparten este escenario (feature reutilizable). */
  sharedWith: string[];
}

export interface AcCoverage {
  id: string;
  text: string;
  scenarios: string[];
  automated: number;
  manual: number;
  risk: RiskLevel;
  score: number;
  status: 'automatizado' | 'solo-manual' | 'sin-cobertura';
}

export interface StoryCoverage {
  key: string;
  url?: string;
  summary: string;
  technical: boolean;
  epic?: string;
  priority: string;
  testTypes: string[];
  typesCovered: string[];
  risk: Requirement['risk'];
  acceptanceCriteria: AcCoverage[];
  scenarios: ScenarioCoverage[];
  metrics: {
    acTotal: number;
    acCovered: number;
    acAutomated: number;
    coveragePct: number;
    automationPct: number;
    riskCoveredPct: number;
    riskAutomatedPct: number;
    happy: number;
    unhappy: number;
    /** Escenarios de análisis de valores límite (@boundary). */
    boundary: number;
    /** Escenarios por técnica ISTQB. */
    techniques: Record<string, number>;
    automatedScenarios: number;
    manualScenarios: number;
    automatedCases: number;
  };
}

export interface CoverageModel {
  generatedAt: string;
  stories: StoryCoverage[];
  findings: Finding[];
  totals: StoryCoverage['metrics'] & { stories: number; errors: number; warnings: number };
  riskMatrix: { impact: number; probability: number; scenarios: number }[];
}

const pct = (part: number, total: number): number => (total ? Math.round((part / total) * 1000) / 10 : 100);
const has = (tags: string[], tag: string): boolean => tags.includes(tag);

const techniquesOf = (tags: string[]): string[] =>
  (rules.tags.atLeastOne.tecnica ?? []).filter((t) => tags.includes(t)).map((t) => t.slice(1));

function perfScripts(): string[] {
  const dir = path.join(ROOT, 'perf');
  return existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.js')) : [];
}

// Deuda técnica registrada: dividir por categoría de tag (ver docs/EMPRESA.md, sección Calidad del código).
// eslint-disable-next-line sonarjs/cognitive-complexity
function checkTags(s: ScenarioInfo, tags: string[], where: string, findings: Finding[], story?: string) {
  for (const [category, options] of Object.entries(rules.tags.exactlyOne)) {
    const found = options.filter((o) => tags.includes(o));
    if (found.length !== 1) {
      findings.push({
        level: 'error',
        ...(story ? { story } : {}),
        where,
        message: `"${s.name}" necesita exactamente un tag de ${category} (${options.join(' | ')}); tiene ${found.length ? found.join(', ') : 'ninguno'}`,
      });
    }
  }
  for (const [category, options] of Object.entries(rules.tags.atLeastOne)) {
    if (!options.some((o) => tags.includes(o))) {
      findings.push({
        level: 'error',
        ...(story ? { story } : {}),
        where,
        message: `"${s.name}" necesita al menos un tag de ${category} (${options.join(' | ')})`,
      });
    }
  }
  const known = new Set([
    ...Object.values(rules.tags.exactlyOne).flat(),
    ...Object.values(rules.tags.atLeastOne).flat(),
    ...rules.tags.extra,
  ]);
  const storyRe = new RegExp(rules.tags.story);
  const acRe = new RegExp(rules.tags.acceptanceCriterion);
  for (const t of tags) {
    if (!known.has(t) && !storyRe.test(t) && !acRe.test(t)) {
      findings.push({
        level: 'warning',
        ...(story ? { story } : {}),
        where,
        message: `Tag desconocido ${t} en "${s.name}" (agrégalo a config/qa-rules.json si es intencional)`,
      });
    }
  }
}

/* eslint-disable complexity, max-depth, sonarjs/cognitive-complexity -- deuda técnica registrada: dividir buildModel
   en validación de tags, cálculo de riesgo y métricas (ver docs/EMPRESA.md, sección Calidad del código). */
export function buildModel(): CoverageModel {
  const requirements = loadRequirements();
  const scenarios = loadScenarios();
  const findings: Finding[] = [];
  const storyRe = new RegExp(rules.tags.story);
  const acRe = new RegExp(rules.tags.acceptanceCriterion);
  const byKey = new Map(requirements.map((r) => [r.key, r]));
  const scenariosByStory = new Map<string, ScenarioCoverage[]>();
  const scripts = perfScripts();

  for (const s of scenarios) {
    const where = `${s.file}:${String(s.line)}`;
    const storyTags = s.tags.filter((t) => storyRe.test(t));
    if (!storyTags.length) {
      findings.push({
        level: 'error',
        where,
        message: `"${s.name}" debe tener al menos un tag de historia (ej. @SCRUM-6)`,
      });
      continue;
    }
    const storyKeys = storyTags.map((t) => t.slice(1));
    const shared = storyKeys.length > 1;
    // Feature compartido entre historias: cada criterio va calificado (@SCRUM-7.AC1) y el riesgo declarado es el mayor.
    const maxRisk = storyKeys
      .map((k) => byKey.get(k))
      .filter((r) => r !== undefined)
      .map((r) => scenarioRisk(r.risk, s.tags))
      .reduce<RiskLevel | undefined>(
        (acc, r) => (!acc || RISK_ORDER[r.level] > RISK_ORDER[acc] ? r.level : acc),
        undefined,
      );
    let matchedStories = 0;
    for (const story of storyKeys) {
      const req = byKey.get(story);
      if (!req) {
        findings.push({
          level: 'error',
          story,
          where,
          message: `No existe requirements/${story}.json: ejecuta npm run jira:pull -- ${story}`,
        });
        continue;
      }
      for (const forbidden of rules.tags.forbiddenInMain) {
        if (s.tags.includes(forbidden))
          findings.push({
            level: 'error',
            story,
            where,
            message: `"${s.name}" tiene ${forbidden}, que no puede llegar a main`,
          });
      }

      // Cada variante (bloque de Ejemplos) puede declarar sus propios @AC
      const variantTags = variants(s);
      const acOf = (t: string): string | undefined => {
        const m = acRe.exec(t);
        if (!m) return undefined;
        const [, owner, ac] = m;
        if (owner) return owner === story ? ac : undefined;
        return shared ? undefined : ac;
      };
      const acs = [
        ...new Set(
          variantTags
            .flat()
            .map(acOf)
            .filter((a): a is string => a !== undefined),
        ),
      ];
      const tags = [...new Set(variantTags.flat())];
      if (shared) {
        if (tags.some((t) => /^@AC\d+$/.test(t))) {
          findings.push({
            level: 'error',
            story,
            where,
            message: `"${s.name}" está en un feature compartido: califica los criterios con la historia (@${story}.AC1)`,
          });
        }
        if (!acs.length) continue;
      } else {
        for (const vt of variantTags) {
          if (!vt.some((t) => acOf(t))) {
            findings.push({
              level: 'error',
              story,
              where,
              message: `"${s.name}" no indica qué criterio cubre (@AC1, @AC2...)`,
            });
          }
        }
      }
      matchedStories += 1;
      checkTags(s, tags, where, findings, story);
      for (const ac of acs) {
        if (!req.acceptanceCriteria.some((a) => a.id === ac)) {
          findings.push({
            level: 'error',
            story,
            where,
            message: `"${s.name}" apunta a ${ac}, que no existe en ${story}`,
          });
        }
      }

      const risk = scenarioRisk(req.risk, tags);
      const declared = tags.find((t) => t.startsWith('@risk-'))?.slice('@risk-'.length);
      const expectedRisk = shared ? (maxRisk ?? risk.level) : risk.level;
      if (declared && declared !== expectedRisk) {
        findings.push({
          level: 'error',
          story,
          where,
          message: `"${s.name}" está marcado @risk-${declared} pero el modelo calcula @risk-${expectedRisk}${shared ? ' (el mayor de sus historias)' : ''} (impacto ${String(risk.impact)} x probabilidad ${String(risk.probability)} = ${String(risk.score)})`,
        });
      }

      const manualOnly = rules.automation.manualOnlyTags.some((t) => has(tags, t));
      const recommendedExecution: 'automated' | 'manual' = manualOnly ? 'manual' : 'automated';
      const execution = has(tags, '@automated') ? 'automated' : has(tags, '@manual') ? 'manual' : '?';
      if (
        execution === 'manual' &&
        !manualOnly &&
        RISK_ORDER[risk.level] >= RISK_ORDER[rules.automation.warnManualFrom]
      ) {
        findings.push({
          level: 'warning',
          story,
          where,
          message: `"${s.name}" es riesgo ${risk.level} y queda manual sin @exploratory/@usability: conviene automatizarlo`,
        });
      }
      if (execution === 'automated' && manualOnly) {
        findings.push({
          level: 'error',
          story,
          where,
          message: `"${s.name}" es exploratorio/usabilidad: debe ser @manual`,
        });
      }
      if (execution === 'automated' && !has(tags, '@regression')) {
        findings.push({
          level: 'error',
          story,
          where,
          message: `"${s.name}" es automatizado y debe estar en @regression`,
        });
      }
      if (
        has(tags, '@perf') &&
        execution === 'automated' &&
        !scripts.some((f) => f.startsWith(`${story}-`))
      ) {
        findings.push({
          level: 'error',
          story,
          where,
          message: `"${s.name}" es @perf pero no hay script k6 perf/${story}-*.js`,
        });
      }

      const types = rules.tags.atLeastOne.tipo?.filter((t) => has(tags, t)).map((t) => t.slice(1)) ?? [];
      const list = scenariosByStory.get(story) ?? [];
      list.push({
        id: `${s.file}:${String(s.line)}`,
        story,
        name: s.name,
        file: s.file,
        line: s.line,
        acs,
        tags,
        path: has(tags, '@happy') ? 'happy' : has(tags, '@unhappy') ? 'unhappy' : '?',
        execution,
        critical: has(tags, '@critical-path'),
        suites: ['smoke', 'regression'].filter((x) => has(tags, `@${x}`)),
        types,
        cases: s.examples.length ? s.examples.reduce((n, e) => n + e.rows, 0) : 1,
        risk,
        recommendedExecution,
        steps: s.steps,
        techniques: techniquesOf(tags),
        sharedWith: storyKeys.filter((k) => k !== story),
      });
      scenariosByStory.set(story, list);
    }
    if (shared && !matchedStories) {
      findings.push({
        level: 'error',
        where,
        message: `"${s.name}" no cubre ningún criterio de sus historias (${storyKeys.join(', ')})`,
      });
    }
  }

  const stories: StoryCoverage[] = requirements.map((req) => {
    const list = scenariosByStory.get(req.key) ?? [];
    if (!list.length) {
      findings.push({
        level: 'error',
        story: req.key,
        message: `${req.key} no tiene escenarios: genera su .feature`,
      });
    }
    const acceptanceCriteria: AcCoverage[] = req.acceptanceCriteria.map((ac) => {
      const covering = list.filter((s) => s.acs.includes(ac.id));
      const automated = covering.filter((s) => s.execution === 'automated');
      const manual = covering.filter((s) => s.execution === 'manual');
      const worst = covering.reduce<{ level: RiskLevel; score: number }>(
        (acc, s) => (s.risk.score > acc.score ? { level: s.risk.level, score: s.risk.score } : acc),
        { level: req.risk.level, score: req.risk.score },
      );
      if (!covering.length) {
        findings.push({
          level: 'error',
          story: req.key,
          message: `${req.key} ${ac.id} no tiene ningún escenario: "${ac.text}"`,
        });
      } else if (
        !automated.length &&
        RISK_ORDER[worst.level] >= RISK_ORDER[rules.automation.acNeedsAutomationFrom]
      ) {
        findings.push({
          level: 'error',
          story: req.key,
          message: `${req.key} ${ac.id} es riesgo ${worst.level} y solo tiene casos manuales: necesita al menos uno automatizado`,
        });
      }
      return {
        id: ac.id,
        text: ac.text,
        scenarios: covering.map((s) => s.id),
        automated: automated.length,
        manual: manual.length,
        risk: worst.level,
        score: worst.score,
        status: automated.length ? 'automatizado' : manual.length ? 'solo-manual' : 'sin-cobertura',
      };
    });

    const typesCovered = [...new Set(list.flatMap((s) => s.types))].sort((a, b) => a.localeCompare(b));
    for (const t of req.testTypes) {
      if (!typesCovered.includes(t)) {
        findings.push({
          level: 'error',
          story: req.key,
          message: `${req.key} pide pruebas de tipo ${t} (etiqueta qa-${t}) y no hay ningún escenario @${t}`,
        });
      }
    }
    if (list.length && !list.some((s) => s.path === 'unhappy')) {
      findings.push({
        level: 'warning',
        story: req.key,
        message: `${req.key} no tiene escenarios @unhappy (caminos de error)`,
      });
    }
    const functional = list.filter((s) => s.types.some((t) => ['ui', 'api', 'mobile', 'native'].includes(t)));
    if (functional.length && !functional.some((s) => s.techniques.includes('boundary'))) {
      findings.push({
        level: 'warning',
        story: req.key,
        message: `${req.key} no tiene escenarios @boundary (análisis de valores límite)`,
      });
    }
    if (list.some((s) => s.critical) && !list.some((s) => s.suites.includes('smoke'))) {
      findings.push({
        level: 'error',
        story: req.key,
        message: `${req.key} es camino crítico y no tiene ningún escenario @smoke`,
      });
    }

    const totalScore = acceptanceCriteria.reduce((n, a) => n + a.score, 0);
    const coveredScore = acceptanceCriteria
      .filter((a) => a.status !== 'sin-cobertura')
      .reduce((n, a) => n + a.score, 0);
    const automatedScore = acceptanceCriteria
      .filter((a) => a.status === 'automatizado')
      .reduce((n, a) => n + a.score, 0);
    const acCovered = acceptanceCriteria.filter((a) => a.status !== 'sin-cobertura').length;
    const acAutomated = acceptanceCriteria.filter((a) => a.status === 'automatizado').length;
    const url = issueUrl(req.key);
    return {
      key: req.key,
      ...(url ? { url } : {}),
      summary: req.summary,
      technical: req.technical,
      ...(req.epic ? { epic: req.epic } : {}),
      priority: req.priority,
      testTypes: req.testTypes,
      typesCovered,
      risk: req.risk,
      acceptanceCriteria,
      scenarios: list,
      metrics: {
        acTotal: acceptanceCriteria.length,
        acCovered,
        acAutomated,
        coveragePct: pct(acCovered, acceptanceCriteria.length),
        automationPct: pct(acAutomated, acceptanceCriteria.length),
        riskCoveredPct: pct(coveredScore, totalScore),
        riskAutomatedPct: pct(automatedScore, totalScore),
        happy: list.filter((s) => s.path === 'happy').length,
        unhappy: list.filter((s) => s.path === 'unhappy').length,
        boundary: list.filter((s) => s.techniques.includes('boundary')).length,
        techniques: Object.fromEntries(
          (rules.tags.atLeastOne.tecnica ?? []).map((t) => [
            t.slice(1),
            list.filter((s) => s.techniques.includes(t.slice(1))).length,
          ]),
        ),
        automatedScenarios: list.filter((s) => s.execution === 'automated').length,
        manualScenarios: list.filter((s) => s.execution === 'manual').length,
        automatedCases: list.filter((s) => s.execution === 'automated').reduce((n, s) => n + s.cases, 0),
      },
    };
  });

  const sum = (f: (m: StoryCoverage['metrics']) => number) => stories.reduce((n, s) => n + f(s.metrics), 0);
  const allAcs = stories.flatMap((s) => s.acceptanceCriteria);
  const riskTotal = allAcs.reduce((n, a) => n + a.score, 0);
  const matrix = new Map<string, number>();
  for (const s of stories.flatMap((st) => st.scenarios)) {
    const k = `${String(s.risk.impact)}x${String(s.risk.probability)}`;
    matrix.set(k, (matrix.get(k) ?? 0) + 1);
  }
  return {
    generatedAt: new Date().toISOString(),
    stories,
    findings,
    totals: {
      stories: stories.length,
      errors: findings.filter((f) => f.level === 'error').length,
      warnings: findings.filter((f) => f.level === 'warning').length,
      acTotal: allAcs.length,
      acCovered: sum((m) => m.acCovered),
      acAutomated: sum((m) => m.acAutomated),
      coveragePct: pct(
        sum((m) => m.acCovered),
        allAcs.length,
      ),
      automationPct: pct(
        sum((m) => m.acAutomated),
        allAcs.length,
      ),
      riskCoveredPct: pct(
        allAcs.filter((a) => a.status !== 'sin-cobertura').reduce((n, a) => n + a.score, 0),
        riskTotal,
      ),
      riskAutomatedPct: pct(
        allAcs.filter((a) => a.status === 'automatizado').reduce((n, a) => n + a.score, 0),
        riskTotal,
      ),
      happy: sum((m) => m.happy),
      unhappy: sum((m) => m.unhappy),
      boundary: sum((m) => m.boundary),
      techniques: Object.fromEntries(
        (rules.tags.atLeastOne.tecnica ?? []).map((t) => [
          t.slice(1),
          stories.reduce((n, st) => n + (st.metrics.techniques[t.slice(1)] ?? 0), 0),
        ]),
      ),
      automatedScenarios: sum((m) => m.automatedScenarios),
      manualScenarios: sum((m) => m.manualScenarios),
      automatedCases: sum((m) => m.automatedCases),
    },
    riskMatrix: [...matrix].map(([k, scenariosCount]) => {
      const [impact = 0, probability = 0] = k.split('x').map(Number);
      return { impact, probability, scenarios: scenariosCount };
    }),
  };
}
/* eslint-enable complexity, max-depth, sonarjs/cognitive-complexity */
