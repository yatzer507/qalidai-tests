import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  compareSources,
  endpointFindings,
  fromOpenApi,
  fromPostman,
  fromSource,
  normalizeRoute,
} from '../tools/lib/code-api';
import { nextRoute, normalizePath, pageFinding, startState, visit } from '../tools/lib/crawl';
import {
  differences,
  emptyBase,
  lookup,
  mergeKnowledge,
  stable,
  summary,
  type Finding,
} from '../tools/lib/knowledge';

const f = (id: string, data: Record<string, unknown>, origin: Finding['origin'] = 'observado'): Finding => ({
  id,
  kind: 'pantalla',
  origin,
  source: origin === 'documentado' ? 'SCRUM-7 AC1' : 'crawl',
  data,
});

describe('mergeKnowledge', () => {
  test('agrega, confirma y actualiza lo observado', () => {
    let r = mergeKnowledge(emptyBase('t0'), [f('a', { x: 1 })], 't1');
    assert.deepEqual(r.added, ['a']);
    r = mergeKnowledge(r.base, [f('a', { x: 1 })], 't2');
    assert.deepEqual(r.confirmed, ['a']);
    assert.partialDeepStrictEqual(r.base.entries[0], { confirmations: 2, firstSeen: 't1' });
    r = mergeKnowledge(r.base, [f('a', { x: 2 })], 't3');
    assert.deepEqual(r.updated, ['a']);
    assert.partialDeepStrictEqual(r.base.entries[0], { confirmations: 1, lastSeen: 't3' });
  });
  test('lo observado que contradice lo documentado no se aprende: es conflicto', () => {
    const base = mergeKnowledge(emptyBase('t0'), [f('a', { boton: 'Comprar' }, 'documentado')], 't1').base;
    const r = mergeKnowledge(base, [f('a', { boton: 'Pagar' })], 't2');
    assert.equal(r.conflicts.length, 1);
    assert.deepEqual(r.conflicts[0]?.differences, ['boton']);
    assert.deepEqual(r.base.entries[0]?.data, { boton: 'Comprar' });
  });
  test('un nuevo documento sí puede reemplazar a otro documento', () => {
    const base = mergeKnowledge(emptyBase('t0'), [f('a', { v: 1 }, 'documentado')], 't1').base;
    assert.deepEqual(mergeKnowledge(base, [f('a', { v: 2 }, 'diseno')], 't2').updated, ['a']);
  });
  test('stable ignora el orden de claves; differences y lookup', () => {
    assert.equal(stable({ b: 1, a: [1, { d: 2, c: 3 }] }), stable({ a: [1, { c: 3, d: 2 }], b: 1 }));
    assert.deepEqual(differences({ a: 1, b: 2 }, { a: 1, c: 3 }), ['b', 'c']);
    const base = mergeKnowledge(
      emptyBase('t'),
      [f('pantalla:/cart', { t: 'Carrito' }), f('x', { y: 1 })],
      't',
    ).base;
    assert.deepEqual(
      lookup(base, 'CARRITO').map((e) => e.id),
      ['pantalla:/cart'],
    );
    assert.deepEqual(summary(base), { 'pantalla/observado': 2 });
  });
});

describe('crawl', () => {
  const origin = 'https://app.test';
  test('normaliza rutas del mismo origen y excluye', () => {
    assert.equal(normalizePath('/a/?b=2&a=1#x', origin, []), '/a?a=1&b=2');
    assert.equal(normalizePath('https://otra.test/a', origin, []), undefined);
    assert.equal(normalizePath('mailto:x@y.z', origin, []), undefined);
    assert.equal(normalizePath('/logout', origin, ['LOGOUT']), undefined);
    assert.equal(normalizePath('', origin, []), '/');
  });
  test('cola FIFO sin repetidos, respeta el máximo y se reanuda', () => {
    let s = startState('r', '/', 't');
    assert.equal(nextRoute(s, 5), '/');
    s = visit(s, '/', ['/a', '/b', '/a', '/']);
    assert.deepEqual(s.pending, ['/a', '/b']);
    assert.equal(nextRoute(s, 5), '/a');
    s = visit(s, '/a', ['/b', '/c']);
    assert.deepEqual(s.pending, ['/b', '/c']);
    assert.equal(nextRoute(s, 2), undefined);
    const resumed = JSON.parse(JSON.stringify(s)) as typeof s;
    assert.equal(nextRoute(resumed, 5), '/b');
  });
  test('hallazgo de pantalla ordenado y sin espacios de más', () => {
    const p = pageFinding(
      {
        route: '/x',
        title: ' T ',
        headings: ['B', 'A', 'A'],
        buttons: ['  Ir  ya '],
        links: [],
        fields: [''],
        landmarks: ['main'],
      },
      'estandar',
      'crawl',
    );
    assert.equal(p.id, 'pantalla:estandar:/x');
    assert.deepEqual(p.data, {
      title: 'T',
      headings: ['A', 'B'],
      buttons: ['Ir ya'],
      links: [],
      fields: [],
      landmarks: ['main'],
    });
  });
});

describe('code-api', () => {
  test('normaliza parámetros de cualquier framework', () => {
    for (const r of ['/orders/:id/', '/orders/{orderId}', '/orders/<int:id>', '{{base}}/orders/{p}?x=1'])
      assert.equal(normalizeRoute(r), '/orders/{p}');
    assert.equal(normalizeRoute(''), '/');
  });
  test('OpenAPI, Postman y código', () => {
    const doc = { paths: { '/a/{id}': { get: { responses: { '404': {}, '200': {} } }, parameters: {} } } };
    assert.deepEqual(fromOpenApi(doc as never, 'o'), [
      { method: 'GET', path: '/a/{p}', source: 'o', responses: ['200', '404'] },
    ]);
    const pm = {
      item: [
        { request: { method: 'post', url: { raw: '{{u}}/b' } } },
        { item: [{ request: { method: 'GET', url: '/c' } }] },
      ],
    };
    assert.deepEqual(
      fromPostman(pm, 'p').map((e) => `${e.method} ${e.path}`),
      ['POST /b', 'GET /c'],
    );
    const code = [
      "router.get('/x/:id', h)",
      "@Controller('users')\nclass U { @Get(':id') one() {} @Post() add() {} }",
      '@app.delete("/z/{zid}")',
      "'PUT /m/:id': () => 1,",
      "@bp.route('/f', methods=['GET', 'POST'])",
    ].join('\n');
    const got = fromSource(code, 's')
      .map((e) => `${e.method} ${e.path}`)
      .sort((a, b) => a.localeCompare(b));
    assert.deepEqual(got, [
      'DELETE /z/{p}',
      'GET /f',
      'GET /users/{p}',
      'GET /x/{p}',
      'POST /f',
      'POST /users',
      'PUT /m/{p}',
    ]);
  });
  test('compara contrato contra código', () => {
    const d = [
      { method: 'GET', path: '/a', source: 'o' },
      { method: 'GET', path: '/b', source: 'o' },
    ];
    const c = [
      { method: 'GET', path: '/b', source: 's' },
      { method: 'POST', path: '/c', source: 's' },
    ];
    assert.deepEqual(compareSources(d, c), { undocumented: ['POST /c'], unimplemented: ['GET /a'] });
    const ids = endpointFindings(d, [...c, ...c]).map((x) => `${x.origin} ${x.id}`);
    assert.deepEqual(ids, [
      'documentado endpoint:GET /a',
      'documentado endpoint:GET /b',
      'codigo codigo:GET /b',
      'codigo codigo:POST /c',
    ]);
  });
});
