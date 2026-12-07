import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { api, money } from '../api.js';
import { useCart } from '../context/CartContext.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import { useSeo } from '../seo.js';

export default function OrderSuccess() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const sessionId = searchParams.get('session_id');
  const manual = useLocation().state?.manual;
  const { clear } = useCart();
  const cleared = useRef(false);
  const [payment, setPayment] = useState(null);
  const [error, setError] = useState('');
  useSeo({
    title: 'Order Confirmation | Mason Rouge',
    description: 'Your Mason Rouge order confirmation.',
    canonicalPath: `/order/${encodeURIComponent(id)}`,
    robots: 'noindex,nofollow',
  });
  const { curatedLeadTime } = useSettings();

  useEffect(() => {
    let active = true;
    let timer;
    let attempts = 0;
    if (manual) return undefined;
    const check = async () => {
      if (!sessionId) {
        setError('We could not verify this checkout session. Please contact support before placing another order.');
        return;
      }
      try {
        const result = await api.paymentStatus(id, sessionId);
        if (!active) return;
        setPayment(result);
        setError('');
        if (result.paymentStatus === 'paid') {
          if (!cleared.current) {
            cleared.current = true;
            clear();
          }
          return;
        }
        if (result.paymentStatus === 'pending' && attempts < 30) {
          attempts += 1;
          timer = setTimeout(check, 2000);
        }
      } catch (e) {
        if (!active) return;
        setError(e.message);
        if (attempts < 5) {
          attempts += 1;
          timer = setTimeout(check, 3000);
        }
      }
    };
    check();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [id, sessionId, clear, manual]);

  return (
    <div className="success">
      {manual ? (
        <>
          <div className="check">✓</div>
          <h1>Order received — thank you!</h1>
          <p>Order <strong>#{id}</strong> has been placed.</p>
          <p className="muted">Order total: {money(manual.total, manual.currency)}. We will email you shortly with payment instructions.</p>
          {manual.hasCurated && <p className="muted small">Curated pieces are ordered from the brand on your behalf and are dispatched within {curatedLeadTime}.</p>}
        </>
      ) : payment?.paymentStatus === 'paid' ? (
        <>
          <div className="check">✓</div>
          <h1>Payment confirmed — thank you!</h1>
          <p>Order <strong>#{id}</strong> has been placed.</p>
          <p className="muted">Total paid: {money(payment.total, payment.currency)}.</p>
          {payment.hasCurated && <p className="muted small">Curated pieces are ordered from the brand on your behalf and are dispatched within {curatedLeadTime}.</p>}
        </>
      ) : payment?.paymentStatus === 'expired' || payment?.paymentStatus === 'failed' ? (
        <>
          <h1>Payment was not completed</h1>
          <p>Order <strong>#{id}</strong> has not been paid. Return to your cart to try again.</p>
        </>
      ) : (
        <>
          <h1>Checking your payment…</h1>
          <p>Order <strong>#{id}</strong> is awaiting Stripe confirmation. Keep this page open for a moment.</p>
          {payment && <p className="muted">Order total: {money(payment.total, payment.currency)}.</p>}
        </>
      )}
      {!manual && error && <p className="error">{error}</p>}
      <Link to="/" className="btn">
        {manual || payment?.paymentStatus === 'paid' ? 'Continue shopping' : 'Return to shop'}
      </Link>
    </div>
  );
}
