import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { adfToMarkdown } from '../tools/jira/client';
import { toRequirement } from '../tools/jira/parse';
import { interpolate } from '../src/data/loader';
import { EvidenceLog, mask } from '../src/support/evidence';
import { MockDatabase } from '../src/support/mocks/db';
import { MockS3 } from '../src/support/mocks/s3';

describe('datos externos', () => {
  it('usa la variable de entorno si existe y el valor por defecto si no', () => {
    process.env.QA_UNIT_VAR = 'desde-env';
    assert.equal(interpolate('${QA_UNIT_VAR:-x}', 'f'), 'desde-env');
    delete process.env.QA_UNIT_VAR;
    assert.equal(interpolate('${QA_UNIT_VAR:-x}', 'f'), 'x');
  });
  it('falla si falta una variable obligatoria', () => {
    assert.throws(() => interpolate('${QA_UNIT_OBLIGATORIA}', 'users.json'), /QA_UNIT_OBLIGATORIA/);
  });
  it('interpola objetos y listas anidados', () => {
    assert.deepEqual(interpolate({ a: ['${QA_NONE:-1}'] }, 'f'), { a: ['1'] });
  });
});

describe('evidencia', () => {
  it('oculta contraseñas y tokens', () => {
    assert.deepEqual(mask({ username: 'u', password: 'p', nested: { accessToken: 't' } }), {
      username: 'u',
      password: '***',
      nested: { accessToken: '***' },
    });
  });
  it('EvidenceLog enmascara el intercambio con la API', () => {
    const log = new EvidenceLog();
    log.addApi({
      method: 'POST',
      url: '/auth',
      request: { password: 'x' },
      status: 200,
      durationMs: 1,
      response: {},
    });
    assert.deepEqual(log.api[0]?.request, { password: '***' });
  });
  it('la BD simulada inserta, consulta y vuelca las tablas', () => {
    const db = new MockDatabase();
    assert.ok(db.isEmpty());
    db.insert('ordenes', { total: 10 });
    assert.equal(db.select('ordenes', (r) => r.total === 10).length, 1);
    assert.deepEqual(db.snapshot(), { ordenes: [{ total: 10, id: 1 }] });
  });
  it('el S3 simulado guarda el objeto y devuelve su URI', () => {
    const root = mkdtempSync(path.join(tmpdir(), 's3-'));
    const uri = new MockS3('bucket', root).putObject('qa/caso/captura.txt', 'hola');
    assert.equal(uri, 's3://bucket/qa/caso/captura.txt');
    assert.equal(readFileSync(path.join(root, 'bucket', 'qa', 'caso', 'captura.txt'), 'utf8'), 'hola');
    assert.ok(existsSync(root));
  });
});

describe('lectura de historias de Jira', () => {
  it('convierte ADF a markdown', () => {
    const md = adfToMarkdown({
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Historia' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Como cliente' }] },
      ],
    });
    assert.equal(md, '## Historia\n\nComo cliente');
  });
  it('extrae criterios de aceptación y riesgo', () => {
    const req = toRequirement({
      key: 'X-1',
      summary: 'Prueba',
      issueType: 'Historia',
      status: 'Por hacer',
      labels: ['qa-ui'],
      markdown:
        '## Historia\nComo cliente quiero algo.\n\n## Criterios de aceptación\nAC1: primero\nAC2: segundo\n\n## Riesgo\nImpacto: 5\nProbabilidad: 3\n',
    });
    assert.deepEqual(
      req.acceptanceCriteria.map((a) => a.id),
      ['AC1', 'AC2'],
    );
    assert.equal(req.risk.score, 15);
    assert.equal(req.risk.level, 'high');
    assert.deepEqual(req.testTypes, ['ui']);
  });
});
