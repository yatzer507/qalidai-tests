import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { CucumberExpression, ParameterTypeRegistry } from '@cucumber/cucumber-expressions';
import { affectedTests, grepFor } from '../lib/affected';
import { loadScenarios } from '../lib/gherkin';
import { ROOT } from '../lib/rules';

/**
 * Pruebas afectadas por los cambios de un PR.
 *
 *   npm run afectadas -- --base origin/main      compara contra la rama base (por defecto origin/main)
 *   npm run afectadas -- --archivos a,b,c        usa esa lista en vez de git diff
 *
 * Escribe reports/afectadas/afectadas.json y, en GitHub Actions, las salidas mode, grep y perf.
 */
const args = process.argv.slice(2);
const arg = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);

function changedFiles(): string[] {
  const list = arg('--archivos');
  if (list)
    return list
      .split(',')
      .map((f) => f.trim())
      .filter(Boolean);
  const base = arg('--base') ?? 'origin/main';
  // eslint-disable-next-line sonarjs/no-os-command-from-path -- git del sistema, solo lectura (diff de nombres)
  const out = execFileSync('git', ['diff', '--name-only', `${base}...HEAD`], { cwd: ROOT, encoding: 'utf8' });
  return out.split('\n').filter(Boolean);
}

/** Texto de cada Given/When/Then('...') del archivo (comillas simples, dobles o backticks sin interpolar). */
function stepPatterns(file: string): string[] {
  const full = path.join(ROOT, file);
  if (!existsSync(full)) return [];
  const src = readFileSync(full, 'utf8');
  const out: string[] = [];
  for (const kw of ['Given(', 'When(', 'Then(', 'Step(']) {
    let i = src.indexOf(kw);
    while (i >= 0) {
      const quote = src.charAt(i + kw.length);
      const end = src.indexOf(quote, i + kw.length + 1);
      if (["'", '"', '`'].includes(quote) && end > 0) out.push(src.slice(i + kw.length + 1, end));
      i = src.indexOf(kw, i + kw.length);
    }
  }
  return out;
}

const registry = new ParameterTypeRegistry();
const compiled = new Map<string, CucumberExpression>();
function matches(pattern: string, text: string): boolean {
  let expr = compiled.get(pattern);
  if (!expr) {
    expr = new CucumberExpression(pattern, registry);
    compiled.set(pattern, expr);
  }
  return expr.match(text) !== null;
}

const files = changedFiles();
const steps = Object.fromEntries(
  files.filter((f) => f.startsWith('src/steps/') && f.endsWith('.steps.ts')).map((f) => [f, stepPatterns(f)]),
);
const result = affectedTests({ files, scenarios: loadScenarios(), stepPatterns: steps, matches });
const grep = result.mode === 'subset' ? grepFor(result.stories) : '';

const outDir = path.join(ROOT, 'reports', 'afectadas');
mkdirSync(outDir, { recursive: true });
writeFileSync(
  path.join(outDir, 'afectadas.json'),
  `${JSON.stringify({ files, ...result, grep }, null, 2)}\n`,
);

const label = {
  all: 'todas las pruebas',
  subset: result.stories.join(', '),
  none: 'ninguna prueba funcional',
};
console.log(
  `Archivos cambiados: ${String(files.length)} · se ejecutan: ${label[result.mode]} · k6: ${result.perf ? 'sí' : 'no'}`,
);
for (const r of result.reasons) console.log(`  - ${r}`);

if (process.env.GITHUB_OUTPUT) {
  writeFileSync(
    process.env.GITHUB_OUTPUT,
    `mode=${result.mode}\ngrep=${grep}\nperf=${String(result.perf)}\n`,
    {
      flag: 'a',
    },
  );
}
