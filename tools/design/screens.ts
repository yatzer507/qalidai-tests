import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { DesignDigest, ScreenSpec } from '../../src/connectors/design';
import { ROOT } from '../lib/rules';

/** Pantallas con diseño de referencia (design/pantallas.json), filtradas por los nombres que se pasen. */
export function screens(only: string[]): ScreenSpec[] {
  const all = (
    JSON.parse(readFileSync(path.join(ROOT, 'design', 'pantallas.json'), 'utf8')) as {
      pantallas: ScreenSpec[];
    }
  ).pantallas;
  const picked = all.filter((s) => !only.length || only.includes(s.pantalla));
  if (only.length && !picked.length)
    throw new Error(`No hay pantallas ${only.join(', ')} en design/pantallas.json`);
  return picked;
}

export const digestFile = (screen: string) => path.join(ROOT, 'design', 'digests', `${screen}.json`);

export function readDigest(screen: string): DesignDigest {
  return JSON.parse(readFileSync(digestFile(screen), 'utf8')) as DesignDigest;
}
