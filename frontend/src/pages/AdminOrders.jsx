import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, money } from '../api.js';
import { useSeo } from '../seo.js';

const TOKEN_KEY = 'maison-rouge-admin';
const STATUSES = [
  { value: 'all', label: 'All orders' },
  { value: 'new', label: 'New' },
  { value: 'sourcing', label: 'In progress' },
  { value: 'shipped', label: 'Shipped' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
];
const ORDER_STATUSES = STATUSES.filter((status) => status.value !== 'all');

function statusLabel(status) {
  return STATUSES.find((item) => item.value === status)?.label || status;
}

function OrderDetails({ order }) {
  const externalCount = order.lines.filter((line) => line.curated).length;
  return (
    <tr className="order-detail-row">
      <td colSpan="8">
        <div className="order-details">
          <div>
            <h3>Customer & delivery</h3>
            <p><strong>{order.customer.name}</strong> · {order.customer.email}</p>
            <p className="muted">{order.customer.address}</p>
          </div>
          <section className="fulfillment">
            <header>
              <h3>Fulfilment instructions</h3>
              <span className="muted small">
                {externalCount} external order{externalCount === 1 ? '' : 's'} required
              </span>
            </header>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Qty</th>
                    <th>Fulfil from</th>
                    <th>Supplier cost</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {order.lines.map((line) => (
                    <tr key={`${line.id}:${line.variantId || ''}`}>
                      <td>
                        <strong>{line.name}</strong>
                        {line.color && <span className="muted admin-product-brand">Colour: {line.color}</span>}
                        {line.brand && <span className="muted admin-product-brand">{line.brand}</span>}
                      </td>
                      <td>{line.qty}</td>
                      <td>
                        {line.curated ? (
                          <span>
                            <strong>{line.retailer || 'External retailer'}</strong>
                            <span className="muted admin-product-brand">External website</span>
                          </span>
                        ) : (
                          <span className="muted">In-house stock</span>
                        )}
                      </td>
                      <td>{line.curated ? money(line.sourcePrice * line.qty, line.sourceCurrency) : '—'}</td>
                      <td>
                        {line.curated && line.sourceUrl ? (
                          <a className="btn btn-sm" href={line.sourceUrl} target="_blank" rel="noreferrer">
                            Order externally ↗
                          </a>
                        ) : (
                          <span className="muted">Pick and pack</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </td>
    </tr>
  );
}

export default function AdminOrders() {
  useSeo({
    title: 'Admin Orders | Mason Rouge',
    description: 'Mason Rouge order administration.',
    canonicalPath: '/admin/orders',
    robots: 'noindex,nofollow',
  });
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) || '');
  const [input, setInput] = useState('');
  const [orders, setOrders] = useState(null);
  const [selectedStatus, setSelectedStatus] = useState('all');
  const [expandedOrder, setExpandedOrder] = useState(null);
  const [savingOrder, setSavingOrder] = useState(null);
  const [error, setError] = useState('');
  const [alerts, setAlerts] = useState([]);
  const [selected, setSelected] = useState(() => new Set());
  const knownPaid = useRef(null);

  const refresh = useCallback(async () => {
    if (!token) return;
    try {
      const list = await api.adminOrders(token);
      const paid = list.filter((order) => !order.paymentStatus || ['paid', 'manual'].includes(order.paymentStatus));
      if (knownPaid.current) {
        const fresh = paid.filter((order) => !knownPaid.current.has(order.id));
        if (fresh.length) {
          setAlerts((prev) => [...fresh, ...prev]);
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            for (const order of fresh) {
              new Notification(`New order #${order.id}`, { body: `${order.customer.name} · ${money(order.total, order.currency || 'USD')}` });
            }
          }
        }
      }
      knownPaid.current = new Set(paid.map((order) => order.id));
      setOrders(list);
      setError('');
    } catch (e) {
      setError(e.message);
      if (/unauthor/i.test(e.message)) {
        sessionStorage.removeItem(TOKEN_KEY);
        setToken('');
      }
    }
  }, [token]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (!token) return undefined;
    const timer = setInterval(refresh, 30_000);
    return () => clearInterval(timer);
  }, [token, refresh]);

  useEffect(() => {
    document.title = alerts.length ? `(${alerts.length}) New orders | Mason Rouge` : 'Admin Orders | Mason Rouge';
  }, [alerts.length]);

  const counts = useMemo(() => {
    const result = Object.fromEntries(ORDER_STATUSES.map(({ value }) => [value, 0]));
    for (const order of orders || []) result[order.status || 'new'] = (result[order.status || 'new'] || 0) + 1;
    return result;
  }, [orders]);
  const visibleOrders = (orders || []).filter((order) => selectedStatus === 'all' || (order.status || 'new') === selectedStatus);

  const setStatus = async (id, status) => {
    setSavingOrder(id);
    try {
      await api.adminSetStatus(token, id, status);
      await refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setSavingOrder(null);
    }
  };

  const toggleSelected = (id) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const deleteSelected = async () => {
    const ids = [...selected];
    if (!window.confirm(`Permanently delete ${ids.length} order${ids.length === 1 ? '' : 's'}? This cannot be undone.`)) return;
    try {
      await api.adminDeleteOrders(token, ids);
      setSelected(new Set());
      setExpandedOrder(null);
      await refresh();
    } catch (e) {
      setError(e.message);
    }
  };

  if (!token) {
    return (
      <form
        className="admin"
        onSubmit={(e) => {
          e.preventDefault();
          sessionStorage.setItem(TOKEN_KEY, input);
          setToken(input);
        }}
      >
        <header className="section-head">
          <h1>Order management</h1>
          <Link className="link-btn" to="/admin">Back to admin</Link>
        </header>
        {error && <p className="error">{error}</p>}
        <input type="password" placeholder="Admin token" value={input} onChange={(e) => setInput(e.target.value)} required />
        <button className="btn">Sign in</button>
      </form>
    );
  }

  return (
    <div className="admin">
      <header className="section-head">
        <div>
          <Link className="back" to="/admin">← Admin dashboard</Link>
          <h1>Orders</h1>
          <p className="muted">Track orders by fulfilment status and update their progress.</p>
        </div>
        <div className="admin-actions">
          {selected.size > 0 && (
            <button className="btn btn-sm btn-danger" onClick={deleteSelected}>Delete selected ({selected.size})</button>
          )}
          <button className="btn btn-sm btn-outline" onClick={refresh}>Refresh</button>
          <button
            className="link-btn"
            onClick={() => {
              sessionStorage.removeItem(TOKEN_KEY);
              setToken('');
            }}
          >
            Sign out
          </button>
        </div>
      </header>
      {error && <p className="error">{error}</p>}
      {alerts.length > 0 && (
        <p className="notice" role="status">
          🔔 {alerts.length} new order{alerts.length === 1 ? '' : 's'}: {alerts.map((order) => `#${order.id}`).join(', ')}{' '}
          <button className="link-btn" onClick={() => setAlerts([])}>Dismiss</button>
        </p>
      )}
      {typeof Notification !== 'undefined' && Notification.permission === 'default' && (
        <button className="btn btn-sm btn-outline" onClick={() => Notification.requestPermission().then(() => setError(''))}>
          Enable desktop notifications
        </button>
      )}

      <nav className="order-status-tabs" aria-label="Filter orders by status">
        {STATUSES.map(({ value, label }) => {
          const count = value === 'all' ? orders?.length || 0 : counts[value] || 0;
          return (
            <button
              key={value}
              className={selectedStatus === value ? 'active' : ''}
              onClick={() => setSelectedStatus(value)}
              aria-pressed={selectedStatus === value}
            >
              {label}<span>{count}</span>
            </button>
          );
        })}
      </nav>

      {orders === null ? (
        <p className="empty">Loading orders…</p>
      ) : visibleOrders.length === 0 ? (
        <p className="empty">{orders.length === 0 ? 'No orders yet.' : 'No orders in this status.'}</p>
      ) : (
        <div className="table-wrap admin-orders-wrap">
          <table className="admin-orders-table">
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    aria-label="Select all visible orders"
                    checked={visibleOrders.length > 0 && visibleOrders.every((order) => selected.has(order.id))}
                    onChange={(e) => setSelected(e.target.checked ? new Set(visibleOrders.map((order) => order.id)) : new Set())}
                  />
                </th>
                <th>Order</th>
                <th>Date</th>
                <th>Customer</th>
                <th>Items</th>
                <th>Total</th>
                <th>Status</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {visibleOrders.map((order) => (
                <Fragment key={order.id}>
                  <tr>
                    <td>
                      <input type="checkbox" aria-label={`Select order ${order.id}`} checked={selected.has(order.id)} onChange={() => toggleSelected(order.id)} />
                    </td>
                    <td><strong>#{order.id}</strong></td>
                    <td>{new Date(order.createdAt).toLocaleDateString()}</td>
                    <td>
                      <strong>{order.customer.name}</strong>
                      <span className="muted admin-product-brand">{order.customer.email}</span>
                    </td>
                    <td>{order.lines.reduce((sum, line) => sum + line.qty, 0)} items</td>
                    <td><strong>{money(order.total, order.currency || 'USD')}</strong></td>
                    <td>
                      <select
                        className={`order-status-select status-${order.status || 'new'}`}
                        value={order.status || 'new'}
                        onChange={(e) => setStatus(order.id, e.target.value)}
                        disabled={savingOrder === order.id || Boolean(order.paymentStatus && !['paid', 'manual'].includes(order.paymentStatus))}
                        aria-label={`Status of order ${order.id}`}
                      >
                        {ORDER_STATUSES.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                      </select>
                      {order.paymentStatus && <span className="muted admin-product-brand">Payment: {order.paymentStatus === 'manual' ? 'manual — collect from customer' : order.paymentStatus}</span>}
                    </td>
                    <td>
                      <button
                        className="link-btn"
                        onClick={() => setExpandedOrder(expandedOrder === order.id ? null : order.id)}
                        aria-expanded={expandedOrder === order.id}
                      >
                        {expandedOrder === order.id ? 'Hide' : 'View'}
                      </button>
                    </td>
                  </tr>
                  {expandedOrder === order.id && <OrderDetails order={order} />}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
