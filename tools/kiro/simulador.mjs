#!/usr/bin/env node
// Simulador de `kiro-cli chat --no-interactive` para probar el pipeline (Jenkins, ejecutar.ts) sin cuenta ni red.
// Valida lo mismo que el CLI real en lo que importa: modo headless, agente instalado (código 4 si no) y prompt por stdin.
// Uso: KIRO_BIN=tools/kiro/simulador.mjs npm run kiro:ejecutar -- --claves SCRUM-11 --fase diseno
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const emitir = (e) => process.stdout.write(`${JSON.stringify(e)}\n`);
if (args[0] === '--version') {
  console.log('kiro-cli simulado 0.0.0');
  process.exit(0);
}
const valor = (f) => args[args.indexOf(f) + 1];
if (args[0] !== 'chat' || !args.includes('--no-interactive')) {
  console.error('El simulador solo entiende: chat --no-interactive');
  process.exit(2);
}
const agente = valor('--agent');
if (!agente || !existsSync(path.join('.kiro', 'agents', `${agente}.json`))) {
  console.error(`Agente no disponible: ${agente}`);
  process.exit(4);
}
let prompt = '';
for await (const trozo of process.stdin) prompt += trozo;
const m = /^\/jira-a-pruebas ([A-Z0-9 -]+?)(?: [a-z,]+)? --fase (diseno|automatizacion)/m.exec(prompt);
if (!m) {
  emitir({ type: 'runError', data: { stage: 'prompt', message: 'Prompt sin /jira-a-pruebas' } });
  process.exit(1);
}
emitir({ type: 'text', data: { text: `Simulación: agente ${agente}, fase ${m[2]}, historias ${m[1]}` } });
mkdirSync('reports/agent', { recursive: true });
for (const clave of m[1].split(' ')) {
  writeFileSync(`reports/agent/${clave}.md`, `# ${clave}\n\nInforme simulado (fase ${m[2]}).\n`);
  emitir({ type: 'toolUse', data: { tool: 'write', path: `reports/agent/${clave}.md` } });
}
emitir({ type: 'done', data: {} });
