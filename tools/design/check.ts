import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium, type Page } from '@playwright/test';
import { env } from '../../src/config/env';
import type { DesignComponent, DesignTypography } from '../../src/connectors/design';
import { data } from '../../src/data';
import { LoginPage } from '../../src/pages/LoginPage';
import { compareScreen, cssColorToHex, type ObservedScreen } from '../lib/design-check';
import { addDraft } from '../lib/drafts-io';
import { shortHash } from '../lib/jira-format';
import { ROOT, rules } from '../lib/rules';
import { readDigest, screens } from './screens';

/**
 * Compara cada pantalla real con su digest de diseño (skill skl-dsn-design-conformance):
 *
 *   npm run design:check [-- login]          (antes: npm run design:ingest)
 *   --tolerancia 12                          distancia RGB máxima para considerar dos colores iguales
 *
 * Escribe reports/diseno/<pantalla>.json/.md con captura, y un borrador de bug con capa "diseño" por pantalla que
 * difiere (una persona decide si es bug del producto o si el diseño cambió).
 */
const args = process.argv.slice(2);
const tolIndex = args.indexOf('--tolerancia');
const tolerance = tolIndex >= 0 ? Number(args[tolIndex + 1]) : 12;
const names = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--tolerancia');
const outDir = path.join(ROOT, 'reports', 'diseno');
mkdirSync(outDir, { recursive: true });

const ROLE_TYPE: [Parameters<Page['getByRole']>[0], DesignComponent['type']][] = [
  ['button', 'boton'],
  ['textbox', 'campo'],
  ['link', 'enlace'],
  ['heading', 'titulo'],
];

async function observe(page: Page): Promise<ObservedScreen> {
  const styles = await page.evaluate(() => {
    const out: { color: string; bg: string; family: string; size: number; weight: number }[] = [];
    for (const el of Array.from(document.body.querySelectorAll<HTMLElement>('*'))) {
      const own = Array.from(el.childNodes).some(
        (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim(),
      );
      const box = el.getBoundingClientRect();
      if (!own || box.width === 0 || box.height === 0) continue;
      const cs = getComputedStyle(el);
      out.push({
        color: cs.color,
        bg: cs.backgroundColor,
        family: cs.fontFamily,
        size: parseFloat(cs.fontSize),
        weight: Number(cs.fontWeight),
      });
    }
    return out;
  });
  const components: DesignComponent[] = [];
  for (const [role, type] of ROLE_TYPE) {
    const labels = await page
      .getByRole(role)
      .evaluateAll((els) =>
        els.map(
          (e) =>
            e.getAttribute('aria-label') ?? e.getAttribute('placeholder') ?? (e as HTMLElement).innerText,
        ),
      );
    components.push(...labels.filter(Boolean).map((name) => ({ type, name })));
  }
  const colors = styles
    .flatMap((s) => [cssColorToHex(s.color), cssColorToHex(s.bg)])
    .filter((c): c is string => !!c);
  const typography: DesignTypography[] = styles.map((s) => ({
    family: s.family,
    size: s.size,
    weight: s.weight,
  }));
  return { texts: [await page.locator('body').innerText()], colors, typography, components };
}

const browser = await chromium.launch();
let differing = 0;
try {
  for (const spec of screens(names)) {
    const digest = readDigest(spec.pantalla);
    const context = await browser.newContext({
      baseURL: env.baseUrl,
      viewport: { width: 1280, height: 800 },
    });
    const page = await context.newPage();
    if (spec.rol) {
      const user = data.user(spec.rol);
      await page.goto('/');
      await new LoginPage(page).login(user.username, user.password);
      await page.waitForLoadState();
    }
    await page.goto(spec.ruta);
    const shot = path.join(outDir, `${spec.pantalla}.png`);
    await page.screenshot({ path: shot, fullPage: true });
    const mismatches = compareScreen(digest, await observe(page), tolerance);
    await context.close();
    writeFileSync(
      path.join(outDir, `${spec.pantalla}.json`),
      `${JSON.stringify({ screen: spec.pantalla, route: spec.ruta, source: digest.source, mismatches }, null, 2)}\n`,
    );
    const lines = mismatches.map(
      (m) =>
        `- [${m.layer}] ${m.kind}: esperado ${m.expected}${m.observed ? ` · observado ${m.observed}` : ''}`,
    );
    writeFileSync(
      path.join(outDir, `${spec.pantalla}.md`),
      [
        `## ${spec.pantalla} vs diseño (${digest.source})`,
        '',
        ...(lines.length ? lines : ['Sin diferencias.']),
        '',
      ].join('\n'),
    );
    console.log(`${spec.pantalla}: ${String(mismatches.length)} diferencia(s)`);
    if (!mismatches.length) continue;
    differing++;
    const now = new Date().toISOString();
    const id = `${rules.bugs.label}-${shortHash(`diseno|${spec.pantalla}|${mismatches.map((m) => m.kind + m.expected).join(',')}`)}`;
    addDraft({
      id,
      origin: 'diseno',
      status: 'borrador',
      createdAt: now,
      updatedAt: now,
      story: '-',
      scenario: `Diseño de ${spec.pantalla}`,
      layer: 'diseno',
      layerReason: 'la pantalla real difiere del digest de diseño',
      severity: mismatches.some((m) => m.layer !== 'tokens') ? 'Media' : 'Baja',
      priority: mismatches.some((m) => m.layer !== 'tokens') ? 'Medium' : 'Low',
      summary: `[Diseño] ${spec.pantalla}: ${String(mismatches.length)} diferencia(s) con el diseño`,
      description: [
        'h3. Resumen',
        `La pantalla ${spec.pantalla} (${spec.ruta}) en ${env.name} no coincide con el diseño (${digest.source}).`,
        '*Capa que falla:* diseño',
        'h3. Diferencias',
        ...lines.map((l) => `*${l.slice(1)}`),
        'h3. Evidencia',
        'Adjunta: captura de la pantalla real.',
      ].join('\n'),
      labels: [rules.bugs.label, id, 'capa-diseno', 'origen-diseno'],
      links: [],
      evidence: [{ name: `${spec.pantalla}.png`, path: shot, contentType: 'image/png' }],
      occurrences: 1,
    });
  }
} finally {
  await browser.close();
}
console.log(
  differing
    ? `${String(differing)} pantalla(s) con diferencias: ver reports/bugs/borradores.md`
    : 'Sin diferencias.',
);
