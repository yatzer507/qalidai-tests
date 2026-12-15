import path from 'node:path';
import { ROOT } from '../src/config/env';
import { recordScenario, writeResults } from './support/hooks';

/**
 * App nativa con WebdriverIO + Appium + Cucumber. Lee los mismos .feature que Playwright, pero solo los
 * escenarios @native (Playwright los excluye en playwright.config.ts). Los resultados quedan en
 * reports/json/native-<plataforma>/ con el formato de Playwright, así results, Jira y el dashboard no cambian.
 */
export function sharedConfig(platform: string, cloud: boolean): Omit<WebdriverIO.Config, 'capabilities'> {
  // Cuarentena igual que en Playwright: @flaky fuera de los PR, dentro de la regresión nocturna.
  const quarantine = process.env.QA_CUARENTENA === 'incluir' ? '' : ' and not @flaky';
  const extra = process.env.NATIVE_TAGS ? ` and (${process.env.NATIVE_TAGS})` : '';
  return {
    runner: 'local',
    rootDir: ROOT,
    specs: [path.join(ROOT, 'features', '**', '*.feature')],
    maxInstances: 1,
    logLevel: 'warn',
    outputDir: path.join(ROOT, 'reports', 'native', 'logs'),
    waitforTimeout: 15_000,
    // Instalar la app y el servidor UiAutomator2 la primera vez es lento.
    connectionRetryTimeout: 480_000,
    connectionRetryCount: 1,
    framework: 'cucumber',
    cucumberOpts: {
      require: [path.join(ROOT, 'native', 'steps', '**', '*.ts')],
      tags: `@native and not @manual and not @pendiente${quarantine}${extra}`,
      timeout: 180_000,
      failAmbiguousDefinitions: true,
    },
    reporters: [
      'spec',
      [
        'allure',
        {
          outputDir: path.join(ROOT, 'allure-results'),
          useCucumberStepReporter: true,
          disableWebdriverStepsReporting: true,
        },
      ],
    ],
    afterScenario: async (world, result) => {
      await recordScenario(world, result);
    },
    after: () => {
      writeResults(platform, cloud, process.env.WDIO_WORKER_ID ?? '0');
    },
  };
}
