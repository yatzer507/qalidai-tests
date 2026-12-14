import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { diffSpecs, hasBreaking } from '../../src/support/contract-diff';

/**
 * Compara dos versiones de una especificación OpenAPI y falla si hay cambios que rompen a los consumidores.
 *   npm run contrato:diff -- --base /tmp/base.json --head contracts/openapi/tienda-ref.json
 * En los PR, el CI saca la base de origin/main. Para la API real: QA_OPENAPI_FILE o la URL publicada por el equipo.
 */
const { values } = parseArgs({
  options: {
    base: { type: 'string' },
    head: { type: 'string', default: 'contracts/openapi/tienda-ref.json' },
  },
});

if (!values.base || !existsSync(values.base)) {
  console.log('Sin especificación base: no hay contra qué comparar (contrato nuevo).');
  process.exit(0);
}

const read = (file: string) => JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
const changes = diffSpecs(read(values.base), read(values.head));
const rows = changes.map((c) => `| ${c.breaking ? 'rompe' : 'compatible'} | ${c.where} | ${c.message} |`);
const report = changes.length
  ? ['## Cambios de contrato', '', '| Tipo | Dónde | Cambio |', '| --- | --- | --- |', ...rows, ''].join('\n')
  : '## Cambios de contrato\n\nSin cambios.\n';
mkdirSync('reports/contracts', { recursive: true });
writeFileSync('reports/contracts/diff.md', report);
console.log(report);
if (hasBreaking(changes)) {
  console.error(
    'El contrato tiene cambios que rompen a los consumidores: versiona la API o acuerda el cambio.',
  );
  process.exit(1);
}
