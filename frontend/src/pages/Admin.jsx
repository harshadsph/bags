import { useCallback, useEffect, useState } from 'react';
import { api, money } from '../api.js';
import TrendsPanel from '../components/TrendsPanel.jsx';

const TOKEN_KEY = 'maison-rouge-admin';
const STATUSES = ['new', 'sourcing', 'shipped', 'delivered', 'cancelled'];

export default function Admin() {
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) || '');
  const [input, setInput] = useState('');
  const [orders, setOrders] = useState(null);
  const [scan, setScan] = useState(null);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    if (!token) return;
    try {
      const [o, s] = await Promise.all([api.adminOrders(token), api.adminScan(token)]);
      setOrders(o);
      setScan(s);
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

  // Poll while a scan is running so the report updates when it finishes.
  useEffect(() => {
    if (!scan?.scanning) return;
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, [scan?.scanning, refresh]);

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
        <h1>Admin</h1>
        {error && <p className="error">{error}</p>}
        <input type="password" placeholder="Admin token" value={input} onChange={(e) => setInput(e.target.value)} required />
        <button className="btn">Sign in</button>
      </form>
    );
  }

  const setStatus = async (id, status) => {
    try {
      await api.adminSetStatus(token, id, status);
      refresh();
    } catch (e) {
      setError(e.message);
    }
  };

  const startScan = async () => {
    try {
      await api.adminStartScan(token);
      setScan((s) => ({ ...s, scanning: true }));
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <div className="admin">
      <header className="section-head">
        <h1>Admin</h1>
        <button
          className="link-btn"
          onClick={() => {
            sessionStorage.removeItem(TOKEN_KEY);
            setToken('');
          }}
        >
          Sign out
        </button>
      </header>
      {error && <p className="error">{error}</p>}

      <section className="admin-card">
        <header>
          <h2>Curated catalogue</h2>
          <button className="btn btn-sm" onClick={startScan} disabled={scan?.scanning}>
            {scan?.scanning ? 'Scanning…' : 'Rescan retailers'}
          </button>
        </header>
        {scan && (
          <>
            <p className="muted small">
              {scan.curatedCount} curated bags · last scan {scan.scannedAt ? new Date(scan.scannedAt).toLocaleString() : 'never'}
              {scan.rates ? ` · FX base ${scan.rates.base}` : ' · using fallback FX rates'}
            </p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Source</th>
                    <th>Matching bags</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(scan.report || []).map((r, i) => (
                    <tr key={i}>
                      <td>
                        <a href={r.url} target="_blank" rel="noreferrer">
                          {r.source}
                        </a>
                      </td>
                      <td>{r.products}</td>
                      <td className={r.error ? 'error' : ''}>{r.error || 'ok'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <h3>Reviews</h3>
            <p className="muted small">Last review scan {scan.reviews?.scannedAt ? new Date(scan.reviews.scannedAt).toLocaleString() : 'never'}</p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Source</th>
                    <th>Bags with reviews</th>
                    <th>Platform</th>
                    <th>Errors</th>
                  </tr>
                </thead>
                <tbody>
                  {(scan.reviews?.report || []).map((r, i) => (
                    <tr key={i}>
                      <td>{r.source}</td>
                      <td>
                        {r.withReviews}/{r.products}
                      </td>
                      <td>{r.platform || '—'}</td>
                      <td className={r.errors ? 'error' : ''} title={r.lastError || ''}>
                        {r.errors || 0}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <TrendsPanel token={token} onError={setError} />

      <h2>Orders</h2>
      {orders?.length === 0 && <p className="empty">No orders yet.</p>}
      {orders?.map((o) => {
        const curatedLines = o.lines.filter((line) => line.curated);
        return (
          <article key={o.id} className="admin-card">
          <header>
            <strong>
              #{o.id} · {money(o.total, o.currency || 'USD')}
            </strong>
            <select value={o.status || 'new'} onChange={(e) => setStatus(o.id, e.target.value)} aria-label={`Status of order ${o.id}`}>
              {STATUSES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </header>
          <p className="muted small">
            {new Date(o.createdAt).toLocaleString()} · {o.customer.name} · {o.customer.email}
            <br />
            {o.customer.address}
          </p>
          <section className="fulfillment">
            <header>
              <h3>Fulfilment instructions</h3>
              <span className="muted small">{curatedLines.length} external order{curatedLines.length === 1 ? '' : 's'} required</span>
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
                  {o.lines.map((l) => (
                    <tr key={l.id}>
                      <td>
                        <strong>{l.name}</strong>
                        {l.brand && <span className="muted admin-product-brand">{l.brand}</span>}
                      </td>
                      <td>{l.qty}</td>
                      <td>
                        {l.curated ? (
                          <span>
                            <strong>{l.retailer || 'External retailer'}</strong>
                            <span className="muted admin-product-brand">External website</span>
                          </span>
                        ) : (
                          <span className="muted">In-house stock</span>
                        )}
                      </td>
                      <td>{l.curated ? money(l.sourcePrice * l.qty, l.sourceCurrency) : '—'}</td>
                      <td>
                        {l.curated && l.sourceUrl ? (
                          <a className="btn btn-sm" href={l.sourceUrl} target="_blank" rel="noreferrer">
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
          </article>
        );
      })}
    </div>
  );
}
