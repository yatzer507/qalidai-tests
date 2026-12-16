#!/usr/bin/env node
/**
 * `npx playwright init-agents` regenera los agentes con su nombre de fábrica (playwright-test-planner, ...).
 * Aquí siguen la convención <tipo>-<capa>-<función> (config/flujo-qa.json → equipo[id].antes): este script renombra
 * cada archivo y su `name:` para que no queden duplicados. Se corre después de init-agents (agents-refresh.yml) y es
 * idempotente.
 */
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', '..');
const dir = path.join(root, '.claude', 'agents');
const { equipo } = JSON.parse(readFileSync(path.join(root, 'config', 'flujo-qa.json'), 'utf8'));
let n = 0;
for (const [id, who] of Object.entries(equipo)) {
  if (who.tipo !== 'agente' || !who.antes) continue;
  const old = path.join(dir, `${who.antes}.md`);
  if (!existsSync(old)) continue;
  const target = path.join(dir, `${id}.md`);
  writeFileSync(old, readFileSync(old, 'utf8').replace(/^name: .*$/m, `name: ${id}`));
  if (existsSync(target)) rmSync(target);
  renameSync(old, target);
  n += 1;
  console.log(`${who.antes} → ${id}`);
}
console.log(n ? `${String(n)} agente(s) renombrado(s)` : 'Nada que renombrar');
