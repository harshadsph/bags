import { Link, useNavigate } from 'react-router-dom';
import { money } from '../api.js';
import { useCart } from '../context/CartContext.jsx';
import ProductImage from './ProductImage.jsx';

export default function ProductCard({ product }) {
  const { add } = useCart();
  const navigate = useNavigate();
  const soldOut = product.stock <= 0;
  const details = [
    product.variants?.length > 1 ? `${product.variants.length} colours` : product.color,
    product.rating && `★ ${product.rating} (${(product.reviewCount ?? 0).toLocaleString()})`,
  ].filter(Boolean).join(' · ');
  const variantPrices = product.variants?.filter((variant) => variant.available).map((variant) => variant.price) || [];
  const displayPrice = variantPrices.length ? Math.min(...variantPrices) : product.price;
  return (
    <article className="card">
      <Link to={`/product/${product.id}`} className="card-media">
        <ProductImage product={product} />
        {product.featured && <span className="tag">Bestseller</span>}
        {product.curated && <span className="tag dark">Curated</span>}
        {product.trends?.length > 0 && (
          <span className="tag trend" title={`Trending: ${product.trends.join(', ')}`}>
            Trending
          </span>
        )}
      </Link>
      <div className="card-body">
        {product.brand && <p className="brand">{product.brand}</p>}
        <h3>
          <Link to={`/product/${product.id}`}>{product.name}</Link>
        </h3>
        <p className="muted small">{details || `${product.category} · ${product.gender}`}</p>
        <div className="card-foot">
          <strong className="price">{money(displayPrice, product.currency)}</strong>
          <button
            className="btn btn-sm"
            onClick={() => product.variants?.length ? navigate(`/product/${product.id}`) : add(product)}
            disabled={soldOut}
          >
            {soldOut ? 'Sold out' : product.variants?.length ? 'Choose colour' : 'Add to cart'}
          </button>
        </div>
      </div>
    </article>
  );
}
