import { existsSync, readFileSync } from 'node:fs';
import { draftsMarkdown, selectDrafts, type BugDraft } from '../lib/bug-draft';
import { DRAFTS_FILE, loadDrafts, saveDrafts } from '../lib/drafts-io';
import { createBug } from './bug-create';
import { JiraClient, jiraConfig } from './client';

/**
 * Bugs como borrador: nada llega a Jira sin que una persona lo apruebe.
 *
 *   npm run bugs:aprobar                         lista los borradores pendientes (reports/bugs/borradores.md)
 *   npm run bugs:aprobar -- <id> [<id> ...]      crea en Jira los borradores indicados
 *   npm run bugs:aprobar -- --todos              crea todos los pendientes
 *   npm run bugs:aprobar -- --descartar <id>     lo marca descartado (no vuelve a proponerse mientras siga igual)
 *   --archivo <ruta>                             otro archivo de borradores (p. ej. el publicado en dashboard-data)
 *   --nota "texto"                               motivo de la aprobación o el descarte, queda en el borrador
 *
 * La evidencia se adjunta si los archivos siguen en disco; si no, el bug enlaza la ejecución del CI.
 */
const args = process.argv.slice(2);
const valueOf = (flag: string) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
};
const file = valueOf('--archivo') ?? DRAFTS_FILE;
const note = valueOf('--nota');
const discard = valueOf('--descartar');
const ids = args.filter(
  (a, i) => !a.startsWith('--') && !['--archivo', '--nota', '--descartar'].includes(args[i - 1] ?? ''),
);
const data = loadDrafts(file);

if (discard) {
  const found = data.drafts.find((d) => d.id === discard);
  if (!found) throw new Error(`No existe el borrador ${discard}`);
  found.status = 'descartado';
  found.note = note ?? found.note;
  found.updatedAt = new Date().toISOString();
  saveDrafts(data, file);
  console.log(`Borrador ${discard} descartado.`);
  process.exit(0);
}

const { selected, unknown } = selectDrafts(data, ids, args.includes('--todos'));
if (unknown.length) console.warn(`Ids desconocidos: ${unknown.join(', ')}`);
if (!selected.length) {
  console.log(draftsMarkdown(data));
  process.exit(0);
}

const cfg = jiraConfig();
if (!cfg.ok) throw new Error(`Para crear bugs en Jira faltan ${cfg.missing.join(', ')}`);
const jira = JiraClient.fromEnv();

function evidenceOf(d: BugDraft) {
  return d.evidence
    .filter((e) => existsSync(e.path))
    .map((e) => ({ name: e.name, data: readFileSync(e.path), contentType: e.contentType }));
}

for (const d of selected) {
  const evidence = evidenceOf(d);
  const missing = d.evidence.length - evidence.length;
  const extra = [
    missing && d.runUrl ? `\n_Evidencia de la ejecución: [GitHub Actions|${d.runUrl}]._` : '',
    note ? `\n_Aprobado por QA: ${note}_` : '\n_Aprobado por QA desde un borrador del agente._',
  ].join('');
  const key = await createBug(jira, {
    summary: d.summary,
    description: `${d.description}${extra}`,
    labels: d.labels,
    priority: d.priority,
    links: d.links,
    evidence,
  });
  d.status = 'aprobado';
  d.jiraKey = key;
  d.note = note ?? d.note;
  d.updatedAt = new Date().toISOString();
  console.log(`Bug ${key} creado desde el borrador ${d.id} (capa ${d.layer}, ${d.severity}).`);
}
saveDrafts(data, file);
