import { expect } from '@playwright/test';
import { data } from '../data';
import { WCAG22_TAGS } from '../support/a11y';
import { Then, When } from './fixtures';

/** Pasos de accesibilidad avanzada (SCRUM-76): teclado, orden de foco y WCAG 2.2 AA. */
When('inicia sesión con el teclado como {string}', async ({ loginPage }, alias: string) => {
  const user = data.user(alias);
  await loginPage.loginWithKeyboard(user.username, user.password);
});

When('recorre el formulario de inicio de sesión con Tab', async ({ loginPage, ctx }) => {
  ctx.focusOrder = await loginPage.tabOrder(3);
});

Then('el foco pasa por usuario, contraseña y botón en ese orden', ({ ctx }) => {
  expect(ctx.focusOrder).toEqual(['username', 'password', 'login-button']);
});

When('reviso la página con las reglas de WCAG 2.2 AA', ({ ctx }) => {
  ctx.a11yTags = WCAG22_TAGS;
});
