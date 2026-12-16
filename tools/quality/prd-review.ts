import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { JiraClient, jiraConfig } from '../jira/client';
import { jiraCommentDraft, reviewStory, verdict } from '../lib/prd-review';
import { loadRequirements } from '../lib/requirements';
import { ROOT } from '../lib/rules';

/**
 * Revisa la historia antes de diseñar pruebas: huecos, ambigüedades y criterios no medibles se vuelven preguntas.
 *
 *   npm run prd:revisar -- SCRUM-7 [SCRUM-8 ...]   escribe reports/prd/<CLAVE>.json y .md con el borrador del comentario
 *   npm run prd:revisar -- SCRUM-7 --publicar      publica el comentario en Jira (solo después de que una persona lo
 *                                                   revisó: el agente puede editar el .md antes)
 *   --estricto   sale con código 1 si alguna historia queda "bloqueada" (útil en CI antes del diseño)
 *
 * Sin claves revisa todas las historias de requirements/.
 */
const MARKER = '[qalidai-prd]';
const args = process.argv.slice(2);
const keys = args.filter((a) => /^[A-Z][A-Z0-9]+-\d+$/.test(a));
const publish = args.includes('--publicar');
const outDir = path.join(ROOT, 'reports', 'prd');
mkdirSync(outDir, { recursive: true });

const stories = loadRequirements().filter((r) => !keys.length || keys.includes(r.key));
if (keys.length && !stories.length)
  throw new Error(`No hay requirements/ para ${keys.join(', ')}: corre jira:pull`);

const cfg = jiraConfig();
if (publish && !cfg.ok) throw new Error(`Para publicar en Jira faltan ${cfg.missing.join(', ')}`);
const jira = publish ? JiraClient.fromEnv() : undefined;

let blocked = 0;
for (const story of stories) {
  const findings = reviewStory(story);
  const state = verdict(findings);
  if (state === 'bloqueada') blocked++;
  const comment = jiraCommentDraft(story, findings, MARKER);
  const report = { key: story.key, summary: story.summary, verdict: state, findings, comment };
  writeFileSync(path.join(outDir, `${story.key}.json`), `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(
    path.join(outDir, `${story.key}.md`),
    [
      `# Revisión del PRD: ${story.key} · ${story.summary}`,
      '',
      `Veredicto: **${state}** (${String(findings.length)} hallazgo(s)).`,
      '',
      ...findings.map((f) => `- [${f.level}] ${f.ac ? `${f.ac}: ` : ''}${f.question} (${f.evidence})`),
      '',
      '## Borrador del comentario para Jira',
      '',
      '```text',
      comment,
      '```',
      '',
    ].join('\n'),
  );
  console.log(
    `${story.key}: ${state} · ${String(findings.length)} hallazgo(s) → reports/prd/${story.key}.md`,
  );
  if (jira && findings.length) {
    await jira.request('POST', `/rest/api/2/issue/${story.key}/comment`, { body: comment });
    console.log(`  Comentario publicado en ${story.key}.`);
  }
}
if (args.includes('--estricto') && blocked) process.exit(1);
