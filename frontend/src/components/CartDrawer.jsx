import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { money } from '../api.js';
import { useCart } from '../context/CartContext.jsx';
import ProductImage from './ProductImage.jsx';
import { useSettings } from '../context/SettingsContext.jsx';

export default function CartDrawer() {
  const { items, update, remove, subtotal, open, setOpen } = useCart();
  const navigate = useNavigate();
  const { currency } = useSettings();

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setOpen]);

  return (
    <>
      <div className={`overlay ${open ? 'show' : ''}`} onClick={() => setOpen(false)} />
      <aside className={`drawer ${open ? 'open' : ''}`} aria-hidden={!open} aria-label="Shopping cart">
        <div className="drawer-head">
          <h2>Your cart</h2>
          <button className="icon-btn" onClick={() => setOpen(false)} aria-label="Close cart">
            ✕
          </button>
        </div>
        {items.length === 0 ? (
          <p className="empty">Your cart is empty.</p>
        ) : (
          <>
            <ul className="cart-list">
              {items.map((item) => (
                <li key={item.cartKey} className="cart-item">
                  <div className="thumb">
                    <ProductImage product={item} />
                  </div>
                  <div className="cart-info">
                    {item.brand && <span className="brand">{item.brand}</span>}
                    <strong>{item.name}</strong>
                    {item.color && <span className="muted small">Colour: {item.color}</span>}
                    <span className="muted small">{money(item.price, item.currency)}</span>
                    <div className="qty">
                      <button onClick={() => update(item.cartKey, item.qty - 1)} aria-label="Decrease quantity">−</button>
                      <span>{item.qty}</span>
                      <button onClick={() => update(item.cartKey, item.qty + 1)} disabled={item.qty >= item.stock} aria-label="Increase quantity">
                        +
                      </button>
                    </div>
                  </div>
                  <button className="link-btn" onClick={() => remove(item.cartKey)}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
            <div className="drawer-foot">
              <div className="row">
                <span>Subtotal</span>
                <strong>{money(subtotal, currency)}</strong>
              </div>
              <button
                className="btn btn-block"
                onClick={() => {
                  setOpen(false);
                  navigate('/checkout');
                }}
              >
                Checkout
              </button>
            </div>
          </>
        )}
      </aside>
    </>
  );
}
