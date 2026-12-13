import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { JiraClient } from '../jira/client';
import { ROOT } from '../lib/rules';
import type { GateVerdict, Light } from '../lib/release-gate';

/**
 * Publica el semáforo de salida (reports/release/release.json) como un comentario en la épica de Jira, o en
 * la incidencia que se indique. El comentario lleva el marcador [qalidai-salida] y se actualiza en cada corrida.
 *
 *   npm run release:publish -- [--en SCRUM-5]
 */
const MARKER = '[qalidai-salida]';
const args = process.argv.slice(2);
const targetIdx = args.indexOf('--en');
const file = path.join(ROOT, 'reports', 'release', 'release.json');
if (!existsSync(file)) {
  console.error('Falta reports/release/release.json: corre antes npm run release:gate.');
  process.exit(2);
}
const release = JSON.parse(readFileSync(file, 'utf8')) as {
  environment?: string;
  overall: Light;
  stories: GateVerdict[];
};
const coverageFile = path.join(ROOT, 'reports', 'coverage', 'coverage.json');
const epics = existsSync(coverageFile)
  ? (JSON.parse(readFileSync(coverageFile, 'utf8')) as { stories: { key: string; epic?: string }[] }).stories
      .filter((s) => release.stories.some((v) => v.key === s.key))
      .map((s) => s.epic)
      .filter((e): e is string => Boolean(e))
  : [];
const targets = targetIdx >= 0 ? [args[targetIdx + 1] ?? ''] : [...new Set(epics)];
if (!targets.filter(Boolean).length) {
  console.error('No hay épica a la que publicar: usa --en <CLAVE>.');
  process.exit(2);
}

const icon: Record<Light, string> = { verde: '(/)', amarillo: '(!)', rojo: '(x)' };
const body = [
  `${MARKER} *Semáforo de salida* ${icon[release.overall]} *${release.overall}* (ambiente ${release.environment ?? 'qa'}, generado automáticamente)`,
  '',
  '||Historia||Semáforo||Motivo||',
  ...release.stories.map(
    (v) => `|${v.key} ${v.summary}|${icon[v.light]} ${v.light}|${v.reasons.join('; ')}|`,
  ),
].join('\n');

const jira = JiraClient.fromEnv();
for (const key of targets.filter(Boolean)) {
  const existing = await jira.request<{ comments: { id: string; body: string }[] }>(
    'GET',
    `/rest/api/2/issue/${key}/comment?maxResults=100`,
  );
  const mine = existing.comments.find((c) => c.body.startsWith(MARKER));
  if (mine) await jira.request('PUT', `/rest/api/2/issue/${key}/comment/${mine.id}`, { body });
  else await jira.request('POST', `/rest/api/2/issue/${key}/comment`, { body });
  console.log(`${key}: semáforo de salida ${release.overall} publicado`);
}
