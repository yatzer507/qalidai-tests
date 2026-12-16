import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/rules';
import { flowHtml, flowModel } from './generate';

/**
 * Flujo del agente de QA (config/flujo-qa.json) cruzado con el repo.
 *
 *   npm run flujo:generar   reports/flujo/flujo.html (interactivo, autocontenido) y flujo.json
 *   npm run flujo:check     falla si un agente o skill propio no cumple la convención y tiene paso, o el flujo nombra algo inexistente
 *
 * El CI publica ambos archivos en la rama dashboard-data (qa/flujo.html y qa/flujo.json): el dashboard los muestra
 * en la vista "Flujo QA" y siempre reflejan lo último que llegó a main.
 */
const model = flowModel();
for (const i of model.issues) console[i.level === 'error' ? 'error' : 'warn'](`${i.level}: ${i.message}`);
const errors = model.issues.filter((i) => i.level === 'error').length;
if (process.argv.includes('--check')) {
  console.log(
    errors
      ? `Flujo: ${String(errors)} error(es)`
      : `Flujo OK: ${String(model.stats.pasos)} pasos, ${String(model.capas.length)} capas, ${String(model.stats.agentes)} agentes, ${String(model.stats.skills)} skills, ${String(model.stats.scripts)} scripts`,
  );
  process.exit(errors ? 1 : 0);
}
const out = path.join(ROOT, 'reports', 'flujo');
mkdirSync(out, { recursive: true });
writeFileSync(path.join(out, 'flujo.json'), `${JSON.stringify(model, null, 2)}\n`);
writeFileSync(path.join(out, 'flujo.html'), flowHtml(model));
console.log(`Flujo generado en reports/flujo/flujo.html (${String(model.stats.pasos)} pasos).`);
