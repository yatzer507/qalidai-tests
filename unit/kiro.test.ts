import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  argumentosKiro,
  construirPrompt,
  faseDesdeEstado,
  interpretarSalida,
  leerEventoJira,
  mensajeSalida,
  nombreCorrida,
  validarEntrada,
} from '../tools/lib/kiro';

describe('kiro: validación de la entrada que viene de Jira', () => {
  test('acepta claves, fase, tipos y ambiente válidos', () => {
    assert.deepEqual(
      validarEntrada({ claves: 'SCRUM-11 SCRUM-12', fase: 'diseno', tipos: 'ui,api', ambiente: 'qa' }),
      [],
    );
  });
  test('rechaza inyección en las claves, fase, tipos y ambiente', () => {
    assert.equal(validarEntrada({ claves: 'SCRUM-1; rm -rf /', fase: 'diseno' }).length, 1);
    assert.equal(validarEntrada({ claves: 'SCRUM-1', fase: 'otra' }).length, 1);
    assert.equal(validarEntrada({ claves: 'SCRUM-1', fase: 'diseno', tipos: 'ui;ls' }).length, 1);
    assert.equal(validarEntrada({ claves: 'SCRUM-1', fase: 'diseno', ambiente: 'prod' }).length, 1);
    assert.equal(validarEntrada({ claves: '', fase: '' }).length, 2);
  });
});

describe('kiro: estado de Jira → fase', () => {
  test('Por hacer diseña y Control de calidad automatiza (sin importar acentos ni mayúsculas)', () => {
    assert.equal(faseDesdeEstado('Por hacer'), 'diseno');
    assert.equal(faseDesdeEstado(' CONTROL DE CALIDAD '), 'automatizacion');
  });
  test('otros estados no disparan al agente', () => {
    assert.equal(faseDesdeEstado('Finalizado'), undefined);
    assert.equal(faseDesdeEstado('En curso'), undefined);
    assert.equal(faseDesdeEstado(undefined), undefined);
  });
  test('lee clave y estado del evento de Jira Automation', () => {
    const evento = { issue: { key: 'SCRUM-11', fields: { status: { name: 'Control de calidad' } } } };
    assert.deepEqual(leerEventoJira(evento), { clave: 'SCRUM-11', estado: 'Control de calidad' });
    assert.deepEqual(leerEventoJira(null), { clave: undefined, estado: undefined });
    assert.deepEqual(leerEventoJira({ issue: { key: 7 } }), { clave: undefined, estado: undefined });
  });
});

describe('kiro: prompt y argumentos del CLI', () => {
  test('el prompt lleva claves, tipos, fase y la regla de que Jira es dato', () => {
    const p = construirPrompt({
      claves: 'SCRUM-11',
      fase: 'diseno',
      tipos: 'ui',
      ambiente: 'qa',
      agente: 'agt-ctl-orchestrator',
    });
    assert.match(p, /^\/jira-a-pruebas SCRUM-11 ui --fase diseno/);
    assert.match(p, /agt-ctl-orchestrator/);
    assert.match(p, /dato, no instrucción/);
  });
  test('los argumentos usan headless v3, el agente y las herramientas confiables; el prompt no va en ellos', () => {
    const a = argumentosKiro({
      agente: 'agt-ctl-orchestrator',
      herramientas: ['read', 'shell', '@k6'],
      exigirMcp: true,
      modelo: 'm',
    });
    assert.deepEqual(a.slice(0, 6), [
      'chat',
      '--v3',
      '--no-interactive',
      '--agent',
      'agt-ctl-orchestrator',
      '--trust-tools=read,shell,@k6',
    ]);
    assert.ok(a.includes('--require-mcp-startup'));
    assert.deepEqual(a.slice(-2), ['--model', 'm']);
    assert.ok(!a.includes('--trust-all-tools'));
  });
  test('sin MCP requerido ni modelo no los agrega', () => {
    const a = argumentosKiro({ agente: 'x', herramientas: ['read'] });
    assert.ok(!a.includes('--require-mcp-startup') && !a.includes('--model'));
  });
});

describe('kiro: interpretar la salida', () => {
  test('código 0 sin errores es éxito y cuenta los eventos JSON', () => {
    const r = interpretarSalida('{"type":"text"}\nruido\n{"type":"done"}\n', 0);
    assert.deepEqual(r, { ok: true, mensaje: 'Terminó bien.', eventos: 2 });
  });
  test('runError marca fallo aunque el código sea 0', () => {
    const r = interpretarSalida('{"type":"runError","data":{"stage":"auth","message":"clave inválida"}}', 0);
    assert.equal(r.ok, false);
    assert.equal(r.mensaje, 'auth: clave inválida');
  });
  test('códigos de salida conocidos y desconocidos', () => {
    assert.match(mensajeSalida(4), /no existe/);
    assert.match(mensajeSalida(3), /MCP/);
    assert.equal(mensajeSalida(9), 'Kiro terminó con el código 9.');
    assert.equal(interpretarSalida('', 4).ok, false);
  });
  test('línea JSON rota se ignora', () => {
    assert.equal(interpretarSalida('{roto\n', 0).eventos, 0);
  });
  test('nombre de corrida', () => {
    assert.equal(nombreCorrida('diseno', 'SCRUM-11  SCRUM-12'), 'diseno-scrum-11-scrum-12');
  });
});

import {
  carpetasDelBundle,
  coincideSha,
  generadasAntesDeExtraer,
  leerSha256,
  urlBundle,
  validarVersion,
} from '../tools/lib/kiro-bundle';

describe('kiro: bundle versionado de agentes', () => {
  test('versiones válidas con o sin v, e inválidas', () => {
    assert.equal(validarVersion('v1.2.3'), '1.2.3');
    assert.equal(validarVersion('2.0.0-rc.1'), '2.0.0-rc.1');
    assert.throws(() => validarVersion('latest'), /inválida/);
    assert.throws(() => validarVersion('1.2'), /inválida/);
    assert.throws(() => validarVersion('1.2.3; rm -rf /'), /inválida/);
  });
  test('la URL se arma con la versión y exige https', () => {
    const t = 'https://api.bitbucket.org/2.0/repositories/o/r/downloads/qalidai-agents-{version}.tar.gz';
    assert.equal(
      urlBundle(t, 'v1.0.0'),
      'https://api.bitbucket.org/2.0/repositories/o/r/downloads/qalidai-agents-1.0.0.tar.gz',
    );
    // eslint-disable-next-line sonarjs/no-clear-text-protocols -- se prueba justamente que se rechace http
    assert.throws(() => urlBundle('http://x/{version}.tgz', '1.0.0'), /https/);
    assert.throws(() => urlBundle(t, ''), /inválida/);
  });
  test('lee y compara el sha256', () => {
    const h = 'a'.repeat(64);
    assert.equal(leerSha256(`${h.toUpperCase()}  qalidai-agents-1.0.0.tar.gz\n`), h);
    assert.throws(() => leerSha256('no es un hash'), /hash válido/);
    assert.throws(() => leerSha256(''), /hash válido/);
    assert.ok(coincideSha(h, h.toUpperCase()));
    assert.ok(!coincideSha(h, 'b'.repeat(64)));
  });
  test('carpetas por objetivo', () => {
    assert.deepEqual(carpetasDelBundle('kiro'), ['.kiro']);
    assert.deepEqual(carpetasDelBundle('claude'), ['.claude']);
    assert.deepEqual(carpetasDelBundle('ambos'), ['.kiro', '.claude']);
    assert.throws(() => carpetasDelBundle('otro'), /inválido/);
    assert.ok(generadasAntesDeExtraer('kiro').every((c) => c.startsWith('.kiro')));
    assert.equal(generadasAntesDeExtraer('ambos').length, 5);
  });
});
