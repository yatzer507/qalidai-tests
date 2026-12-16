import { readFileSync } from 'node:fs';
import path from 'node:path';
import { driverOf } from './index';
import { httpJson, required, trimSlash } from './real/support';

/**
 * Conector de diseño (Figma). Convierte un frame en un digest de texto en tres capas, para que las sesiones
 * siguientes comparen la pantalla real sin mirar imágenes:
 *   contenido   textos visibles del frame
 *   tokens      colores (hex) y tipografías (familia, tamaño, peso)
 *   estructura  componentes con nombre (botones, campos, enlaces) en orden de lectura
 *
 * Driver memory (por defecto): lee un JSON con la forma de la API de Figma desde design/mock/ (sin cuenta ni red).
 * Driver figma: GET {FIGMA_API_URL}/v1/files/{FIGMA_FILE_KEY}/nodes?ids={nodo} con FIGMA_TOKEN (solo lectura).
 */
export interface DesignTypography {
  family: string;
  size: number;
  weight: number;
}
export interface DesignComponent {
  type: 'boton' | 'campo' | 'enlace' | 'titulo' | 'imagen' | 'otro';
  name: string;
}
export interface DesignDigest {
  screen: string;
  route: string;
  role?: string;
  source: string;
  layers: {
    content: { texts: string[] };
    tokens: { colors: string[]; typography: DesignTypography[] };
    structure: { components: DesignComponent[] };
  };
}

export interface ScreenSpec {
  pantalla: string;
  ruta: string;
  rol?: string;
  figma: { nodo: string };
  mock: string;
}

/** Nodo de la API de Figma (solo los campos que usamos). */
export interface FigmaNode {
  type: string;
  name: string;
  visible?: boolean;
  characters?: string;
  fills?: { type: string; visible?: boolean; color?: { r: number; g: number; b: number } }[];
  style?: { fontFamily?: string; fontSize?: number; fontWeight?: number };
  children?: FigmaNode[];
}

const channel = (v: number) =>
  Math.round(Math.max(0, Math.min(1, v)) * 255)
    .toString(16)
    .padStart(2, '0');
export const toHex = (c: { r: number; g: number; b: number }) =>
  `#${channel(c.r)}${channel(c.g)}${channel(c.b)}`;

/** Tipo de componente por el nombre de la capa o instancia (convención: "Button/Primary", "Input/Usuario"…). */
export function componentType(name: string): DesignComponent['type'] {
  const n = name.toLowerCase();
  if (/\b(?:button|boton|botón|btn|cta)\b/.test(n)) return 'boton';
  if (/\b(?:input|campo|field|textbox|select)\b/.test(n)) return 'campo';
  if (/\b(?:link|enlace)\b/.test(n)) return 'enlace';
  if (/\b(?:heading|titulo|título|title|h[1-6])\b/.test(n)) return 'titulo';
  if (/\b(?:image|imagen|img|icon|icono|logo)\b/.test(n)) return 'imagen';
  return 'otro';
}

/** Nombre visible de un componente: el texto que contiene o, si no tiene, la parte final del nombre de la capa. */
function componentLabel(node: FigmaNode): string {
  const text = collect(node, (n) => (n.type === 'TEXT' && n.characters ? [n.characters] : [])).join(' ');
  const last = node.name.split('/').pop() ?? node.name;
  return (text !== '' ? text : last).trim();
}

function collect<T>(node: FigmaNode, pick: (n: FigmaNode) => T[]): T[] {
  if (node.visible === false) return [];
  return [...pick(node), ...(node.children ?? []).flatMap((c) => collect(c, pick))];
}

const uniq = <T>(xs: T[], key: (x: T) => string) => [...new Map(xs.map((x) => [key(x), x])).values()];

export function figmaToDigest(
  frame: FigmaNode,
  spec: Omit<ScreenSpec, 'mock' | 'figma'>,
  source: string,
): DesignDigest {
  const texts = collect(frame, (n) =>
    n.type === 'TEXT' && n.characters?.trim() ? [n.characters.trim()] : [],
  );
  const colors = collect(frame, (n) =>
    (n.fills ?? []).flatMap((f) =>
      f.type === 'SOLID' && f.visible !== false && f.color ? [toHex(f.color)] : [],
    ),
  );
  const typography = collect(frame, (n) =>
    n.type === 'TEXT' && n.style?.fontFamily
      ? [{ family: n.style.fontFamily, size: n.style.fontSize ?? 0, weight: n.style.fontWeight ?? 400 }]
      : [],
  );
  const components = collect(frame, (n) =>
    ['INSTANCE', 'COMPONENT'].includes(n.type)
      ? [{ type: componentType(n.name), name: componentLabel(n) }]
      : [],
  ).filter((c) => c.type !== 'otro');
  return {
    screen: spec.pantalla,
    route: spec.ruta,
    ...(spec.rol ? { role: spec.rol } : {}),
    source,
    layers: {
      content: { texts: uniq(texts, (t) => t) },
      tokens: {
        colors: uniq(colors, (c) => c).sort((a, b) => a.localeCompare(b)),
        typography: uniq(typography, (t) => `${t.family}|${String(t.size)}|${String(t.weight)}`),
      },
      structure: { components: uniq(components, (c) => `${c.type}|${c.name}`) },
    },
  };
}

export interface DesignConnector {
  readonly driver: string;
  frame(spec: ScreenSpec): Promise<{ frame: FigmaNode; source: string }>;
}

class MemoryDesign implements DesignConnector {
  readonly driver = 'memory';
  constructor(private readonly root: string) {}
  frame(spec: ScreenSpec) {
    const doc = JSON.parse(readFileSync(path.join(this.root, spec.mock), 'utf8')) as { document: FigmaNode };
    return Promise.resolve({ frame: doc.document, source: `mock ${spec.mock}` });
  }
}

class FigmaDesign implements DesignConnector {
  readonly driver = 'figma';
  private readonly base = trimSlash(required('FIGMA_API_URL', 'figma'));
  private readonly token = required('FIGMA_TOKEN', 'figma');
  private readonly file = required('FIGMA_FILE_KEY', 'figma');
  async frame(spec: ScreenSpec) {
    const res = await httpJson<{ nodes: Record<string, { document: FigmaNode } | null> }>(
      `${this.base}/v1/files/${this.file}/nodes?ids=${encodeURIComponent(spec.figma.nodo)}`,
      { headers: { 'X-Figma-Token': this.token } },
    );
    const node = res.nodes[spec.figma.nodo];
    if (!node) throw new Error(`Figma no devolvió el nodo ${spec.figma.nodo} de ${spec.pantalla}`);
    return { frame: node.document, source: `figma ${this.file} ${spec.figma.nodo}` };
  }
}

/** Driver activo: QA_CONNECTOR_DESIGN=figma o "design" en config/environments/<ambiente>.json (memory por defecto). */
export function createDesignConnector(root: string): DesignConnector {
  return driverOf('design') === 'figma' ? new FigmaDesign() : new MemoryDesign(root);
}
