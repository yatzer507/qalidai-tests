import { Given, Then, When } from '@wdio/cucumber-framework';
import { driver, expect } from '@wdio/globals';
import { data } from '../../src/data';
import { FormsScreen, LoginScreen, NativeAlert, TabBar } from '../screens';

/**
 * Pasos de la app nativa (escenarios @native). Lenguaje de negocio: los selectores viven en native/screens y
 * los datos (usuarios, textos, mensajes) en data/<ambiente>/native.json por alias.
 */
Given('que el cliente abre el inicio de sesión de la app', async () => {
  await TabBar.open('Login');
  await LoginScreen.waitForDisplayed();
});

Given('que el cliente abre el registro de la app', async () => {
  await TabBar.open('Login');
  await LoginScreen.waitForDisplayed();
});

When('inicia sesión en la app como {string}', async (alias: string) => {
  await LoginScreen.login(data.nativo.usuario(alias));
});

When('se registra en la app como {string} repitiendo otra clave', async (alias: string) => {
  const user = data.nativo.usuario(alias);
  await LoginScreen.signUp(user, `${user.password}-distinta`);
});

Then('la app confirma con el mensaje {string}', async (alias: string) => {
  const alert = await NativeAlert.text();
  expect(alert.message).toBe(data.nativo.mensaje(alias));
  await NativeAlert.accept();
});

Then('la app muestra la validación {string}', async (alias: string) => {
  await expect(LoginScreen.validation(data.nativo.mensaje(alias))).toBeDisplayed();
});

Given('que el cliente escribe {string} en el formulario de la app', async (alias: string) => {
  await TabBar.open('Forms');
  await FormsScreen.waitForDisplayed();
  await FormsScreen.type(data.nativo.texto(alias));
});

When('la app pasa a segundo plano y vuelve', async () => {
  // Ciclo de vida nativo: el sistema pausa la app y la reanuda.
  await driver.execute('mobile: backgroundApp', { seconds: 3 });
  await FormsScreen.waitForDisplayed();
});

Then('el formulario de la app sigue mostrando {string}', async (alias: string) => {
  await expect(FormsScreen.inputResult).toHaveText(data.nativo.texto(alias));
});
