import { createContext, useContext, useEffect, useMemo, useState } from 'react';

const CartContext = createContext(null);
const STORAGE_KEY = 'maison-rouge-cart-v2'; // v2: prices in SGD
const itemKey = (item) => JSON.stringify([item.id, item.variantId ?? null]);

function loadCart() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
    return saved.map((item) => ({ ...item, cartKey: itemKey(item) }));
  } catch {
    return [];
  }
}

export function CartProvider({ children }) {
  const [items, setItems] = useState(loadCart);
  const [open, setOpen] = useState(false);

  useEffect(() => localStorage.setItem(STORAGE_KEY, JSON.stringify(items)), [items]);

  const value = useMemo(() => {
    const add = (product, qty = 1) => {
      setItems((prev) => {
        const cartKey = itemKey(product);
        const existing = prev.find((i) => i.cartKey === cartKey);
        if (existing) {
          return prev.map((i) => (i.cartKey === cartKey ? { ...i, qty: Math.min(i.qty + qty, product.stock) } : i));
        }
        const { id, name, brand, price, currency, colorHex, color, category, stock, image, curated, variantId } = product;
        return [...prev, { id, name, brand, price, currency, colorHex, color, category, stock, image, curated, variantId, cartKey, qty: Math.min(qty, stock) }];
      });
      setOpen(true);
    };
    const update = (cartKey, qty) =>
      setItems((prev) => (qty <= 0 ? prev.filter((i) => i.cartKey !== cartKey) : prev.map((i) => (i.cartKey === cartKey ? { ...i, qty: Math.min(qty, i.stock) } : i))));
    const remove = (cartKey) => setItems((prev) => prev.filter((i) => i.cartKey !== cartKey));
    const clear = () => setItems([]);
    const count = items.reduce((s, i) => s + i.qty, 0);
    const subtotal = items.reduce((s, i) => s + i.qty * i.price, 0);
    return { items, add, update, remove, clear, count, subtotal, open, setOpen };
  }, [items, open]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export const useCart = () => useContext(CartContext);
