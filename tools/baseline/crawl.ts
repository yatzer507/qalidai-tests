import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium, type Page } from '@playwright/test';
import { env } from '../../src/config/env';
import { data } from '../../src/data';
import { LoginPage } from '../../src/pages/LoginPage';
import {
  nextRoute,
  normalizePath,
  pageFinding,
  startState,
  visit,
  type CrawlState,
  type PageSnapshot,
} from '../lib/crawl';
import type { Finding } from '../lib/knowledge';
import { ROOT } from '../lib/rules';

/**
 * Recorre las pantallas de la app por rol para construir la línea base (skill qa-baseline-crawl).
 *
 *   npm run baseline:crawl -- --rol estandar        un rol (config/linea-base.json → crawl.roles)
 *   npm run baseline:crawl -- --rol estandar --reanudar   sigue donde quedó (reports/conocimiento/crawl-estado-<rol>.json)
 *
 * Escribe reports/conocimiento/crawl-<rol>.json (hallazgos "observado") y una captura por pantalla como evidencia.
 * Después: npm run conocimiento:actualizar. Solo lee: no envía formularios ni pulsa botones.
 */
interface RoleConfig {
  usuario?: string;
  rutasExtra?: string[];
}
interface CrawlConfig {
  inicio: string;
  maxPaginas: number;
  excluir: string[];
  roles: Record<string, RoleConfig>;
}

const args = process.argv.slice(2);
const role = args[args.indexOf('--rol') + 1];
const cfg = (
  JSON.parse(readFileSync(path.join(ROOT, 'config', 'linea-base.json'), 'utf8')) as { crawl: CrawlConfig }
).crawl;
if (!args.includes('--rol') || !role || !cfg.roles[role])
  throw new Error(`Uso: --rol <${Object.keys(cfg.roles).join('|')}>`);
const roleCfg = cfg.roles[role] ?? {};

const outDir = path.join(ROOT, 'reports', 'conocimiento');
const stateFile = path.join(outDir, `crawl-estado-${role}.json`);
const findingsFile = path.join(outDir, `crawl-${role}.json`);
const shotsDir = path.join(outDir, 'capturas', role);
mkdirSync(shotsDir, { recursive: true });

const now = new Date().toISOString();
const resume = args.includes('--reanudar') && existsSync(stateFile);
let state: CrawlState = resume
  ? (JSON.parse(readFileSync(stateFile, 'utf8')) as CrawlState)
  : startState(role, cfg.inicio, now);
const findings: Finding[] =
  resume && existsSync(findingsFile)
    ? (JSON.parse(readFileSync(findingsFile, 'utf8')) as { findings: Finding[] }).findings
    : [];
if (!resume)
  for (const extra of roleCfg.rutasExtra ?? [])
    state = { ...state, pending: [...new Set([...state.pending, extra])] };

async function names(page: Page, role: 'button' | 'link' | 'heading' | 'textbox'): Promise<string[]> {
  return page
    .getByRole(role)
    .evaluateAll((els) =>
      els.map(
        (el) =>
          el.getAttribute('aria-label') ?? el.getAttribute('placeholder') ?? (el as HTMLElement).innerText,
      ),
    );
}

async function snapshot(page: Page, route: string): Promise<{ snap: PageSnapshot; hrefs: string[] }> {
  const landmarks: string[] = [];
  for (const lm of ['banner', 'navigation', 'main', 'contentinfo', 'complementary'] as const)
    if ((await page.getByRole(lm).count()) > 0) landmarks.push(lm);
  const hrefs = await page
    .getByRole('link')
    .evaluateAll((els) => els.map((el) => el.getAttribute('href') ?? '').filter(Boolean));
  return {
    snap: {
      route,
      title: await page.title(),
      headings: await names(page, 'heading'),
      buttons: await names(page, 'button'),
      links: await names(page, 'link'),
      fields: await names(page, 'textbox'),
      landmarks,
    },
    hrefs,
  };
}

const save = () => {
  writeFileSync(stateFile, `${JSON.stringify(state, null, 2)}\n`);
  writeFileSync(findingsFile, `${JSON.stringify({ origin: 'observado', role, findings }, null, 2)}\n`);
};

const browser = await chromium.launch();
const context = await browser.newContext({ baseURL: env.baseUrl });
const page = await context.newPage();
try {
  if (roleCfg.usuario) {
    const user = data.user(roleCfg.usuario);
    await page.goto(cfg.inicio);
    await new LoginPage(page).login(user.username, user.password);
    await page.waitForLoadState();
  }
  for (let route = nextRoute(state, cfg.maxPaginas); route; route = nextRoute(state, cfg.maxPaginas)) {
    const response = await page.goto(route);
    const landed = normalizePath(page.url(), env.baseUrl, []) ?? route;
    const { snap, hrefs } = await snapshot(page, landed);
    const shot = path.join(shotsDir, `${landed.replace(/\W+/g, '_') || 'inicio'}.png`);
    await page.screenshot({ path: shot, fullPage: true });
    const finding = pageFinding(snap, role, `baseline:crawl ${env.name} ${now.slice(0, 10)}`);
    finding.data.status = response?.status() ?? 0;
    finding.data.evidence = path.relative(ROOT, shot);
    if (!findings.some((f) => f.id === finding.id)) findings.push(finding);
    const links = hrefs
      .map((h) => normalizePath(h, env.baseUrl, cfg.excluir))
      .filter((l): l is string => Boolean(l));
    // Si la app redirige (p. ej. sin sesión vuelve al inicio) se registra la ruta pedida como visitada.
    state = visit(state, route, links);
    save();
    console.log(
      `[${role}] ${route}${landed === route ? '' : ` → ${landed}`} (${String(links.length)} enlaces)`,
    );
  }
} finally {
  save();
  await browser.close();
}
console.log(
  `Recorrido de ${role}: ${String(state.visited.length)} pantalla(s), ${String(state.pending.length)} en cola. ` +
    'Sigue con npm run conocimiento:actualizar.',
);
