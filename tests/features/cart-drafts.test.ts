import type { CommerceCart } from '@/core/api';
import { cartCount, cartsCount, putCart } from '@/features/cart/cart-api';

/** One draft cart per stall: every stall keeps its own, so a new stall adds a cart, it replaces none. */
const cartAt = (storefrontId: number, quantities: number[]): CommerceCart => ({
  cartId: storefrontId * 10,
  storefrontId,
  storefrontName: `Quán ${storefrontId}`,
  storefrontAddress: null,
  storefrontStatus: 'OPEN',
  subtotal: quantities.reduce((n, q) => n + q * 25_000, 0),
  items: quantities.map((quantity, i) => ({
    cartItemId: storefrontId * 100 + i,
    menuItemId: storefrontId * 100 + i,
    itemName: `Món ${i + 1}`,
    imageUrl: null,
    unitPrice: 25_000,
    availabilityStatus: 'AVAILABLE',
    quantity,
    note: null,
  })),
});

describe('draft carts per stall', () => {
  it('adds a new stall in front and leaves the other stalls alone', () => {
    const a = cartAt(1, [2]);
    const b = cartAt(2, [1]);
    expect(putCart([a], 2, b)).toEqual([b, a]);
  });

  it('replaces a stall in place when its cart changed', () => {
    const a = cartAt(1, [2]);
    const b = cartAt(2, [1]);
    const a2 = cartAt(1, [3]);
    expect(putCart([b, a], 1, a2)).toEqual([b, a2]);
  });

  it('drops a stall when its cart came back null or without dishes', () => {
    const a = cartAt(1, [2]);
    const b = cartAt(2, [1]);
    expect(putCart([b, a], 2, null)).toEqual([a]);
    expect(putCart([b, a], 2, cartAt(2, []))).toEqual([a]);
    expect(putCart([b, a], 1, undefined)).toEqual([b]);
  });

  it('counts the dishes of one cart and of every cart', () => {
    const a = cartAt(1, [2, 1]);
    const b = cartAt(2, [4]);
    expect(cartCount(a)).toBe(3);
    expect(cartCount(null)).toBe(0);
    expect(cartsCount([a, b])).toBe(7);
    expect(cartsCount([])).toBe(0);
    expect(cartsCount(undefined)).toBe(0);
  });
});
