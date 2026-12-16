import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  bugLayer,
  draftsMarkdown,
  mergeDraftFiles,
  selectDrafts,
  upsertDraft,
  type BugDraft,
  type DraftFile,
} from '../tools/lib/bug-draft';

const draft = (id: string, over: Partial<BugDraft> = {}): BugDraft => ({
  id,
  origin: 'ejecucion',
  status: 'borrador',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  story: 'SCRUM-7',
  scenario: 'Compra',
  layer: 'web',
  layerReason: 'x',
  severity: 'Alta',
  priority: 'High',
  summary: `Bug ${id}`,
  description: 'd',
  labels: [],
  links: [],
  evidence: [],
  occurrences: 1,
  ...over,
});
const file = (...drafts: BugDraft[]): DraftFile => ({ generatedAt: 'g', drafts });

describe('bugLayer: el bug va a la capa que falla', () => {
  test('diseño, datos y rendimiento por tag', () => {
    assert.equal(bugLayer({ tags: ['@ui', '@visual'], projects: [] }).layer, 'diseno');
    assert.equal(bugLayer({ tags: ['@db'], projects: [] }).layer, 'datos');
    assert.equal(bugLayer({ tags: ['@perf'], projects: [] }).layer, 'rendimiento');
  });
  test('API y dependencias son backend', () => {
    for (const t of ['@api', '@contract', '@events', '@payments'])
      assert.equal(bugLayer({ tags: [t], projects: ['api'] }).layer, 'backend');
  });
  test('una prueba de interfaz que ve un 500 del servidor apunta al backend', () => {
    const r = bugLayer({
      tags: ['@ui'],
      projects: ['ui-chromium'],
      error: 'GET https://x/api/orders respondió 503',
    });
    assert.equal(r.layer, 'backend');
    assert.match(r.reason, /servidor/);
    assert.equal(bugLayer({ tags: ['@ui'], projects: [], error: 'ZodError: invalid_type' }).layer, 'backend');
  });
  test('móvil por tag o proyecto, si no web', () => {
    assert.equal(bugLayer({ tags: ['@native'], projects: [] }).layer, 'app');
    assert.equal(bugLayer({ tags: ['@ui'], projects: ['mobile'] }).layer, 'app');
    assert.equal(bugLayer({ tags: ['@ui'], projects: ['ui-chromium'], error: 'Expected: 1' }).layer, 'web');
  });
});

describe('borradores', () => {
  test('upsert agrega y suma ocurrencias sin duplicar', () => {
    let f = upsertDraft(file(), draft('a'));
    f = upsertDraft(f, draft('a', { createdAt: 'otro', summary: 'nuevo' }));
    assert.equal(f.drafts.length, 1);
    assert.partialDeepStrictEqual(f.drafts[0], {
      occurrences: 2,
      createdAt: '2026-12-01T00:00:00Z',
      summary: 'nuevo',
    });
  });
  test('un borrador aprobado o descartado conserva su estado', () => {
    const f = upsertDraft(
      file(draft('a', { status: 'descartado', summary: 'viejo' })),
      draft('a', { updatedAt: 'u2' }),
    );
    assert.partialDeepStrictEqual(f.drafts[0], { status: 'descartado', summary: 'viejo', updatedAt: 'u2' });
  });
  test('merge con lo publicado respeta aprobados y agrega nuevos', () => {
    const prev = file(draft('a', { status: 'aprobado', jiraKey: 'SCRUM-99' }), draft('b'));
    const next = { generatedAt: 'g2', drafts: [draft('a'), draft('b'), draft('c')] };
    const m = mergeDraftFiles(prev, next);
    assert.deepEqual(
      m.drafts.map((d) => [d.id, d.status, d.occurrences]),
      [
        ['a', 'aprobado', 2],
        ['b', 'borrador', 2],
        ['c', 'borrador', 1],
      ],
    );
    assert.equal(m.generatedAt, 'g2');
    assert.equal(mergeDraftFiles(undefined, next), next);
  });
  test('selectDrafts: ids, todos y desconocidos', () => {
    const f = file(draft('a'), draft('b', { status: 'aprobado' }), draft('c'));
    assert.deepEqual(
      selectDrafts(f, [], true).selected.map((d) => d.id),
      ['a', 'c'],
    );
    const r = selectDrafts(f, ['b', 'c', 'zz'], false);
    assert.deepEqual(
      r.selected.map((d) => d.id),
      ['c'],
    );
    assert.deepEqual(r.unknown, ['zz']);
  });
  test('markdown lista solo pendientes', () => {
    const md = draftsMarkdown(file(draft('a', { summary: 'x | y' }), draft('b', { status: 'aprobado' })));
    assert.match(md, /1 por aprobar/);
    assert.match(md, /x \/ y/);
    assert.doesNotMatch(md, /`b`/);
    assert.match(draftsMarkdown(file()), /Sin borradores/);
  });
});
