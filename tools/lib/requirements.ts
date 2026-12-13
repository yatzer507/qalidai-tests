import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { stripTrailingSlashes } from './env';
import { ROOT, riskLevel, type RiskLevel } from './rules';

/** Snapshot de una historia de Jira tal como la usa el flujo de QA (requirements/<CLAVE>.json). */
export interface Requirement {
  key: string;
  summary: string;
  issueType: string;
  status: string;
  priority: string;
  technical: boolean;
  epic?: string;
  labels: string[];
  testTypes: string[];
  narrative: string;
  acceptanceCriteria: { id: string; text: string }[];
  risk: {
    impact: number;
    probability: number;
    score: number;
    level: RiskLevel;
    source: 'historia' | 'prioridad';
  };
  notes: string;
  fetchedAt: string;
}

/** URL de la historia si JIRA_BASE_URL está definida (no se guarda en el repo). */
export function issueUrl(key: string): string | undefined {
  const base = process.env.JIRA_BASE_URL ? stripTrailingSlashes(process.env.JIRA_BASE_URL) : undefined;
  return base ? `${base}/browse/${key}` : undefined;
}

export const REQUIREMENTS_DIR = path.join(ROOT, 'requirements');

export function loadRequirements(): Requirement[] {
  if (!existsSync(REQUIREMENTS_DIR)) return [];
  return readdirSync(REQUIREMENTS_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(path.join(REQUIREMENTS_DIR, f), 'utf8')) as Requirement)
    .sort((a, b) => a.key.localeCompare(b.key, 'en', { numeric: true }));
}

export function withRisk(impact: number, probability: number, source: 'historia' | 'prioridad') {
  const score = impact * probability;
  return { impact, probability, score, level: riskLevel(score), source };
}
