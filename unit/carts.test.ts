import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { cartInconsistencies, firstUserWithoutCarts } from '../src/support/carts';

const second = { price: 5.5, quantity: 1, total: 5.5 };
const cart = {
  products: [{ price: 19.99, quantity: 4, total: 79.96 }, second],
  total: 85.46,
  totalProducts: 2,
  totalQuantity: 5,
};

describe('cartInconsistencies', () => {
  test('un carrito consistente no tiene hallazgos', () => {
    assert.deepEqual(cartInconsistencies(cart, 0.01), []);
  });
  test('acepta diferencias de redondeo dentro de la tolerancia', () => {
    assert.deepEqual(cartInconsistencies({ ...cart, total: 85.47 }, 0.01), []);
  });
  test('detecta un total de producto que no es precio x cantidad', () => {
    const bad = { ...cart, products: [{ price: 19.99, quantity: 4, total: 80 }, second] };
    const issues = cartInconsistencies({ ...bad, total: 85.5 }, 0.01);
    assert.equal(issues.length, 1);
    assert.match(issues.join('\n'), /producto 1/);
  });
  test('detecta un total del carrito que no suma', () => {
    assert.match(cartInconsistencies({ ...cart, total: 90 }, 0.01).join('\n'), /total del carrito/);
  });
  test('detecta conteos de productos y unidades erróneos', () => {
    const issues = cartInconsistencies({ ...cart, totalProducts: 3, totalQuantity: 4 }, 0.01);
    assert.equal(issues.length, 2);
  });
  test('un carrito vacío con totales en cero es consistente', () => {
    assert.deepEqual(
      cartInconsistencies({ products: [], total: 0, totalProducts: 0, totalQuantity: 0 }, 0.01),
      [],
    );
  });
});

describe('firstUserWithoutCarts', () => {
  test('devuelve el primer id libre', () => {
    assert.equal(firstUserWithoutCarts([1, 2, 4], 10), 3);
  });
  test('devuelve undefined si todos tienen carrito', () => {
    assert.equal(firstUserWithoutCarts([1, 2, 3], 3), undefined);
  });
  test('valor límite: sin usuarios', () => {
    assert.equal(firstUserWithoutCarts([], 0), undefined);
  });
});
