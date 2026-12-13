import { expect, type Locator, type Page } from '@playwright/test';
import { BasePage } from './BasePage';

export class ProductDetailPage extends BasePage {
  protected readonly path = '/inventory-item.html';

  readonly name: Locator;
  readonly price: Locator;
  readonly description: Locator;
  readonly addButton: Locator;
  readonly removeButton: Locator;
  readonly backButton: Locator;

  constructor(page: Page) {
    super(page);
    this.name = this.byTestId('inventory-item-name');
    this.price = this.byTestId('inventory-item-price');
    this.description = this.byTestId('inventory-item-desc');
    this.addButton = this.byTestId('add-to-cart');
    this.removeButton = this.byTestId('remove');
    this.backButton = this.byTestId('back-to-products');
  }

  /**
   * SauceDemo es una SPA: la URL cambia antes de que se pinte el detalle, y mientras tanto
   * 'inventory-item-name' coincide con las 6 tarjetas del catálogo (violación de strict mode).
   * El botón "Back to products" solo existe en el detalle, así que se espera a que aparezca.
   */
  override async expectLoaded(): Promise<void> {
    await super.expectLoaded();
    await expect(this.backButton).toBeVisible();
  }

  /** Abre el detalle por id (para ids que no existen en el catálogo). */
  async gotoById(id: number): Promise<void> {
    await this.page.goto(`${this.path}?id=${String(id)}`);
  }

  async addToCart(): Promise<void> {
    await this.addButton.click();
  }

  async backToProducts(): Promise<void> {
    await this.backButton.click();
  }

  async expectProduct(productName: string): Promise<void> {
    await this.expectLoaded();
    await expect(this.name).toHaveText(productName);
  }
}
