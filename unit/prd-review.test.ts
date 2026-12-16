import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { jiraCommentDraft, normalize, reviewStory, verdict, type PrdStory } from '../tools/lib/prd-review';

const story = (acs: string[], over: Partial<PrdStory> = {}): PrdStory => ({
  key: 'SCRUM-1',
  summary: 'Historia',
  narrative: 'Como cliente registrado quiero comprar',
  acceptanceCriteria: acs.map((text, i) => ({ id: `AC${String(i + 1)}`, text })),
  testTypes: ['api'],
  ...over,
});

describe('reviewStory', () => {
  test('sin criterios bloquea', () => {
    const f = reviewStory(story([]));
    assert.equal(verdict(f), 'bloqueada');
    assert.equal(f[0]?.kind, 'hueco');
  });
  test('palabras vagas sin tildes ni mayúsculas', () => {
    const f = reviewStory(story(['La búsqueda responde RÁPIDO y muestra un error si falla']));
    const vague = f.find((x) => x.kind === 'ambiguedad');
    assert.ok(vague);
    assert.equal(vague.ac, 'AC1');
    assert.match(vague.evidence, /rapido/);
  });
  test('no confunde palabras que contienen una vaga', () => {
    const f = reviewStory(
      story(['El sistema devuelve 400 si el token es inválido; no permite etcétera de campos? no']),
    );
    assert.equal(f.filter((x) => x.kind === 'ambiguedad').length, 0);
  });
  test('rendimiento sin cifra es no medible; con cifra no', () => {
    assert.ok(
      reviewStory(story(['El tiempo de respuesta es bajo; error 500 si cae'])).some(
        (x) => x.kind === 'medible',
      ),
    );
    assert.ok(
      !reviewStory(story(['El tiempo de respuesta p95 < 800 ms; error si cae'])).some(
        (x) => x.kind === 'medible',
      ),
    );
  });
  test('sin caminos de error ni roles en una API', () => {
    const f = reviewStory(story(['Lista los productos']));
    assert.ok(f.some((x) => x.question.includes('datos inválidos')));
    assert.ok(f.some((x) => x.question.includes('roles')));
    assert.equal(verdict(f), 'con-preguntas');
  });
  test('datos sin límites y duplicados', () => {
    const f = reviewStory(
      story(['El campo nombre se guarda; error si vacío', 'El campo nombre se guarda; error si vacío'], {
        narrative: 'Como usuario con sesión',
      }),
    );
    assert.ok(f.some((x) => x.kind === 'hueco' && x.ac === 'AC1' && x.level === 'menor'));
    assert.ok(f.some((x) => x.kind === 'duplicado' && x.ac === 'AC2'));
  });
  test('criterio con muchas condiciones sugiere dividir', () => {
    const f = reviewStory(story(['a y b y c y d y e; error si falla']));
    assert.ok(f.some((x) => x.kind === 'alcance'));
  });
  test('interfaz sin diseño de referencia', () => {
    const f = reviewStory(story(['Muestra error si la sesión vence'], { testTypes: ['ui'] }));
    assert.ok(f.some((x) => x.question.includes('Figma')));
    const ok = reviewStory(
      story(['Muestra error si la sesión vence'], { testTypes: ['ui'], notes: 'Figma: Login v2' }),
    );
    assert.ok(!ok.some((x) => x.question.includes('Figma')));
  });
  test('ordena por gravedad y el veredicto queda lista sin importantes', () => {
    const f = reviewStory(
      story(['El usuario con sesión ve 404 si el producto no existe'], { testTypes: ['api'] }),
    );
    assert.equal(verdict(f), 'lista');
    assert.equal(normalize('Árbol'), 'arbol');
  });
});

describe('jiraCommentDraft', () => {
  test('numera preguntas con marcador', () => {
    const s = story(['Lista los productos']);
    const c = jiraCommentDraft(s, reviewStory(s), '[qalidai-prd]');
    assert.ok(c.startsWith('[qalidai-prd]'));
    assert.match(c, /^# /m);
  });
  test('sin hallazgos lo dice', () => {
    assert.match(jiraCommentDraft(story(['x']), [], '[m]'), /Sin preguntas/);
  });
});
