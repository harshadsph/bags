import { Link, useLocation, useParams } from 'react-router-dom';
import { money } from '../api.js';
import { useSettings } from '../context/SettingsContext.jsx';
import { useSeo } from '../seo.js';

export default function OrderSuccess() {
  const { id } = useParams();
  useSeo({
    title: 'Order Confirmation | Mason Rouge',
    description: 'Your Mason Rouge order confirmation.',
    canonicalPath: `/order/${encodeURIComponent(id)}`,
    robots: 'noindex,nofollow',
  });
  const order = useLocation().state;
  const { curatedLeadTime } = useSettings();
  return (
    <div className="success">
      <div className="check">✓</div>
      <h1>Thank you for your order!</h1>
      <p>
        Order <strong>#{id}</strong> has been placed.
      </p>
      {order && (
        <p className="muted">
          A confirmation will be sent to {order.customer.email}. Total: {money(order.total, order.currency)}.
        </p>
      )}
      {order?.hasCurated && <p className="muted small">Curated pieces are ordered from the brand on your behalf and are dispatched within {curatedLeadTime}.</p>}
      <Link to="/" className="btn">
        Continue shopping
      </Link>
    </div>
  );
}
