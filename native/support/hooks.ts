import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { driver } from '@wdio/globals';
import type { ITestCaseHookParameter } from '@wdio/cucumber-framework';
import { ROOT } from '../../src/config/env';
import { nativeProject, toPlaywrightJson, type NativeScenarioRun } from '../../src/support/native-results';

/**
 * Evidencia y resultados por escenario nativo, con el mismo formato que Playwright:
 * captura siempre, árbol de la pantalla si falla, y reports/json/<proyecto>/<worker>.json para results/Jira.
 */
const runs: NativeScenarioRun[] = [];
const evidenceDir = path.join(ROOT, 'reports', 'evidencias', 'native');

const slug = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[^\w]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
    .slice(0, 60);

async function saveEvidence(name: string, passed: boolean): Promise<NativeScenarioRun['attachments']> {
  const files: NativeScenarioRun['attachments'] = [];
  try {
    mkdirSync(evidenceDir, { recursive: true });
    const base = path.join(evidenceDir, `${slug(name)}-${String(Date.now())}`);
    writeFileSync(`${base}.png`, Buffer.from(await driver.takeScreenshot(), 'base64'));
    files.push({ name: 'captura', contentType: 'image/png', path: `${base}.png` });
    if (!passed) {
      const source = await driver.getPageSource();
      writeFileSync(`${base}.xml`, source);
      // En el CI el árbol también va al log del job, para reparar selectores sin descargar artefactos.
      if (process.env.CI) console.log(`--- pantalla al fallar ---\n${source.slice(0, 15_000)}`);
      files.push({ name: 'pantalla.xml', contentType: 'application/xml', path: `${base}.xml` });
    }
  } catch (error) {
    // La sesión puede haberse cerrado (app caída): no se tapa el fallo original.
    console.warn(`No se pudo guardar la evidencia: ${String(error)}`);
  }
  return files;
}

const errorText = (error: unknown): string =>
  error instanceof Error ? error.message : typeof error === 'string' ? error : JSON.stringify(error);

export async function recordScenario(
  world: ITestCaseHookParameter,
  result: { passed: boolean; error?: unknown; duration?: number },
): Promise<void> {
  const { pickle, gherkinDocument } = world;
  runs.push({
    name: pickle.name,
    featureFile: path
      .relative(ROOT, pickle.uri.replace(/^file:\/\//, ''))
      .split(path.sep)
      .join('/'),
    feature: gherkinDocument.feature?.name ?? '',
    tags: pickle.tags.map((t) => t.name),
    passed: result.passed,
    durationMs: result.duration ?? 0,
    ...(result.error ? { error: errorText(result.error) } : {}),
    attachments: await saveEvidence(pickle.name, result.passed),
  });
}

export function writeResults(platform: string, cloud: boolean, worker: string): void {
  if (!runs.length) return;
  const project = nativeProject(platform, cloud);
  const dir = path.join(ROOT, 'reports', 'json', project);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    path.join(dir, `results-${worker}.json`),
    `${JSON.stringify(toPlaywrightJson(runs, project), null, 2)}\n`,
  );
}
