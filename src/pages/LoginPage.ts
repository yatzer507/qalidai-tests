import { expect, type Locator, type Page } from '@playwright/test';
import { BasePage } from './BasePage';

export class LoginPage extends BasePage {
  protected readonly path = '/';

  readonly username: Locator;
  readonly password: Locator;
  readonly loginButton: Locator;
  readonly error: Locator;

  constructor(page: Page) {
    super(page);
    this.username = this.byTestId('username');
    this.password = this.byTestId('password');
    this.loginButton = this.byTestId('login-button');
    this.error = this.byTestId('error');
  }

  async login(username: string, password: string): Promise<void> {
    await this.username.fill(username);
    await this.password.fill(password);
    await this.loginButton.click();
  }

  /** Inicio de sesión solo con teclado (SCRUM-76): Tab hasta el usuario, escribe, Tab, escribe y Enter. */
  async loginWithKeyboard(username: string, password: string): Promise<void> {
    await this.page.keyboard.press('Tab');
    await expect(this.username).toBeFocused();
    await this.page.keyboard.type(username);
    await this.page.keyboard.press('Tab');
    await expect(this.password).toBeFocused();
    await this.page.keyboard.type(password);
    await this.page.keyboard.press('Enter');
  }

  /** Recorre el formulario con Tab y devuelve qué campo tuvo el foco en cada paso (data-test). */
  async tabOrder(steps: number): Promise<string[]> {
    const order: string[] = [];
    for (let i = 0; i < steps; i++) {
      await this.page.keyboard.press('Tab');
      order.push(await this.page.evaluate(() => document.activeElement?.getAttribute('data-test') ?? ''));
    }
    return order;
  }

  async expectError(message: string | RegExp): Promise<void> {
    await expect(this.error).toContainText(message);
  }
}
