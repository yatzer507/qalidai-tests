import { readFileSync } from 'node:fs';
import path from 'node:path';

export const ROOT = path.resolve(import.meta.dirname, '..', '..');

export interface QaRules {
  jira: {
    project: string;
    defaultJql: string;
    testTypeLabelPrefix: string;
    technicalLabel: string;
    commentMarker: string;
  };
  tags: {
    story: string;
    acceptanceCriterion: string;
    exactlyOne: Record<string, string[]>;
    atLeastOne: Record<string, string[]>;
    extra: string[];
    forbiddenInMain: string[];
  };
  risk: {
    criticalPathImpactBump: number;
    nonCriticalImpactDrop: number;
    levels: { high: number; medium: number };
    defaultFromPriority: Record<string, { impact: number; probability: number }>;
  };
  automation: { manualOnlyTags: string[]; acNeedsAutomationFrom: RiskLevel; warnManualFrom: RiskLevel };
  subtasks: {
    issueType: string;
    testCasePrefix: string;
    executionPrefix: string;
    testCaseLabel: string;
    executionLabel: string;
    explorationPrefix: string;
    explorationLabel: string;
    status: { pending: string; failed: string; passed: string };
    maxEvidenceBytes: number;
  };
  workflow: { designStatus: string; qaStatus: string };
  bugs: {
    enabled: boolean;
    issueTypes: string[];
    fallbackIssueType: string;
    label: string;
    linkType: string;
    /** Bugs nuevos como borrador hasta que una persona los apruebe (npm run bugs:aprobar). */
    draftFirst: boolean;
    /** Estado de Jira en que el desarrollo deja un bug corregido para que QA lo vuelva a probar (npm run retest). */
    retestStatus: string;
    /** Estados a los que pasa el bug después del retest. */
    retestPassedStatus: string;
    retestFailedStatus: string;
  };
  triage: { noBugFor: string[]; signatureLabel: string };
  stability: { window: number; minFlips: number; minFlaky: number };
}

export type RiskLevel = 'high' | 'medium' | 'low';

export const rules = JSON.parse(readFileSync(path.join(ROOT, 'config', 'qa-rules.json'), 'utf8')) as QaRules;

const clamp = (n: number): number => Math.min(5, Math.max(1, n));

export function riskLevel(score: number): RiskLevel {
  if (score >= rules.risk.levels.high) return 'high';
  if (score >= rules.risk.levels.medium) return 'medium';
  return 'low';
}

export const RISK_ORDER: Record<RiskLevel, number> = { low: 0, medium: 1, high: 2 };

/** Riesgo de un escenario: impacto de la historia ajustado por su criticidad x probabilidad de la historia. */
export function scenarioRisk(
  story: { impact: number; probability: number },
  tags: string[],
): { impact: number; probability: number; score: number; level: RiskLevel } {
  let impact = story.impact;
  if (tags.includes('@critical-path')) impact = clamp(impact + rules.risk.criticalPathImpactBump);
  if (tags.includes('@non-critical')) impact = clamp(impact - rules.risk.nonCriticalImpactDrop);
  const score = impact * story.probability;
  return { impact, probability: story.probability, score, level: riskLevel(score) };
}
