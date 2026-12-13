import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  MAX_EVIDENCE_BYTES,
  type Attachment,
  type ResultsLike,
  evidenceFileName,
  evidenceToPrune,
  planEvidence,
} from '../tools/lib/evidence-publish';

const results = () => ({
  environment: 'qa',
  stories: [
    {
      key: 'SCRUM-6',
      scenarios: [
        {
          name: 'Iniciar sesión',
          runs: [
            {
              project: 'ui-chromium',
              status: 'failed',
              attachments: [
                { name: 'screenshot', contentType: 'image/png', path: '/r/test-results/a/test-failed-1.png' },
                { name: 'video', contentType: 'video/webm', path: '/r/test-results/a/video.webm' },
                { name: 'trace', contentType: 'application/zip', path: '/r/test-results/a/trace.zip' },
                { name: 'falta', contentType: 'text/plain', path: '/r/no-existe.log' },
                { name: 'en-linea', contentType: 'text/plain' },
              ],
            },
          ],
        },
      ],
    },
  ],
});

/** Adjuntos de la primera ejecución del primer escenario. */
const attsOf = (r: ResultsLike): Attachment[] => r.stories[0]?.scenarios[0]?.runs[0]?.attachments ?? [];

describe('evidenceFileName', () => {
  test('usa la extensión de la ruta y limpia acentos y espacios', () => {
    assert.equal(
      evidenceFileName(3, 'ui-firefox', {
        name: 'red de la página',
        contentType: 'text/plain',
        path: '/x/2-red.log',
      }),
      '3-ui-firefox-red_de_la_pagina.log',
    );
  });
  test('sin extensión en la ruta usa el tipo de contenido', () => {
    assert.equal(
      evidenceFileName(1, 'api', { name: 'trace', contentType: 'application/zip', path: '/x/t' }),
      '1-api-trace.zip',
    );
  });
  test('no repite la extensión y nunca empieza con punto', () => {
    assert.equal(
      evidenceFileName(1, 'p', { name: '.consola.log', contentType: 'text/plain', path: '/a.log' }),
      '1-p-consola.log',
    );
  });
  test('tipo desconocido sin ruta: .bin', () => {
    assert.equal(evidenceFileName(2, '', { name: '', contentType: 'x/y' }), '2-run-adjunto.bin');
  });
});

describe('planEvidence', () => {
  const sizes: Record<string, number> = {
    '/r/test-results/a/test-failed-1.png': 1000,
    '/r/test-results/a/video.webm': 2000,
    '/r/test-results/a/trace.zip': MAX_EVIDENCE_BYTES + 1,
  };
  const plan = planEvidence(results(), '42', (p) => sizes[p]);
  const atts = attsOf(plan.results);

  test('copia solo los archivos que existen y no superan el límite', () => {
    assert.deepEqual(plan.copies, [
      {
        from: '/r/test-results/a/test-failed-1.png',
        to: 'qa/runs/42/evidencias/1-ui-chromium-screenshot.png',
      },
      { from: '/r/test-results/a/video.webm', to: 'qa/runs/42/evidencias/2-ui-chromium-video.webm' },
    ]);
  });
  test('los publicados llevan url y tamaño; ninguno conserva la ruta del runner', () => {
    const [first] = atts;
    assert.ok(first);
    assert.equal(first.url, 'qa/runs/42/evidencias/1-ui-chromium-screenshot.png');
    assert.equal(first.bytes, 1000);
    assert.ok(atts.every((a) => !('path' in a)));
  });
  test('valor límite: el que pesa más del máximo no se publica', () => {
    assert.equal(atts[2]?.url, undefined);
    assert.equal(atts[2]?.name, 'trace');
  });
  test('justo en el máximo sí se publica', () => {
    const p = planEvidence(results(), '1', () => MAX_EVIDENCE_BYTES);
    assert.equal(p.copies.length, 4);
  });
  test('no modifica el objeto original', () => {
    const original = results();
    planEvidence(original, '1', () => 1);
    assert.ok(attsOf(original)[0]?.path);
  });
  test('sin adjuntos queda una lista vacía', () => {
    const p = planEvidence(
      { stories: [{ scenarios: [{ runs: [{ project: 'k6', status: 'passed' }] }] }] },
      '1',
      () => 1,
    );
    assert.deepEqual(attsOf(p.results), []);
    assert.equal(p.copies.length, 0);
  });
});

describe('evidenceToPrune', () => {
  test('conserva las N más nuevas del historial', () => {
    assert.deepEqual(evidenceToPrune(['5', '4', '3', '2', '1'], ['1', '2', '3', '4', '5'], 3), ['1', '2']);
  });
  test('borra carpetas que ya no están en el historial', () => {
    assert.deepEqual(evidenceToPrune(['9'], ['9', 'local-1'], 10), ['local-1']);
  });
  test('valor límite: keep 0 borra todo', () => {
    assert.deepEqual(evidenceToPrune(['2', '1'], ['2', '1'], 0), ['1', '2']);
  });
});
