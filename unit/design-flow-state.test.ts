import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { componentType, figmaToDigest, toHex, type FigmaNode } from '../src/connectors/design';
import { colorDistance, compareScreen, cssColorToHex, primaryFamily } from '../tools/lib/design-check';
import { buildFlowModel, frontmatter, namingIssues, validateFlow, type FlowConfig } from '../tools/lib/flow';
import { diffState, envChecks, handoffMarkdown, type QaState } from '../tools/lib/qa-state';
import { grepFor, retestTargets } from '../tools/lib/retest';

describe('diseño: Figma → digest', () => {
  const mock = JSON.parse(readFileSync('design/mock/login.figma.json', 'utf8')) as { document: FigmaNode };
  const d = figmaToDigest(mock.document, { pantalla: 'login', ruta: '/' }, 'mock');
  test('tres capas desde el mock de login', () => {
    assert.deepEqual(d.layers.content.texts, [
      'Swag Labs',
      'Login',
      'Accepted usernames are:',
      'Password for all users:',
    ]);
    assert.deepEqual(d.layers.tokens.colors, ['#132322', '#3ddc91', '#eefcf6', '#ffffff']);
    assert.deepEqual(d.layers.structure.components, [
      { type: 'campo', name: 'Username' },
      { type: 'campo', name: 'Password' },
      { type: 'boton', name: 'Login' },
    ]);
    assert.ok(d.layers.tokens.typography.some((t) => t.family === 'DM Mono' && t.size === 24));
    assert.equal(d.role, undefined);
  });
  test('hex y tipo de componente', () => {
    assert.equal(toHex({ r: 1, g: 0, b: 0.5 }), '#ff0080');
    assert.equal(toHex({ r: 2, g: -1, b: 0 }), '#ff0000');
    assert.equal(componentType('Button/Primary'), 'boton');
    assert.equal(componentType('Input/Email'), 'campo');
    assert.equal(componentType('Link/Ayuda'), 'enlace');
    assert.equal(componentType('Heading/H1'), 'titulo');
    assert.equal(componentType('Icon/Cart'), 'imagen');
    assert.equal(componentType('Card'), 'otro');
  });
  test('compara la pantalla en contenido, tokens y estructura', () => {
    const ok = compareScreen(d, {
      texts: ['Swag Labs\nLogin\nAccepted usernames are:\nPassword for all users:'],
      colors: ['#132322', '#3edd92'],
      typography: [{ family: '"DM Sans", sans-serif', size: 16, weight: 500 }],
      components: [
        { type: 'campo', name: 'Username' },
        { type: 'campo', name: 'Password' },
        { type: 'boton', name: 'Login' },
      ],
    });
    assert.deepEqual(ok, []);
    const bad = compareScreen(d, {
      texts: ['Swag Labs'],
      colors: ['#ff0000'],
      typography: [{ family: 'Arial', size: 30, weight: 400 }],
      components: [{ type: 'boton', name: 'Entrar' }],
    });
    const kinds = bad.map((m) => m.kind);
    assert.ok(kinds.includes('texto-faltante'));
    assert.ok(kinds.includes('color-fuera-de-paleta'));
    assert.ok(kinds.includes('tipografia-fuera'));
    assert.ok(kinds.includes('tamano-fuera'));
    assert.equal(kinds.filter((k) => k === 'componente-faltante').length, 3);
  });
  test('colores CSS', () => {
    assert.equal(cssColorToHex('rgb(61, 220, 145)'), '#3ddc91');
    assert.equal(cssColorToHex('rgba(0, 0, 0, 0)'), undefined);
    assert.equal(cssColorToHex('#ABC'), '#aabbcc');
    assert.equal(cssColorToHex('red'), undefined);
    assert.equal(colorDistance('#000000', '#000000'), 0);
    assert.ok(colorDistance('#000000', '#ffffff') > 400);
    assert.equal(primaryFamily("'DM Mono', monospace"), 'dm mono');
  });
});

describe('retest', () => {
  test('relaciona bugs con escenarios por etiqueta', () => {
    const compra = { story: 'S-1', name: 'Compra (ok)' };
    const otra = { story: 'S-1', name: 'Otra' };
    const sc = [compra, otra];
    const r = retestTargets(
      [
        { key: 'B-1', labels: ['x', 'L-Compra (ok)'] },
        { key: 'B-2', labels: ['nada'] },
      ],
      sc,
      (s) => `L-${s.name}`,
    );
    assert.deepEqual(r.targets, [{ bug: 'B-1', scenarios: [compra] }]);
    assert.deepEqual(r.orphans, ['B-2']);
    assert.equal(grepFor([compra, compra, otra]), 'Compra \\(ok\\)|Otra');
  });
});

const state = (over: Partial<QaState> = {}): QaState => ({
  version: 1,
  savedAt: 't',
  git: { branch: 'main', commit: 'a1', dirty: 0 },
  environment: 'qa',
  stories: [{ key: 'S-1', status: 'Por hacer', feature: true, pending: true }],
  draftsPending: 0,
  knowledgeEntries: 0,
  designDigests: [],
  next: [],
  notes: [],
  sessions: [],
  ...over,
});

describe('qa-state', () => {
  test('sin cambios no hay diferencias', () => {
    assert.deepEqual(diffState(state(), state()), []);
  });
  test('detecta rama, commit, historias, ejecución y borradores', () => {
    const now = state({
      git: { branch: 'f', commit: 'b2', dirty: 1 },
      environment: 'dev',
      stories: [
        { key: 'S-1', status: 'Control de calidad', feature: true, pending: true },
        { key: 'S-2', status: 'Por hacer', feature: false, pending: false },
      ],
      lastRun: { generatedAt: 'r1', environment: 'qa', counts: {} },
      draftsPending: 2,
    });
    const d = diffState(state(), now).join('\n');
    for (const t of [
      'Rama',
      'Commit',
      'Ambiente',
      'S-1: Por hacer → Control de calidad',
      'Historia nueva: S-2',
      'Ejecución nueva',
      'Bugs en borrador: 0 → 2',
    ])
      assert.ok(d.includes(t), t);
    assert.match(diffState(state({ stories: [] }), state({ stories: [], lastRun: undefined })).join(), /^$/);
    assert.ok(
      diffState(
        state(),
        state({ stories: [{ key: 'S-1', status: 'Por hacer', feature: true, pending: false }] }),
      )[0]?.includes('implementados'),
    );
    assert.ok(diffState(state(), state({ stories: [] }))[0]?.includes('quitada'));
  });
  test('revalida el entorno', () => {
    const ok = envChecks({
      nodeVersion: 'v22.3.0',
      nvmrc: '22',
      hasNodeModules: true,
      hasBrowser: true,
      jiraMissing: [],
      baseUrl: 'u',
    });
    assert.ok(ok.every((c) => c.ok && !c.fix));
    const bad = envChecks({
      nodeVersion: 'v20.1.0',
      nvmrc: '22',
      hasNodeModules: false,
      hasBrowser: false,
      jiraMissing: ['JIRA_EMAIL'],
      reachable: { 'https://a': false },
    });
    assert.equal(bad.filter((c) => !c.ok).length, 6);
    assert.ok(bad.every((c) => c.ok || c.fix));
  });
  test('handoff legible', () => {
    const md = handoffMarkdown(
      state({ next: ['Implementar pasos'], notes: ['ojo'], sessions: [{ at: 't', summary: 'x' }] }),
    );
    assert.match(md, /- \[ \] Implementar pasos/);
    assert.match(md, /diseño \(@pendiente\)/);
    assert.match(md, /## Notas/);
  });
});

describe('flujo', () => {
  const cfg: FlowConfig = {
    titulo: 'T',
    fases: [{ id: 'a', nombre: 'A' }],
    nodos: [
      {
        id: 'uno',
        fase: 'a',
        titulo: 'Uno',
        descripcion: 'd',
        agentes: ['agt-exe-ui-x'],
        skills: ['skl-gov-y'],
        scripts: ['check'],
      },
      {
        id: 'dos',
        fase: 'a',
        titulo: 'Dos',
        descripcion: 'd',
        agentes: ['agt-exe-dev-opc'],
        tipo: 'decision',
      },
    ],
    aristas: [{ de: 'uno', a: 'dos' }],
    reglas: [{ titulo: 'r', detalle: 'd' }],
    opcionales: ['agt-exe-dev-opc'],
    equipo: {
      'agt-exe-ui-x': { tipo: 'agente', rol: 'r' },
      'skl-gov-y': { tipo: 'skill', rol: 'r' },
      'agt-exe-dev-opc': { tipo: 'agente', rol: 'r' },
    },
    capas: [
      { id: 'exe', nombre: 'EXE', lema: 'l' },
      { id: 'gov', nombre: 'GOV', lema: 'l' },
    ],
  };
  const repo = {
    agents: [{ name: 'agt-exe-ui-x', description: 'x', file: '.claude/agents/agt-exe-ui-x.md' }],
    skills: [
      { name: 'skl-gov-y', description: 'y', file: 's' },
      { name: 'k6-docs', description: 'z', file: 'k' },
    ],
    scripts: { check: 'npm run lint', otro: 'x' },
  };
  test('válido: lo opcional que falta es solo aviso', () => {
    const issues = validateFlow(cfg, repo);
    assert.deepEqual(issues, [
      { level: 'aviso', message: 'dos: el agente "agt-exe-dev-opc" no existe todavía (opcional)' },
      { level: 'aviso', message: 'el catálogo nombra a "agt-exe-dev-opc", que no existe todavía (opcional)' },
    ]);
  });
  test('errores: sin lugar, inexistentes, aristas, fases y repetidos', () => {
    const broken: FlowConfig = {
      ...cfg,
      opcionales: [],
      nodos: [...cfg.nodos, { id: 'uno', fase: 'zz', titulo: 'x', descripcion: 'd', scripts: ['nope'] }],
      aristas: [{ de: 'uno', a: 'fantasma' }],
    };
    const msgs = validateFlow(broken, {
      ...repo,
      agents: [...repo.agents, { name: 'suelto', description: '', file: 'f' }],
      skills: [...repo.skills, { name: 'suelta', description: '', file: 'f' }],
    }).map((i) => `${i.level} ${i.message}`);
    for (const t of [
      'fase desconocida',
      '"agt-exe-dev-opc" no existe',
      '"nope" no existe',
      'fantasma',
      'suelto',
      'suelta',
      'no está en el catálogo',
      'debe empezar por',
      'repetido',
    ])
      assert.ok(
        msgs.some((m) => m.includes(t) && m.startsWith('error')),
        t,
      );
  });
  test('convención <tipo>-<capa>-<función>', () => {
    const layers = new Set(['exe', 'gov']);
    assert.deepEqual(namingIssues('agt-exe-ui-planner', 'agente', layers), []);
    assert.deepEqual(namingIssues('skl-gov-ship', 'skill', layers), []);
    assert.match(namingIssues('skl-gov-ship', 'agente', layers).join(), /debe empezar por "agt-"/);
    assert.match(namingIssues('agt-zzz-algo', 'agente', layers).join(), /capa "zzz" no está declarada/);
    assert.match(namingIssues('agt-exe', 'agente', layers).join(), /kebab-case/);
    assert.match(namingIssues('agt-exe-Mayus', 'agente', layers).join(), /kebab-case/);
  });
  test('el catálogo no nombra fantasmas ni ids fuera de la convención', () => {
    const bad: FlowConfig = {
      ...cfg,
      opcionales: [],
      equipo: {
        ...cfg.equipo,
        'agt-exe-ui-fantasma': { tipo: 'agente', rol: 'r' },
        brujo: { tipo: 'agente', rol: 'r' },
      },
    };
    const msgs = validateFlow(bad, repo).map((i) => `${i.level} ${i.message}`);
    assert.ok(msgs.includes('error el catálogo nombra a "agt-exe-ui-fantasma", que no existe'));
    assert.ok(msgs.some((m) => m.includes('brujo: un agente debe empezar por')));
  });
  test('modelo con solo lo usado y totales', () => {
    const m = buildFlowModel(cfg, repo, { generatedAt: 'g' });
    assert.deepEqual(m.scripts, { check: 'npm run lint' });
    assert.deepEqual(m.stats, { pasos: 1, agentes: 1, skills: 1, scripts: 1, reglas: 1 });
    assert.equal(m.skills.length, 1);
  });
  test('frontmatter simple', () => {
    assert.deepEqual(frontmatter('---\nname: a\ndescription: "b: c"\nmodel: sonnet\n---\n# x'), {
      name: 'a',
      description: 'b: c',
      model: 'sonnet',
    });
    assert.deepEqual(frontmatter('# sin'), {});
  });
});
