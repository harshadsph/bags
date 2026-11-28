import { Fragment, useCallback, useEffect, useState } from 'react';
import { api, money } from '../api.js';

const PILL = { 'Expand range': 'hot', 'Consider sourcing': 'hot', Promote: 'warm', 'Run campaign': 'warm' };
const pct = (v) => (v == null ? '—' : `${v > 0 ? '+' : ''}${Math.round(v * 100)}%`);
const date = (iso) => (iso ? new Date(iso).toLocaleString() : 'never');

function Delta({ value }) {
  if (value == null || value === 0) return null;
  return <span className={value > 0 ? 'up' : 'down'}> {value > 0 ? '▲' : '▼'}{Math.abs(value)}</span>;
}

export default function TrendsPanel({ token, onError }) {
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(null);

  const refresh = useCallback(async () => {
    try {
      setData(await api.adminTrends(token));
    } catch (e) {
      onError(e.message);
    }
  }, [token, onError]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (!data?.running) return;
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, [data?.running, refresh]);

  const start = async () => {
    try {
      await api.adminStartTrends(token);
      setData((d) => ({ ...d, running: true }));
    } catch (e) {
      onError(e.message);
    }
  };

  const r = data?.report;
  return (
    <section className="admin-card trends">
      <header>
        <h2>Market trends</h2>
        <button className="btn btn-sm" onClick={start} disabled={data?.running}>
          {data?.running ? 'Analysing…' : 'Run trend agent'}
        </button>
      </header>
      {!r && <p className="muted small">No trend report yet. The agent reads fashion publications, measures demand and scans brand stores for trending bags (≈2 min).</p>}
      {r && (
        <>
          <p className="muted small">
            {date(r.generatedAt)} · {r.mode} · {r.articles} articles ({r.newArticles ?? r.articles} new) · {r.storeProducts} brand-store products
            {r.market?.searchBaseline != null && ` · overall bag search interest ${pct(r.market.searchBaseline)} (3-mo)`}
            {r.llmError && <span className="error"> · LLM error: {r.llmError}</span>}
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Trend</th>
                  <th>Type</th>
                  <th>Demand</th>
                  <th title="Articles / distinct publications (last 14 days)">Buzz</th>
                  <th title="Search interest vs. the overall bag market (Wikipedia pageviews)">Search</th>
                  <th title="Matching bags launched by tracked brands">Launches</th>
                  <th title="Matching bags in our catalogue">Stocked</th>
                  <th>Price band</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {r.trends.slice(0, 25).map((t) => (
                  <Fragment key={t.key}>
                    <tr>
                      <td>
                        <button className="trend-name" onClick={() => setOpen(open === t.key ? null : t.key)} aria-expanded={open === t.key}>
                          {t.name}
                        </button>
                        <span className="muted admin-product-brand">{t.confidence} confidence</span>
                      </td>
                      <td>{t.type}</td>
                      <td>
                        <div className="trend-score">
                          <div className="bar">
                            <span style={{ width: `${t.demandScore}%` }} />
                          </div>
                          {t.demandScore}
                          <Delta value={t.change} />
                        </div>
                      </td>
                      <td>
                        {t.mentions}/{t.sources} <span className="muted">({t.recentMentions})</span>
                      </td>
                      <td>{pct(t.searchGrowth)}</td>
                      <td>{t.launches}</td>
                      <td>{t.coverage}</td>
                      <td>{t.priceBand ? `${money(t.priceBand.min, t.priceBand.currency)}–${money(t.priceBand.max, t.priceBand.currency)}` : '—'}</td>
                      <td>
                        <span className={`pill ${PILL[t.recommendation] || ''}`}>{t.recommendation}</span>
                      </td>
                    </tr>
                    {open === t.key && (
                      <tr className="trend-detail">
                        <td colSpan={9}>
                          {t.summary && <p>{t.summary}</p>}
                          <p className="muted small">
                            Keywords: {t.keywords.join(', ')} · found by {t.origins.join(' + ')} · score parts:{' '}
                            {Object.entries(t.components)
                              .filter(([, v]) => v != null)
                              .map(([k, v]) => `${k} ${v}`)
                              .join(', ')}
                          </p>
                          <ul>
                            {t.evidence.map((e) => (
                              <li key={e.url || e.title}>
                                <a href={e.url} target="_blank" rel="noreferrer">
                                  {e.title}
                                </a>{' '}
                                <span className="muted">
                                  — {e.source}
                                  {e.publishedAt && `, ${e.publishedAt.slice(0, 10)}`}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>

          <h3>Trend-driven scan</h3>
          <p className="muted small">
            {r.automation.applied ? `${r.automation.added} bags added to the catalogue` : 'Dry run — catalogue unchanged'} · {r.automation.tagged} items tagged “Trending”
          </p>
          {r.automation.actions.length > 0 && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Trend</th>
                    <th>Demand</th>
                    <th>Already stocked</th>
                    <th>Added by scan</th>
                  </tr>
                </thead>
                <tbody>
                  {r.automation.actions.map((a) => (
                    <tr key={a.trend}>
                      <td>{a.trend}</td>
                      <td>{a.demandScore}</td>
                      <td>{a.alreadyStocked}</td>
                      <td>{a.added}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {r.sourceSuggestions.length > 0 && (
            <>
              <h3>Brands to consider</h3>
              <p className="muted small">Talked about but not a configured source — check for a Shopify store and an affiliate/wholesale programme before adding to sources.json.</p>
              <p className="small">{r.sourceSuggestions.map((s) => `${s.brand} (${s.mentions} mentions, demand ${s.demandScore})`).join(' · ')}</p>
            </>
          )}

          <details>
            <summary className="muted small">Data collection ({r.collection.filter((c) => c.error).length} errors)</summary>
            <div className="table-wrap">
              <table>
                <tbody>
                  {r.collection.map((c) => (
                    <tr key={c.url}>
                      <td>{c.type}</td>
                      <td>
                        <a href={c.url} target="_blank" rel="noreferrer">
                          {c.source}
                        </a>
                      </td>
                      <td>{c.type === 'feed' ? `${c.relevant}/${c.items} relevant` : `${c.items} products`}</td>
                      <td className={c.error ? 'error' : ''}>{c.error || 'ok'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}
