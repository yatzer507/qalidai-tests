import type { Finding } from './knowledge';

/**
 * Recorrido de pantallas para la línea base (qa-baseline-crawl): un rol a la vez, reanudable. La cola y lo visitado
 * se guardan después de cada página, así una sesión cortada sigue donde quedó.
 */
export interface CrawlState {
  role: string;
  pending: string[];
  visited: string[];
  startedAt: string;
}

/** Ruta normalizada (sin hash, sin barra final, query ordenada) o undefined si es de otro origen o está excluida. */
export function normalizePath(href: string, origin: string, exclude: string[]): string | undefined {
  let url: URL;
  try {
    url = new URL(href, origin);
  } catch {
    return undefined;
  }
  if (url.origin !== new URL(origin).origin) return undefined;
  if (!/^https?:$/.test(url.protocol)) return undefined;
  url.hash = '';
  url.searchParams.sort();
  let pathname = url.pathname;
  while (pathname.length > 1 && pathname.endsWith('/')) pathname = pathname.slice(0, -1);
  const route = `${pathname}${url.search}`;
  const lower = route.toLowerCase();
  return exclude.some((x) => lower.includes(x.toLowerCase())) ? undefined : route;
}

export function startState(role: string, start: string, now: string): CrawlState {
  return { role, pending: [start], visited: [], startedAt: now };
}

/** Siguiente ruta a visitar (FIFO) o undefined si terminó o se alcanzó el máximo. */
export function nextRoute(state: CrawlState, maxPages: number): string | undefined {
  if (state.visited.length >= maxPages) return undefined;
  return state.pending.find((p) => !state.visited.includes(p));
}

/** Marca la ruta como visitada y encola los enlaces nuevos (sin repetir). */
export function visit(state: CrawlState, route: string, links: string[]): CrawlState {
  const visited = [...state.visited, route];
  const known = new Set([...visited, ...state.pending]);
  const fresh = links.filter((l) => !known.has(l) && known.add(l));
  return { ...state, visited, pending: [...state.pending.filter((p) => p !== route), ...fresh] };
}

export interface PageSnapshot {
  route: string;
  title: string;
  headings: string[];
  buttons: string[];
  links: string[];
  fields: string[];
  landmarks: string[];
}

const uniqSorted = (xs: string[]) =>
  [...new Set(xs.map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b),
  );

/**
 * Hallazgo "observado" de una pantalla: lo que un usuario ve y puede usar (nombres accesibles), sin estilos ni
 * contenido variable. Los nombres de enlaces y botones van ordenados para que la comparación no dependa del orden.
 */
export function pageFinding(snap: PageSnapshot, role: string, source: string): Finding {
  return {
    id: `pantalla:${role}:${snap.route}`,
    kind: 'pantalla',
    origin: 'observado',
    source,
    role,
    data: {
      title: snap.title.trim(),
      headings: uniqSorted(snap.headings),
      buttons: uniqSorted(snap.buttons),
      links: uniqSorted(snap.links),
      fields: uniqSorted(snap.fields),
      landmarks: uniqSorted(snap.landmarks),
    },
  };
}
