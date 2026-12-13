import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  caseLabel,
  pickEvidence,
  priorityFor,
  severityFor,
  splitSteps,
  type EvidenceFile,
} from '../tools/lib/jira-format';

describe('severidad y prioridad de bugs', () => {
  it('riesgo alto en camino crítico es Crítica / Highest', () => {
    assert.equal(severityFor('high', true), 'Crítica');
    assert.equal(priorityFor('Crítica'), 'Highest');
  });
  it('riesgo medio fuera del camino crítico es Media / Medium', () => {
    assert.equal(severityFor('medium', false), 'Media');
    assert.equal(priorityFor(severityFor('medium', false)), 'Medium');
  });
  it('riesgo bajo siempre es Baja', () => {
    assert.equal(severityFor('low', true), 'Baja');
  });
});

describe('caseLabel', () => {
  it('es estable para la misma historia y escenario', () => {
    assert.equal(caseLabel('tc', 'SCRUM-1', 'A'), caseLabel('tc', 'SCRUM-1', 'A'));
  });
  it('cambia si cambia la historia (feature compartido = una subtarea por historia)', () => {
    assert.notEqual(caseLabel('tc', 'SCRUM-1', 'A'), caseLabel('tc', 'SCRUM-2', 'A'));
  });
});

describe('splitSteps', () => {
  it('separa precondiciones, acciones y resultado esperado; Y hereda la sección', () => {
    const out = splitSteps(['Dado que x', 'Y que y', 'Cuando z', 'Entonces a', 'Y b']);
    assert.deepEqual(out, {
      preconditions: ['Dado que x', 'Y que y'],
      actions: ['Cuando z'],
      expected: ['Entonces a', 'Y b'],
    });
  });
});

describe('pickEvidence', () => {
  const file = (
    name: string,
    contentType: string,
    size: number,
    failed: boolean,
    dir = 'r1',
  ): EvidenceFile => ({
    name,
    contentType,
    size,
    failed,
    path: `/tmp/${dir}/${name}`,
  });

  it('prioriza la evidencia de los fallidos y respeta el presupuesto', () => {
    const chosen = pickEvidence(
      [
        file('ok.png', 'image/png', 50, false),
        file('fail.png', 'image/png', 50, true, 'r2'),
        file('trace.zip', 'application/zip', 500, true, 'r2'),
      ],
      120,
    );
    assert.deepEqual(
      chosen.map((f) => f.name),
      ['fail.png', 'ok.png'],
    );
  });

  it('de los casos que pasaron no sube video ni trace', () => {
    const chosen = pickEvidence(
      [file('video.webm', 'video/webm', 10, false), file('trace.zip', 'application/zip', 10, false)],
      1000,
    );
    assert.equal(chosen.length, 0);
  });

  it('de los que pasaron sube una sola captura por carpeta de resultado', () => {
    const chosen = pickEvidence(
      [file('a.png', 'image/png', 1, false), file('b.png', 'image/png', 1, false)],
      1000,
    );
    assert.equal(chosen.length, 1);
  });
});
