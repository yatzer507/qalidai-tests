// Mutation testing de los helpers con lógica de decisión (npm run test:mutation). Corre semanal en mutation.yml.
// node:test no tiene plugin de Stryker: el runner "command" ejecuta las unitarias completas por cada mutante.
/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
export default {
  testRunner: 'command',
  commandRunner: { command: 'npm run -s test:unit' },
  coverageAnalysis: 'off',
  mutate: [
    'tools/lib/affected.ts',
    'tools/lib/data-check.ts',
    'tools/lib/evidence-publish.ts',
    'tools/lib/exploration.ts',
    'tools/lib/jira-format.ts',
    'tools/lib/perf-baseline.ts',
    'tools/lib/release-gate.ts',
    'tools/lib/stability.ts',
    'tools/lib/triage.ts',
    'src/support/carts.ts',
    'src/support/contract-diff.ts',
    'tools/lib/prompt-guard.ts',
    'tools/lib/system-mutation.ts',
    'src/connectors/memory/database.ts',
    'src/sut/resilience.ts',
  ],
  ignorePatterns: [
    'reports',
    'test-results',
    'allure-results',
    '.features-gen',
    '.dashboard-data',
    'playwright-report',
  ],
  reporters: ['clear-text', 'progress', 'html', 'json'],
  htmlReporter: { fileName: 'reports/mutation/mutation.html' },
  jsonReporter: { fileName: 'reports/mutation/mutation.json' },
  thresholds: { high: 80, low: 70, break: 65 },
  concurrency: 4,
  timeoutMS: 30000,
};
