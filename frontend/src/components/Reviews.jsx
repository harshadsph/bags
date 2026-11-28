const Stars = ({ value }) => (
  <span className="stars" role="img" aria-label={`${value} out of 5 stars`}>
    <span className="stars-fill" style={{ width: `${(value / 5) * 100}%` }}>★★★★★</span>★★★★★
  </span>
);

const formatDate = (r) => (r.date ? new Date(r.date).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : r.dateText);

// Reviews are written by customers of the brand's own store and are always shown with their source platform.
export default function Reviews({ product }) {
  const { platform, summary, items = [], store } = product.reviews || {};
  return (
    <section className="reviews" aria-labelledby="reviews-title">
      <h2 id="reviews-title">Ratings &amp; reviews</h2>
      <div className="reviews-summary">
        {summary ? (
          <div className="review-score">
            <strong>{summary.rating.toFixed(1)}</strong>
            <div>
              <Stars value={summary.rating} />
              <p className="muted small">
                {summary.count.toLocaleString()} review{summary.count === 1 ? '' : 's'} on {product.brand}'s official store
                {platform && ` · via ${platform}`}
              </p>
            </div>
          </div>
        ) : (
          <p className="muted">No product reviews have been published for this bag yet.</p>
        )}
        {store && (
          <a className="review-store" href={store.url} target="_blank" rel="noopener noreferrer">
            <span className="small muted">{store.name} on {store.platform}</span>
            <span>
              <Stars value={store.rating} /> <strong>{store.rating.toFixed(1)}</strong>
            </span>
            <span className="small muted">{store.count.toLocaleString()} store reviews ↗</span>
          </a>
        )}
      </div>
      {items.length > 0 && (
        <ul className="review-list">
          {items.map((r, i) => (
            <li key={`${r.author}-${i}`} className="review">
              <div className="review-head">
                <Stars value={r.rating} />
                {r.title && <strong>{r.title}</strong>}
              </div>
              {r.body && <p>{r.body}</p>}
              <p className="muted small">
                {r.author}
                {r.verified && <span className="verified"> ✓ Verified buyer</span>}
                {r.location && ` · ${r.location}`}
                {formatDate(r) && ` · ${formatDate(r)}`}
              </p>
            </li>
          ))}
        </ul>
      )}
      {(summary || store) && (
        <p className="muted small review-disclaimer">
          Reviews are from customers of {product.brand}'s official store{platform ? `, collected via ${platform}` : ''}
          {store ? ` and ${store.platform}` : ''}. They are not reviews of Maison Rouge.
        </p>
      )}
    </section>
  );
}
