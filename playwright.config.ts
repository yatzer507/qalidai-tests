import { defineConfig, devices } from '@playwright/test';
import { defineBddConfig } from 'playwright-bdd';
import { env } from './src/config/env';

/**
 * Los .feature son la fuente de verdad de los casos de prueba.
 * bddgen los convierte en pruebas de Playwright en .features-gen/ (no se versiona).
 *
 * - Escenarios @manual: no se generan; se listan en reports/coverage/manual-cases.md para ejecución manual.
 * - Escenarios @perf: los ejecuta k6 (carpeta perf/), no Playwright.
 * Cada proyecto filtra por tag de tipo de prueba, así un mismo .feature puede mezclar UI, a11y y visual.
 */
const testDir = defineBddConfig({
  features: 'features/**/*.feature',
  steps: 'src/steps/**/*.ts',
  language: 'es',
  // @pendiente: casos ya diseñados (fase de diseño) cuyos pasos aún no se implementan; el agente lo quita en la fase de QA.
  // @native: app nativa con WebdriverIO + Appium (native/), no Playwright.
  tags: 'not @manual and not @perf and not @pendiente and not @native',
  missingSteps: 'fail-on-gen',
  // Adjunta en el reporte un prompt listo para que un agente de IA proponga el arreglo
  aiFix: { promptAttachment: true },
});

/**
 * Evidencia por caso: siempre una captura al final (pase o falle) y los logs de consola, red, API y BD
 * (src/steps/fixtures.ts). Video y trace solo si falla, salvo EVIDENCE_LEVEL=completa (auditorías, HU críticas).
 */
const fullEvidence = process.env.EVIDENCE_LEVEL === 'completa';

const desktop = { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } };

export default defineConfig({
  testDir,
  timeout: env.timeouts.test,
  expect: {
    timeout: env.timeouts.expect,
    toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: 'disabled', caret: 'hide' },
  },
  snapshotPathTemplate: 'snapshots/{platform}/{projectName}/{arg}{ext}',
  fullyParallel: true,
  forbidOnly: env.isCI,
  // Cuarentena: los escenarios @flaky (npm run estabilidad) no bloquean los PR; la regresión nocturna los incluye.
  grepInvert: process.env.QA_CUARENTENA === 'incluir' ? undefined : /@flaky\b/,
  retries: env.isCI ? env.retries.ci : env.retries.local,
  workers: env.isCI ? 2 : undefined,
  outputDir: 'test-results',
  reporter: [
    ['list'],
    ['html', { outputFolder: 'reports/html', open: 'never' }],
    ['junit', { outputFile: 'reports/junit/results.xml' }],
    // Lo usan tools/quality/results.ts y el dashboard para la trazabilidad historia -> criterio -> resultado
    ['json', { outputFile: 'reports/json/results.json' }],
    [
      'allure-playwright',
      {
        resultsDir: 'allure-results',
        environmentInfo: { ambiente: env.name, base_url: env.baseUrl, api_url: env.apiBaseUrl },
      },
    ],
  ],
  use: {
    baseURL: env.baseUrl,
    testIdAttribute: 'data-test',
    trace: fullEvidence ? 'on' : 'retain-on-failure',
    screenshot: 'on',
    video: fullEvidence ? 'on' : 'retain-on-failure',
    actionTimeout: env.timeouts.action,
    navigationTimeout: env.timeouts.navigation,
  },
  projects: [
    { name: 'ui-chromium', grep: /@ui\b/, use: desktop },
    { name: 'ui-firefox', grep: /@ui\b/, use: { ...devices['Desktop Firefox'] } },
    { name: 'ui-webkit', grep: /@ui\b/, use: { ...devices['Desktop Safari'] } },
    { name: 'mobile', grep: /@mobile\b/, use: { ...devices['Pixel 7'] } },
    { name: 'a11y', grep: /@a11y\b/, use: desktop },
    { name: 'visual', grep: /@visual\b/, use: desktop },
    { name: 'api', grep: /@api\b/ },
    // Seguridad: API y UI en el mismo proyecto (navegador de escritorio); el análisis pasivo de ZAP va en el CI.
    { name: 'security', grep: /@security\b/, use: desktop },
    // Integración sin navegador: BD, contratos, resiliencia, eventos, correo, pagos, trazas e i18n (SCRUM-68..75).
    // Usan los conectores de src/connectors: en memoria por defecto, reales según config/environments (docs/CONECTORES.md).
    {
      name: 'integracion',
      grep: /@(db|contract|resilience|events|email|payments|observability|i18n)\b/,
    },
    // Prueba semilla de los agentes de Playwright (planner/generator/healer): ver tests/seed.spec.ts
    { name: 'seed', testDir: './tests', testMatch: /seed\.spec\.ts/, use: desktop },
  ],
});
