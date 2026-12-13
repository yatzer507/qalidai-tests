import { expect } from '@playwright/test';
import { Then, When } from './fixtures';

When('ordena el catálogo por {string}', async ({ inventoryPage }, label: string) => {
  await inventoryPage.sortSelect.selectOption({ label });
});

Then(
  'los productos quedan ordenados por {word} {word}',
  async ({ inventoryPage }, criterio: string, sentido: string) => {
    const direction = sentido === 'descendente' ? -1 : 1;
    if (criterio === 'precio') {
      const prices = await inventoryPage.getPrices();
      expect(prices).toEqual([...prices].sort((a, b) => (a - b) * direction));
    } else {
      const names = await inventoryPage.getNames();
      expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'en') * direction));
    }
  },
);
