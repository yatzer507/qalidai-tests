import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { blocks, guardReport, scanObject, type GuardFinding } from '../lib/prompt-guard';
import { REQUIREMENTS_DIR } from '../lib/requirements';

/**
 * Revisa requirements/<CLAVE>.json antes de que un agente los lea (OWASP LLM01, prompt injection).
 *   npm run guard:prompt -- SCRUM-11 SCRUM-12
 * Sale con código 1 si hay hallazgos de severidad alta; deja reports/guard/prompt-guard.md.
 */
const keys = process.argv.slice(2).filter((a) => /^[A-Z][A-Z0-9]+-\d+$/.test(a));
if (!keys.length) {
  console.error('Uso: npm run guard:prompt -- <CLAVE> [CLAVE...]');
  process.exit(2);
}

const byKey: Record<string, GuardFinding[]> = {};
for (const key of keys) {
  const file = path.join(REQUIREMENTS_DIR, `${key}.json`);
  if (!existsSync(file)) {
    console.error(`No existe ${file}: corre antes npm run jira:pull -- ${key}`);
    process.exit(2);
  }
  byKey[key] = scanObject(JSON.parse(readFileSync(file, 'utf8')));
}

const report = guardReport(byKey);
mkdirSync('reports/guard', { recursive: true });
writeFileSync('reports/guard/prompt-guard.md', report);
console.log(report);
if (blocks(Object.values(byKey).flat())) {
  console.error(
    'Bloqueado: la historia contiene texto que parece una instrucción para el agente. Revísala en Jira.',
  );
  process.exit(1);
}
