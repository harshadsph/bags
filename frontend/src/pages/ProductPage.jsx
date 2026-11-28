import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, money } from '../api.js';
import { useCart } from '../context/CartContext.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import ProductImage from '../components/ProductImage.jsx';
import Reviews from '../components/Reviews.jsx';

export default function ProductPage() {
  const { id } = useParams();
  const { add } = useCart();
  const { curatedLeadTime } = useSettings();
  const [product, setProduct] = useState(null);
  const [active, setActive] = useState(0);
  const [qty, setQty] = useState(1);
  const [error, setError] = useState('');

  useEffect(() => {
    setProduct(null);
    setError('');
    setActive(0);
    setQty(1);
    api.product(id).then(setProduct).catch((e) => setError(e.message));
  }, [id]);

  if (error) return <p className="error">{error}</p>;
  if (!product) return <p className="empty">Loading…</p>;

  const images = product.images?.length ? product.images : [product.image].filter(Boolean);
  const specs = [
    ['Brand', product.brand],
    ['Colour', product.color],
    ['Material', product.material],
    ['Rating', product.rating && `★ ${product.rating} (${(product.reviewCount ?? 0).toLocaleString()} reviews)`],
    ['Availability', product.curated ? `Made to order · ships in ${curatedLeadTime}` : product.stock > 0 ? `${product.stock} in stock` : 'Sold out'],
  ].filter(([, v]) => v);

  return (
    <div className="detail">
      <Link to="/" className="back">
        ← Back to shop
      </Link>
      <div className="detail-grid">
        <div>
          <div className="detail-media">
            <ProductImage key={images[active]} product={product} src={images[active]} zoomable />
          </div>
          {images.length > 1 && (
            <div className="gallery">
              {images.map((src, i) => (
                <button key={src} className={i === active ? 'active' : ''} onClick={() => setActive(i)} aria-label={`Show image ${i + 1}`}>
                  <ProductImage product={product} src={src} />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="detail-info">
          <p className="eyebrow red">
            {product.category} · {product.gender}
          </p>
          <h1>{product.name}</h1>
          <p className="price big">{money(product.price, product.currency)}</p>
          {product.description && <p>{product.description}</p>}
          {product.curated && (
            <p className="note">
              Curated piece — 100% authentic, ordered for you from {product.brand}'s official store and delivered within {curatedLeadTime}.
            </p>
          )}
          <ul className="specs">
            {specs.map(([label, value]) => (
              <li key={label}>
                <span>{label}</span>
                {value}
              </li>
            ))}
          </ul>
          <div className="buy-row">
            <div className="qty">
              <button onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="Decrease quantity">−</button>
              <span>{qty}</span>
              <button onClick={() => setQty((q) => Math.min(product.stock, q + 1))} aria-label="Increase quantity">+</button>
            </div>
            <button className="btn" disabled={product.stock <= 0} onClick={() => add(product, qty)}>
              Add to cart
            </button>
          </div>
        </div>
      </div>
      <Reviews product={product} />
    </div>
  );
}
