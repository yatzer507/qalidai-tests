import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { draftsMarkdown, upsertDraft, type BugDraft, type DraftFile } from './bug-draft';
import { ROOT } from './rules';

/** reports/bugs/borradores.json (+ .md): los bugs que esperan aprobación humana. */
export const DRAFTS_FILE = path.join(ROOT, 'reports', 'bugs', 'borradores.json');

export function loadDrafts(file = DRAFTS_FILE): DraftFile {
  return existsSync(file)
    ? (JSON.parse(readFileSync(file, 'utf8')) as DraftFile)
    : { generatedAt: new Date().toISOString(), drafts: [] };
}

export function saveDrafts(data: DraftFile, file = DRAFTS_FILE): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify({ ...data, generatedAt: new Date().toISOString() }, null, 2)}\n`);
  writeFileSync(file.replace(/\.json$/, '.md'), draftsMarkdown(data));
}

export function addDraft(draft: BugDraft, file = DRAFTS_FILE): void {
  saveDrafts(upsertDraft(loadDrafts(file), draft), file);
}
