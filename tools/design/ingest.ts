import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createDesignConnector, figmaToDigest } from '../../src/connectors/design';
import type { Finding } from '../lib/knowledge';
import { ROOT } from '../lib/rules';
import { digestFile, screens } from './screens';

/**
 * Lee el diseño (Figma o el mock) y lo guarda como digest de texto en tres capas (skill skl-dsn-design-extract):
 *
 *   npm run design:ingest [-- login inventario]
 *
 * design/digests/<pantalla>.json va al repo: las sesiones siguientes comparan sin imágenes ni acceso a Figma.
 * También deja hallazgos "diseno" en reports/conocimiento/diseno.json para la línea base.
 */
const connector = createDesignConnector(ROOT);
const findings: Finding[] = [];
for (const spec of screens(process.argv.slice(2))) {
  const { frame, source } = await connector.frame(spec);
  const digest = figmaToDigest(frame, spec, source);
  mkdirSync(path.dirname(digestFile(spec.pantalla)), { recursive: true });
  writeFileSync(digestFile(spec.pantalla), `${JSON.stringify(digest, null, 2)}\n`);
  findings.push({
    id: `diseno:${spec.pantalla}`,
    kind: 'pantalla',
    origin: 'diseno',
    source,
    ...(spec.rol ? { role: spec.rol } : {}),
    data: { route: spec.ruta, ...digest.layers },
  });
  const l = digest.layers;
  console.log(
    `${spec.pantalla} (${connector.driver}): ${String(l.content.texts.length)} textos, ${String(l.tokens.colors.length)} colores, ` +
      `${String(l.tokens.typography.length)} tipografías, ${String(l.structure.components.length)} componentes`,
  );
}
const out = path.join(ROOT, 'reports', 'conocimiento');
mkdirSync(out, { recursive: true });
writeFileSync(path.join(out, 'diseno.json'), `${JSON.stringify({ origin: 'diseno', findings }, null, 2)}\n`);
