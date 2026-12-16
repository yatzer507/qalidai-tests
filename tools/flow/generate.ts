import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { buildFlowModel, frontmatter, type Definition, type FlowConfig, type FlowModel } from '../lib/flow';
import { ROOT } from '../lib/rules';

/** Junta el flujo (config/flujo-qa.json) con lo que hay en el repo y arma el modelo y el HTML autocontenido. */
const ASSETS = path.join(import.meta.dirname, 'assets');

function definitions(dir: string, fileOf: (entry: string) => string | undefined): Definition[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .map(fileOf)
    .filter((f): f is string => Boolean(f && existsSync(f)))
    .map((file) => {
      const fm = frontmatter(readFileSync(file, 'utf8'));
      return {
        name: fm.name ?? path.basename(path.dirname(file)),
        description: fm.description ?? '',
        ...(fm.model ? { model: fm.model } : {}),
        ...(fm.tools ? { tools: fm.tools } : {}),
        file: path.relative(ROOT, file).split(path.sep).join('/'),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

function commit(): string | undefined {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7);
  try {
    // eslint-disable-next-line sonarjs/no-os-command-from-path -- git del sistema, solo lectura
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
  } catch {
    return undefined;
  }
}

export function flowModel(): FlowModel {
  const cfg = JSON.parse(readFileSync(path.join(ROOT, 'config', 'flujo-qa.json'), 'utf8')) as FlowConfig;
  const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
    scripts: Record<string, string>;
  };
  const agents = definitions(path.join(ROOT, '.claude', 'agents'), (f) =>
    f.endsWith('.md') ? path.join(ROOT, '.claude', 'agents', f) : undefined,
  );
  const skills = definitions(path.join(ROOT, '.claude', 'skills'), (d) =>
    path.join(ROOT, '.claude', 'skills', d, 'SKILL.md'),
  );
  return buildFlowModel(
    cfg,
    { agents, skills, scripts: pkg.scripts },
    {
      generatedAt: new Date().toISOString(),
      commit: commit(),
      repo: process.env.GITHUB_REPOSITORY ?? 'yatzer507/qalidai-tests',
    },
  );
}

/** JSON seguro dentro de <script>: sin cierres de etiqueta ni separadores de línea de JS. */
const embed = (value: unknown) =>
  JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');

export function flowHtml(model: FlowModel): string {
  const css = readFileSync(path.join(ASSETS, 'flujo.css'), 'utf8');
  const js = readFileSync(path.join(ASSETS, 'flujo.client.js'), 'utf8');
  return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${model.titulo.replace(/</g, '&lt;')}</title>
    <style>
${css}
    </style>
  </head>
  <body>
    <header class="top">
      <div>
        <h1 id="titulo"></h1>
        <p id="subtitulo"></p>
      </div>
      <div class="stats" id="stats" aria-label="Totales"></div>
    </header>
    <div class="toolbar" role="search">
      <label class="visually-hidden" for="buscar">Buscar paso, agente, skill o script</label>
      <input id="buscar" type="search" placeholder="Buscar paso, agente, skill o script" autocomplete="off" />
      <button type="button" class="chip" data-kind="todo" aria-pressed="true">Todo</button>
      <button type="button" class="chip" data-kind="agentes" aria-pressed="false">Con agentes</button>
      <button type="button" class="chip" data-kind="skills" aria-pressed="false">Con skills</button>
      <button type="button" class="chip" data-kind="scripts" aria-pressed="false">Con scripts</button>
      <button type="button" id="tema">Tema oscuro</button>
    </div>
    <div id="issues" class="issues" role="status"></div>
    <nav class="squads" id="capas" aria-label="Capas de la convención de nombres"></nav>
    <main class="board" id="board"><svg class="edges" aria-hidden="true"></svg></main>
    <div class="rules" id="reglas" aria-label="Reglas duras"></div>
    <footer id="pie"></footer>
    <aside class="drawer" id="drawer" role="dialog" aria-modal="false" aria-labelledby="drawer-title" aria-hidden="true"></aside>
    <script id="flujo-data" type="application/json">${embed(model)}</script>
    <script>
${js}
    </script>
  </body>
</html>
`;
}
