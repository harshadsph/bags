import { Link } from 'react-router-dom';
import { money } from '../api.js';
import { useCart } from '../context/CartContext.jsx';
import { useSettings } from '../context/SettingsContext.jsx';

export default function Header() {
  const { count, setOpen } = useCart();
  const { currency, shipping } = useSettings();
  return (
    <header className="header">
      <div className="promo">Free shipping on orders over {money(shipping.freeOver, currency)} · Authentic, sourced from official brand stores</div>
      <div className="container header-inner">
        <Link to="/" className="logo">
          MAISON <span>ROUGE</span>
        </Link>
        <button className="cart-btn" onClick={() => setOpen(true)} aria-label={`Open cart, ${count} items`}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path d="M6 7h12l-1 13H7z M9 7V5a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" strokeWidth="2" />
          </svg>
          <span>Cart</span>
          {count > 0 && <span className="badge">{count}</span>}
        </button>
      </div>
    </header>
  );
}
