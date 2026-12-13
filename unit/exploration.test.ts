import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { countByKind, parseSession } from '../tools/lib/exploration';

const nota = `# Sesión 1 SCRUM-11

- **Carta:** Explorar el detalle de producto con móvil para descubrir problemas de navegación
- Duración: 30 min

## Hallazgos

- Bug: el botón volver pierde el orden del catálogo
- **Pregunta**: ¿el precio debe mostrar impuestos?
- Idea: probar con nombres de producto largos
- nota suelta que no es hallazgo

## Notas

- Bug: esto ya no cuenta
`;

describe('parseSession', () => {
  test('lee la carta y la duración', () => {
    const s = parseSession(nota);
    assert.equal(
      s.charter,
      'Explorar el detalle de producto con móvil para descubrir problemas de navegación',
    );
    assert.equal(s.duration, '30 min');
  });
  test('solo cuenta las viñetas tipificadas de la sección Hallazgos', () => {
    const s = parseSession(nota);
    assert.deepEqual(
      s.findings.map((f) => f.kind),
      ['bug', 'pregunta', 'idea'],
    );
    assert.equal(s.findings[0]?.text, 'el botón volver pierde el orden del catálogo');
  });
  test('una nota sin hallazgos devuelve lista vacía', () => {
    assert.deepEqual(parseSession('Carta: algo').findings, []);
  });
});

describe('countByKind', () => {
  test('cuenta por tipo', () => {
    assert.deepEqual(countByKind(parseSession(nota).findings), { bug: 1, pregunta: 1, idea: 1 });
  });
});
