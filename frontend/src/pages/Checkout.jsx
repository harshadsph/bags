import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, money } from '../api.js';
import { useCart } from '../context/CartContext.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import { useSeo } from '../seo.js';

export default function Checkout() {
  useSeo({
    title: 'Checkout | Mason Rouge',
    description: 'Complete your Mason Rouge order.',
    canonicalPath: '/checkout',
    robots: 'noindex,nofollow',
  });
  const { items, subtotal, clear } = useCart();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', address: '' });
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const { currency, shipping: rules, curatedLeadTime, paymentsEnabled } = useSettings();
  const shipping = subtotal >= rules.freeOver || subtotal === 0 ? 0 : rules.flat;
  const hasCurated = items.some((i) => i.curated);

  if (items.length === 0) {
    return (
      <p className="empty">
        Your cart is empty. <Link to="/">Continue shopping</Link>
      </p>
    );
  }

  const submit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const session = await api.createCheckoutSession({ items: items.map(({ id, variantId, qty }) => ({ id, variantId, qty })), customer: form });
      if (session.url) {
        window.location.assign(session.url);
      } else {
        clear();
        navigate(`/order/${encodeURIComponent(session.id)}`, { state: { manual: session } });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const field = (key, label, props = {}) => (
    <label>
      {label}
      <input required value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} {...props} />
    </label>
  );

  return (
    <div className="checkout">
      <form className="checkout-form" onSubmit={submit}>
        <h1>Checkout</h1>
        {field('name', 'Full name', { autoComplete: 'name' })}
        {field('email', 'Email', { type: 'email', autoComplete: 'email' })}
        <label>
          Shipping address
          <textarea required rows="3" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} autoComplete="street-address" />
        </label>
        {hasCurated && <p className="note">Curated pieces are ordered from the brand's official store for you and dispatched within {curatedLeadTime}.</p>}
        {hasCurated && (
          <p className="curation-disclosure">
            Curated items are sourced independently from official premium-brand or retailer websites. The displayed
            price includes our platform service charge for curation, ordering, coordination, and support.{' '}
            <Link to="/terms">Read the full terms and curation disclosure</Link>.
          </p>
        )}
        <label className="terms-check">
          <input type="checkbox" required checked={termsAccepted} onChange={(e) => setTermsAccepted(e.target.checked)} />
          <span>I have read and accept the <Link to="/terms">Terms &amp; curation disclosure</Link>.</span>
        </label>
        {searchParams.get('payment') === 'cancelled' && <p className="note">Payment was cancelled. Your cart is unchanged; you can try again when ready.</p>}
        {!paymentsEnabled && <p className="note">Card payment is not available right now. Place your order and we will contact you by email with payment instructions.</p>}
        {error && <p className="error">{error}</p>}
        <button className="btn btn-block" disabled={submitting}>
          {submitting ? (paymentsEnabled ? 'Connecting to secure checkout…' : 'Placing order…') : `${paymentsEnabled ? 'Pay securely with Stripe' : 'Place order'} · ${money(subtotal + shipping, currency)}`}
        </button>
      </form>
      <aside className="summary">
        <h2>Order summary</h2>
        {items.map((i) => (
          <div className="row" key={i.cartKey}>
            <span>
              {i.name}{i.color ? ` · ${i.color}` : ''} × {i.qty}
            </span>
            <span>{money(i.price * i.qty, currency)}</span>
          </div>
        ))}
        <hr />
        <div className="row">
          <span>Subtotal</span>
          <span>{money(subtotal, currency)}</span>
        </div>
        <div className="row">
          <span>Shipping</span>
          <span>{shipping ? money(shipping, currency) : 'Free'}</span>
        </div>
        <div className="row total">
          <span>Total</span>
          <strong>{money(subtotal + shipping, currency)}</strong>
        </div>
      </aside>
    </div>
  );
}
