import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { shortHash } from '../lib/jira-format';
import type { BugLayer } from '../lib/bug-draft';
import { addDraft } from '../lib/drafts-io';
import {
  emptyBase,
  lookup,
  mergeKnowledge,
  summary,
  type Conflict,
  type Finding,
  type KnowledgeBase,
} from '../lib/knowledge';
import { ROOT, rules } from '../lib/rules';

/**
 * Línea base de conocimiento (conocimiento/linea-base.json).
 *
 *   npm run conocimiento:actualizar [-- --archivo reports/conocimiento/x.json]
 *       Mezcla los hallazgos de reports/conocimiento/*.json (baseline:crawl, baseline:codigo, design:ingest o los que
 *       escriba el agente) en la línea base. Lo observado que contradice lo documentado no se mezcla: queda como
 *       borrador de bug (la línea base nunca aprende un comportamiento incorrecto).
 *   npm run conocimiento:buscar -- <texto>
 *       Qué sabemos de una ruta, endpoint o componente antes de probarlo (lo usa skl-kbs-regression-impact).
 */
export const BASE_FILE = path.join(ROOT, 'conocimiento', 'linea-base.json');
const FINDINGS_DIR = path.join(ROOT, 'reports', 'conocimiento');

export function loadBase(): KnowledgeBase {
  return existsSync(BASE_FILE)
    ? (JSON.parse(readFileSync(BASE_FILE, 'utf8')) as KnowledgeBase)
    : emptyBase(new Date().toISOString());
}

function findingFiles(args: string[]): string[] {
  const i = args.indexOf('--archivo');
  if (i >= 0 && args[i + 1]) return [path.resolve(args[i + 1] ?? '')];
  if (!existsSync(FINDINGS_DIR)) return [];
  return readdirSync(FINDINGS_DIR)
    .filter((f) => f.endsWith('.json') && !f.includes('estado'))
    .map((f) => path.join(FINDINGS_DIR, f));
}

const layerFor = (c: Conflict): BugLayer => {
  if (c.observed.kind === 'endpoint' || c.observed.kind === 'regla') return 'backend';
  return c.expected.origin === 'diseno' ? 'diseno' : 'web';
};

function conflictToDraft(c: Conflict, now: string): void {
  const id = `${rules.bugs.label}-${shortHash(`conocimiento|${c.id}|${c.differences.join(',')}`)}`;
  const layer = layerFor(c);
  addDraft({
    id,
    origin: 'conocimiento',
    status: 'borrador',
    createdAt: now,
    updatedAt: now,
    story: c.expected.source.split(' ')[0] ?? '-',
    scenario: c.id,
    layer,
    layerReason: `lo observado (${c.observed.source}) contradice lo ${c.expected.origin} (${c.expected.source})`,
    severity: 'Media',
    priority: 'Medium',
    summary: `[Línea base] ${c.id}: difiere de lo ${c.expected.origin} en ${c.differences.join(', ')}`,
    description: [
      'h3. Resumen',
      `${c.id} no coincide con lo ${c.expected.origin} (${c.expected.source}).`,
      `*Capa que falla:* ${layer}`,
      'h3. Esperado',
      `{code:json}\n${JSON.stringify(c.expected.data, null, 2)}\n{code}`,
      'h3. Observado',
      `Fuente: ${c.observed.source}${c.observed.role ? ` · rol ${c.observed.role}` : ''}`,
      `{code:json}\n${JSON.stringify(c.observed.data, null, 2)}\n{code}`,
      '_Borrador de skl-kbs-baseline-update: una persona confirma si es bug o si lo documentado está desactualizado._',
    ].join('\n'),
    labels: [rules.bugs.label, id, `capa-${layer}`, 'origen-linea-base'],
    links: /^[A-Z][A-Z0-9]+-\d+/.exec(c.expected.source) ? [c.expected.source.split(' ')[0] ?? ''] : [],
    evidence: [],
    occurrences: 1,
  });
}

function update(args: string[]): void {
  const files = findingFiles(args);
  if (!files.length) {
    console.log(
      'Sin hallazgos en reports/conocimiento/: corre baseline:crawl, baseline:codigo o design:ingest.',
    );
    return;
  }
  const findings = files.flatMap(
    (f) => (JSON.parse(readFileSync(f, 'utf8')) as { findings: Finding[] }).findings,
  );
  const now = new Date().toISOString();
  const r = mergeKnowledge(loadBase(), findings, now);
  mkdirSync(path.dirname(BASE_FILE), { recursive: true });
  writeFileSync(BASE_FILE, `${JSON.stringify(r.base, null, 2)}\n`);
  for (const c of r.conflicts) conflictToDraft(c, now);
  const md = [
    `## Línea base actualizada (${String(r.base.entries.length)} entradas)`,
    '',
    `Nuevas: ${String(r.added.length)} · Confirmadas: ${String(r.confirmed.length)} · Actualizadas: ${String(r.updated.length)} · Conflictos (a bugs): ${String(r.conflicts.length)}`,
    '',
    ...r.conflicts.map(
      (c) => `- Conflicto ${c.id}: ${c.differences.join(', ')} (ver reports/bugs/borradores.md)`,
    ),
    ...r.updated.map((id) => `- Actualizada ${id}`),
    '',
  ].join('\n');
  mkdirSync(FINDINGS_DIR, { recursive: true });
  writeFileSync(path.join(FINDINGS_DIR, 'actualizacion.md'), md);
  console.log(md);
}

function search(args: string[]): void {
  const q = args.filter((a) => !a.startsWith('--')).join(' ');
  const base = loadBase();
  if (!q) {
    console.log(JSON.stringify(summary(base), null, 2));
    return;
  }
  for (const e of lookup(base, q))
    console.log(
      `${e.id} [${e.origin}, ${e.source}, visto ${e.lastSeen.slice(0, 10)}] ${JSON.stringify(e.data)}`,
    );
}

const [command, ...rest] = process.argv.slice(2);
if (command === 'actualizar') update(rest);
else if (command === 'buscar') search(rest);
else console.error('Uso: tsx tools/knowledge/cli.ts actualizar|buscar');
