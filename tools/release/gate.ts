import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/rules';
import { storyVerdict, worst, type GateCase, type GateStory, type GateVerdict } from '../lib/release-gate';

/**
 * Semáforo de salida (verde, amarillo, rojo) por historia y del conjunto.
 *
 *   npm run release:gate -- [--claves SCRUM-6,SCRUM-7] [--strict]
 *
 * Lee reports/coverage/{coverage,results}.json y reports/jira/jira.json, y escribe reports/release/release.{json,md}
 * (el dashboard lo muestra como qa/release.json). --strict sale con 1 si el conjunto queda en rojo.
 */
const args = process.argv.slice(2);
const keysIdx = args.indexOf('--claves');
const only = keysIdx >= 0 ? new Set((args[keysIdx + 1] ?? '').split(',').filter(Boolean)) : undefined;

interface Coverage {
  stories: {
    key: string;
    summary: string;
    acceptanceCriteria: { id: string; risk: string; status: string }[];
  }[];
}
interface Results {
  environment?: string;
  stories: {
    key: string;
    riskMitigatedPct: number;
    acceptanceCriteria: { id: string; status: string }[];
    scenarios: { status: string }[];
  }[];
}
interface Jira {
  stories: { story: string; cases: GateCase[] }[];
}
const readJson = (file: string): unknown =>
  existsSync(path.join(ROOT, file)) ? JSON.parse(readFileSync(path.join(ROOT, file), 'utf8')) : undefined;

const coverage = readJson('reports/coverage/coverage.json') as Coverage | undefined;
if (!coverage) {
  console.error('Falta reports/coverage/coverage.json: corre antes npm run coverage (y npm run results).');
  process.exit(2);
}
const results = readJson('reports/coverage/results.json') as Results | undefined;
const jira = readJson('reports/jira/jira.json') as Jira | undefined;
const res = new Map((results?.stories ?? []).map((s) => [s.key, s]));
const cases = new Map((jira?.stories ?? []).map((s) => [s.story, s.cases]));

const stories: GateStory[] = coverage.stories
  .filter((s) => !only || only.has(s.key))
  .map((s) => {
    const r = res.get(s.key);
    const acResult = new Map((r?.acceptanceCriteria ?? []).map((a) => [a.id, a.status]));
    return {
      key: s.key,
      summary: s.summary,
      riskMitigatedPct: r?.riskMitigatedPct,
      criteria: s.acceptanceCriteria.map((a) => ({
        id: a.id,
        risk: a.risk,
        coverage: a.status,
        result: acResult.get(a.id),
      })),
      scenarioStatuses: r ? r.scenarios.map((sc) => sc.status) : ['not-run'],
      cases: cases.get(s.key) ?? [],
    };
  });
const verdicts: GateVerdict[] = stories.map(storyVerdict);
const overall = worst(verdicts.map((v) => v.light));
const icon = { verde: '🟢', amarillo: '🟡', rojo: '🔴' } as const;

const outDir = path.join(ROOT, 'reports', 'release');
mkdirSync(outDir, { recursive: true });
writeFileSync(
  path.join(outDir, 'release.json'),
  `${JSON.stringify({ generatedAt: new Date().toISOString(), environment: results?.environment, overall, stories: verdicts }, null, 2)}\n`,
);
const md = [
  `## Semáforo de salida: ${icon[overall]} ${overall}`,
  '',
  '| Historia | Semáforo | Motivo |',
  '| --- | --- | --- |',
  ...verdicts.map((v) => `| ${v.key} ${v.summary} | ${icon[v.light]} ${v.light} | ${v.reasons.join('; ')} |`),
].join('\n');
writeFileSync(path.join(outDir, 'release.md'), `${md}\n`);
console.log(md);
if (args.includes('--strict') && overall === 'rojo') process.exit(1);
