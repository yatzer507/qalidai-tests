import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/rules';
import { buildModel, type CoverageModel } from './model';

/**
 * Valida la trazabilidad historia -> criterio -> escenario y la matriz de riesgo, y escribe:
 *   reports/coverage/coverage.json   (lo leen el dashboard y la publicación en Jira)
 *   reports/coverage/coverage.md     (resumen para el PR / GitHub Actions)
 *   reports/coverage/manual-cases.md (guion de los casos que quedan manuales)
 *   reports/coverage/traceability.csv
 * Sale con código 1 si hay errores (criterio sin escenario, tags incoherentes, riesgo alto sin automatizar...).
 */
const OUT = path.join(ROOT, 'reports', 'coverage');
const model = buildModel();
mkdirSync(OUT, { recursive: true });
writeFileSync(path.join(OUT, 'coverage.json'), `${JSON.stringify(model, null, 2)}\n`);
writeFileSync(path.join(OUT, 'coverage.md'), markdown(model));
writeFileSync(path.join(OUT, 'manual-cases.md'), manualCases(model));
writeFileSync(path.join(OUT, 'traceability.csv'), csv(model));

const t = model.totals;
console.log(
  `Historias ${String(t.stories)} · criterios cubiertos ${String(t.acCovered)}/${String(t.acTotal)} (${String(t.coveragePct)} %) · automatizados ${String(t.automationPct)} % · riesgo cubierto ${String(t.riskCoveredPct)} % · riesgo automatizado ${String(t.riskAutomatedPct)} %`,
);
for (const f of model.findings) {
  console.log(`${f.level === 'error' ? 'ERROR ' : 'AVISO '} ${f.where ? `${f.where} ` : ''}${f.message}`);
}
if (process.env.GITHUB_STEP_SUMMARY)
  writeFileSync(process.env.GITHUB_STEP_SUMMARY, markdown(model), { flag: 'a' });
if (t.errors) {
  console.error(`\n${String(t.errors)} error(es) de cobertura. Detalle en reports/coverage/coverage.md`);
  process.exit(1);
}

function markdown(m: CoverageModel): string {
  const lines = [
    '## Cobertura y riesgo (Jira -> Gherkin)',
    '',
    `| Historia | Criterios cubiertos | Automatizados | Riesgo cubierto | Riesgo automatizado | Escenarios (auto/manual) | Happy/Unhappy |`,
    '|---|---|---|---|---|---|---|',
    ...m.stories.map((s) => {
      const x = s.metrics;
      const name = s.url ? `[${s.key}](${s.url})` : s.key;
      return `| ${name} ${s.summary} | ${String(x.acCovered)}/${String(x.acTotal)} | ${String(x.automationPct)} % | ${String(x.riskCoveredPct)} % | ${String(x.riskAutomatedPct)} % | ${String(x.automatedScenarios)}/${String(x.manualScenarios)} | ${String(x.happy)}/${String(x.unhappy)} |`;
    }),
    '',
    `**Total:** ${String(m.totals.acCovered)}/${String(m.totals.acTotal)} criterios cubiertos, ${String(m.totals.automatedCases)} casos automatizados, riesgo cubierto ${String(m.totals.riskCoveredPct)} %.`,
    '',
  ];
  if (m.findings.length) {
    lines.push('### Hallazgos', '');
    for (const f of m.findings)
      lines.push(`- ${f.level === 'error' ? '❌' : '⚠️'} ${f.where ? `\`${f.where}\` ` : ''}${f.message}`);
    lines.push('');
  }
  return `${lines.join('\n')}\n`;
}

function manualCases(m: CoverageModel): string {
  const lines = [
    '# Casos de prueba manuales',
    '',
    'Generado desde los escenarios @manual. Ejecutar en cada release.',
    '',
  ];
  for (const s of m.stories) {
    for (const sc of s.scenarios.filter((x) => x.execution === 'manual')) {
      lines.push(
        `## ${s.key} ${sc.acs.join(', ')}: ${sc.name}`,
        '',
        `Riesgo: ${sc.risk.level} (${String(sc.risk.score)}) · Tags: ${sc.tags.join(' ')} · Origen: \`${sc.id}\``,
        '',
        ...sc.steps.map((st, i) => `${String(i + 1)}. ${st}`),
        '',
        'Resultado: [ ] Pasa  [ ] Falla   Notas:',
        '',
      );
    }
  }
  return `${lines.join('\n')}\n`;
}

function csv(m: CoverageModel): string {
  const esc = (v: string) => `"${v.replaceAll('"', '""')}"`;
  const rows = [['historia', 'criterio', 'texto', 'estado', 'riesgo', 'escenarios'].join(',')];
  for (const s of m.stories) {
    for (const ac of s.acceptanceCriteria) {
      rows.push([s.key, ac.id, esc(ac.text), ac.status, ac.risk, esc(ac.scenarios.join(' | '))].join(','));
    }
  }
  return `${rows.join('\n')}\n`;
}
