import { expect } from '@playwright/test';
import { data } from '../data';
import { scanA11y, summarize } from '../support/a11y';
import { Then } from './fixtures';

/**
 * Pasos genéricos reutilizables por cualquier historia.
 * "grupo.alias" apunta a data/<ambiente>/messages.json, así los textos esperados viven fuera del código.
 */
Then('ve el texto {string}', async ({ page }, key: string) => {
  const [group = '', alias = ''] = key.split('.');
  await expect(page.getByText(data.message(group, alias), { exact: false }).first()).toBeVisible();
});

Then(
  'la página no tiene violaciones de accesibilidad críticas ni serias',
  async ({ page, $testInfo, ctx }) => {
    const violations = await scanA11y(page, $testInfo, ctx.a11yTags ? { tags: ctx.a11yTags } : {});
    const blocking = violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
    expect(blocking, summarize(blocking).join('\n')).toEqual([]);
  },
);

Then('la página coincide con la línea base visual {string}', async ({ page }, name: string) => {
  await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true });
});
