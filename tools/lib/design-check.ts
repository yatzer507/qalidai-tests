import type { DesignComponent, DesignDigest, DesignTypography } from '../../src/connectors/design';

/**
 * Compara la pantalla real con el digest de diseño en sus tres capas (skl-dsn-design-conformance). Lógica pura: la captura de lo
 * observado la hace tools/design/check.ts con Playwright.
 */
export interface ObservedScreen {
  texts: string[];
  colors: string[];
  typography: DesignTypography[];
  components: DesignComponent[];
}

export type DesignLayer = 'contenido' | 'tokens' | 'estructura';
export interface DesignMismatch {
  layer: DesignLayer;
  kind:
    'texto-faltante' | 'color-fuera-de-paleta' | 'tipografia-fuera' | 'tamano-fuera' | 'componente-faltante';
  expected: string;
  observed?: string;
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

/** rgb(…)/rgba(…)/#abc/#aabbcc → #aabbcc; undefined si es transparente o no se entiende. */
export function cssColorToHex(value: string): string | undefined {
  const v = value.trim().toLowerCase();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(v);
  if (short)
    return `#${short
      .slice(1)
      .map((c) => c + c)
      .join('')}`;
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  const rgb = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(v);
  if (!rgb || rgb[4] === '0') return undefined;
  return `#${rgb
    .slice(1, 4)
    .map((n) => Number(n).toString(16).padStart(2, '0'))
    .join('')}`;
}

const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Distancia euclídea en RGB (0 a ~441). Por debajo de la tolerancia se considera el mismo color. */
export function colorDistance(a: string, b: string): number {
  const [x, y] = [rgbOf(a), rgbOf(b)];
  return Math.sqrt(x.reduce((acc, v, i) => acc + (v - (y[i] ?? 0)) ** 2, 0));
}

/** Primera familia de una pila CSS ("Inter", sans-serif → inter). */
export const primaryFamily = (stack: string) => norm(stack.split(',')[0]?.replace(/["']/g, '') ?? '');

export function compareScreen(digest: DesignDigest, seen: ObservedScreen, tolerance = 12): DesignMismatch[] {
  const out: DesignMismatch[] = [];
  const visible = norm(seen.texts.join(' \n '));
  for (const t of digest.layers.content.texts)
    if (!visible.includes(norm(t))) out.push({ layer: 'contenido', kind: 'texto-faltante', expected: t });

  const palette = digest.layers.tokens.colors;
  const offPalette = [...new Set(seen.colors)].filter(
    (c) => palette.length && !palette.some((p) => colorDistance(p, c) <= tolerance),
  );
  for (const c of offPalette)
    out.push({ layer: 'tokens', kind: 'color-fuera-de-paleta', expected: palette.join(' '), observed: c });

  const families = new Set(digest.layers.tokens.typography.map((t) => primaryFamily(t.family)));
  const sizes = digest.layers.tokens.typography.map((t) => t.size);
  for (const fam of new Set(seen.typography.map((t) => primaryFamily(t.family))))
    if (families.size && !families.has(fam))
      out.push({
        layer: 'tokens',
        kind: 'tipografia-fuera',
        expected: [...families].join(', '),
        observed: fam,
      });
  for (const size of new Set(seen.typography.map((t) => t.size)))
    if (sizes.length && !sizes.some((s) => Math.abs(s - size) <= 1))
      out.push({
        layer: 'tokens',
        kind: 'tamano-fuera',
        expected: [...new Set(sizes)].join(', '),
        observed: `${String(size)}px`,
      });

  for (const c of digest.layers.structure.components) {
    const found = seen.components.some((s) => s.type === c.type && norm(s.name).includes(norm(c.name)));
    if (!found)
      out.push({ layer: 'estructura', kind: 'componente-faltante', expected: `${c.type} "${c.name}"` });
  }
  return out;
}
