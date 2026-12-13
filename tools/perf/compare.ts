import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { comparable, comparePerf, deltaTable, type PerfSummary } from '../lib/perf-baseline';
import { ROOT } from '../lib/rules';

/**
 * Compara cada reports/k6/<HISTORIA>.json con perf/baselines/<HISTORIA>.json.
 *
 *   npm run perf:compare                 informe en reports/k6/comparacion.md (no falla)
 *   npm run perf:compare -- --strict     sale con 1 si hay regresión (para usar como puerta)
 *   npm run perf:compare -- --update     guarda la corrida actual como nueva línea base (revisar en el PR)
 *   --tolerancia 20                      % de empeoramiento aceptado (por defecto 20)
 */
const args = process.argv.slice(2);
const strict = args.includes('--strict');
const update = args.includes('--update');
const tolIdx = args.indexOf('--tolerancia');
const tolerance = tolIdx >= 0 ? Number(args[tolIdx + 1]) : 20;

const runsDir = path.join(ROOT, 'reports', 'k6');
const baseDir = path.join(ROOT, 'perf', 'baselines');
const runs = existsSync(runsDir)
  ? readdirSync(runsDir).filter((f) => /^[A-Z][A-Z0-9]+-\d+\.json$/.test(f))
  : [];
if (!runs.length) {
  console.log('Sin resúmenes de k6 en reports/k6/: corre primero los scripts de perf/.');
  process.exit(0);
}

const sections: string[] = [];
let regressions = 0;
for (const file of runs) {
  const current = JSON.parse(readFileSync(path.join(runsDir, file), 'utf8')) as PerfSummary;
  const baseFile = path.join(baseDir, file);
  if (update) {
    mkdirSync(baseDir, { recursive: true });
    const { story, environment, profile, p95Ms, errorRate, rps } = current;
    writeFileSync(
      baseFile,
      `${JSON.stringify({ story, environment, profile, p95Ms, errorRate, rps }, null, 2)}\n`,
    );
    sections.push(`### ${current.story}\n\nLínea base actualizada.`);
    continue;
  }
  if (!existsSync(baseFile)) {
    sections.push(`### ${current.story}\n\nSin línea base: créala con \`npm run perf:compare -- --update\`.`);
    continue;
  }
  const baseline = JSON.parse(readFileSync(baseFile, 'utf8')) as PerfSummary;
  if (!comparable(current, baseline)) {
    sections.push(`### ${current.story}\n\nLa línea base es de otro ambiente o perfil: no se compara.`);
    continue;
  }
  const deltas = comparePerf(current, baseline, tolerance);
  regressions += deltas.filter((d) => d.regression).length;
  sections.push(deltaTable(current.story, deltas));
}

const report = `## Rendimiento frente a la línea base (tolerancia ${String(tolerance)} %)\n\n${sections.join('\n\n')}\n`;
writeFileSync(path.join(runsDir, 'comparacion.md'), report);
console.log(report);
if (strict && regressions) {
  console.error(`${String(regressions)} métrica(s) empeoraron más de ${String(tolerance)} %.`);
  process.exit(1);
}
