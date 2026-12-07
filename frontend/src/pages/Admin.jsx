import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, money } from '../api.js';
import TrendsPanel from '../components/TrendsPanel.jsx';
import { useSeo } from '../seo.js';

const TOKEN_KEY = 'maison-rouge-admin';

export default function Admin() {
  useSeo({
    title: 'Admin | Mason Rouge',
    description: 'Mason Rouge administration.',
    canonicalPath: '/admin',
    robots: 'noindex,nofollow',
  });
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) || '');
  const [input, setInput] = useState('');
  const [scan, setScan] = useState(null);
  const [error, setError] = useState('');
  const [payments, setPayments] = useState(null);

  const refresh = useCallback(async () => {
    if (!token) return;
    try {
      const s = await api.adminScan(token);
      setScan(s);
      setPayments(await api.adminPayments(token));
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

  const startScan = async () => {
    try {
      await api.adminStartScan(token);
      setScan((s) => ({ ...s, scanning: true }));
    } catch (e) {
      setError(e.message);
    }
  };

  const togglePayments = async () => {
    try {
      setPayments(await api.adminSetPayments(token, !payments.stripeEnabled));
      setError('');
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <div className="admin">
      <header className="section-head">
        <h1>Admin</h1>
        <nav className="admin-actions" aria-label="Admin navigation">
          <Link className="btn btn-sm" to="/admin/orders">Manage orders</Link>
          <button
            className="link-btn"
            onClick={() => {
              sessionStorage.removeItem(TOKEN_KEY);
              setToken('');
            }}
          >
            Sign out
          </button>
        </nav>
      </header>
      {error && <p className="error">{error}</p>}

      {payments && (
        <section className="admin-card">
          <header>
            <h2>Stripe payments</h2>
            <button
              type="button"
              role="switch"
              aria-checked={payments.stripeEnabled}
              aria-label="Stripe payments"
              className={`toggle${payments.stripeEnabled ? ' on' : ''}`}
              onClick={togglePayments}
            >
              <span className="toggle-knob" />
              <span className="toggle-label">{payments.stripeEnabled ? 'On' : 'Off'}</span>
            </button>
          </header>
          <p className="muted small">
            {payments.stripeEnabled
              ? 'Shoppers can pay by card at checkout.'
              : 'Stripe is off: checkout still works and orders are placed without card payment. Collect payment from the customer yourself; these orders show as "manual" payment. Card payments already in progress still complete.'}
            {!payments.configured && ' Stripe keys are not configured on the server, so checkout will fail until they are set.'}
          </p>
        </section>
      )}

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
    </div>
  );
}
