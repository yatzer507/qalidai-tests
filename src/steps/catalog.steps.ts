import { expect } from '@playwright/test';
import { Given, Then, When } from './fixtures';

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

Given('que el cliente ve el catálogo en su orden inicial', async ({ inventoryPage, ctx }) => {
  ctx.catalog = await inventoryPage.getNames();
  expect(ctx.catalog.length).toBeGreaterThan(0);
});

When(
  'cambia el orden del catálogo por {string} y enseguida por {string}',
  async ({ inventoryPage }, primero: string, segundo: string) => {
    await inventoryPage.sortSelect.selectOption({ label: primero });
    await inventoryPage.sortSelect.selectOption({ label: segundo });
  },
);

Then('el catálogo conserva los mismos productos', async ({ inventoryPage, ctx }) => {
  if (!ctx.catalog) throw new Error('Falta el paso "Dado" que guarda el catálogo inicial');
  const ahora = await inventoryPage.getNames();
  const orden = (a: string, b: string) => a.localeCompare(b, 'en');
  expect([...ahora].sort(orden)).toEqual([...ctx.catalog].sort(orden));
});

Then(
  'el primer precio es el {word} y el último el {word} del catálogo',
  async ({ inventoryPage }, primero: string, ultimo: string) => {
    const prices = await inventoryPage.getPrices();
    const extremo = (cual: string) => (cual === 'mínimo' ? Math.min(...prices) : Math.max(...prices));
    expect(prices.at(0)).toBe(extremo(primero));
    expect(prices.at(-1)).toBe(extremo(ultimo));
  },
);
