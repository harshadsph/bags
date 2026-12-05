import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import ProductCard from '../components/ProductCard.jsx';
import BrandLogo from '../components/BrandLogo.jsx';
import { SITE_URL, useSeo } from '../seo.js';

const GENDERS = [
  { id: 'all', name: 'All' },
  { id: 'women', name: 'Women' },
  { id: 'men', name: 'Men' },
];
const PAGE_SIZE = 24;

export default function Home() {
  useSeo({
    title: 'Mason Rouge | Curated Premium Leather Bags',
    description: 'Discover curated premium leather bags for women and men from independent brands and official stores. Shop the Mason Rouge edit.',
    canonicalPath: '/',
    structuredData: [
      { '@context': 'https://schema.org', '@type': 'Organization', name: 'Mason Rouge', url: `${SITE_URL}/` },
      { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Mason Rouge', url: `${SITE_URL}/` },
    ],
  });
  const [params, setParams] = useSearchParams();
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [products, setProducts] = useState([]);
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const category = params.get('category') || 'all';
  const gender = params.get('gender') || 'all';
  const brand = params.get('brand') || 'all';
  const sort = params.get('sort') || 'featured';
  const q = params.get('q') || '';

  const setParam = (key, value) => {
    const next = new URLSearchParams(params);
    if (!value || value === 'all' || (key === 'sort' && value === 'featured')) next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  };

  useEffect(() => {
    api.categories().then(setCategories).catch(() => {});
    api.brands().then(setBrands).catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    const t = setTimeout(() => {
      api
        .products({ category, gender, brand, sort, q })
        .then((data) => {
          setProducts(data);
          setVisible(PAGE_SIZE);
          setError('');
        })
        .catch((e) => setError(e.message))
        .finally(() => setLoading(false));
    }, 200); // debounce search typing
    return () => clearTimeout(t);
  }, [category, gender, brand, sort, q]);

  return (
    <>
      <section className="intro">
        <h1>
          The finest leather bags, <span>curated for you.</span>
        </h1>
        <p className="muted">
          We scout the world's leading leather ateliers — Polène, DeMellier, Mansur Gavriel, Bennett Winch and more — and bring their best
          women's and men's bags together in one place.
        </p>
      </section>

      <div className="toolbar">
        <div className="segmented" role="tablist" aria-label="Shop for">
          {GENDERS.map((g) => (
            <button key={g.id} role="tab" aria-selected={gender === g.id} className={gender === g.id ? 'active' : ''} onClick={() => setParam('gender', g.id)}>
              {g.name}
            </button>
          ))}
        </div>
        <div className="toolbar-right">
          <input type="search" placeholder="Search bags or brands…" value={q} onChange={(e) => setParam('q', e.target.value)} aria-label="Search bags" />
          <select value={brand} onChange={(e) => setParam('brand', e.target.value)} aria-label="Filter by brand">
            <option value="all">All brands</option>
            {brands.map((b) => (
              <option key={b.name} value={b.name}>
                {b.name}
              </option>
            ))}
          </select>
          <select value={sort} onChange={(e) => setParam('sort', e.target.value)} aria-label="Sort products">
            <option value="featured">Featured</option>
            <option value="price-asc">Price: low to high</option>
            <option value="price-desc">Price: high to low</option>
            <option value="rating">Top rated</option>
          </select>
        </div>
      </div>

      {brands.length > 0 && (
        <section className="brand-strip" aria-label="Curated from these brands">
          <p className="eyebrow">Curated from</p>
          <div className="brand-list">
            {brands.map((b) => (
              <button key={b.name} className={`brand-btn ${brand === b.name ? 'active' : ''}`} aria-pressed={brand === b.name} title={`${b.count} bags`} onClick={() => setParam('brand', brand === b.name ? 'all' : b.name)}>
                <BrandLogo brand={b} />
                <span>{b.name}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <nav className="chips" aria-label="Categories">
        {[{ id: 'all', name: 'All bags' }, ...categories].map((c) => (
          <button key={c.id} className={`chip ${category === c.id ? 'active' : ''}`} onClick={() => setParam('category', c.id)}>
            {c.name}
          </button>
        ))}
      </nav>

      {error && <p className="error">Could not load products: {error}</p>}
      {!error && !loading && products.length === 0 && <p className="empty">No bags match your filters.</p>}
      <section className={`grid ${loading ? 'loading' : ''}`} aria-busy={loading}>
        {products.slice(0, visible).map((p) => (
          <ProductCard key={p.id} product={p} />
        ))}
      </section>
      {products.length > 0 && (
        <div className="more">
          <span className="muted small">
            Showing {Math.min(visible, products.length)} of {products.length} bags
          </span>
          {visible < products.length && (
            <button className="btn btn-outline" onClick={() => setVisible((v) => v + PAGE_SIZE)}>
              Show more
            </button>
          )}
        </div>
      )}
    </>
  );
}
