import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, money } from '../api.js';
import { useCart } from '../context/CartContext.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import ProductImage from '../components/ProductImage.jsx';
import Reviews from '../components/Reviews.jsx';
import { SITE_URL, useSeo } from '../seo.js';

const COLOR_SWATCHES = [
  [/\b(black|noir)\b/i, '#252525'],
  [/\b(white|ivory|cream|ecru)\b/i, '#f2eee4'],
  [/\b(brown|chocolate|cognac|tan|camel|caramel|chestnut|espresso)\b/i, '#805334'],
  [/\b(red|burgundy|bordeaux|oxblood|wine|rouge)\b/i, '#8c2635'],
  [/\b(blue|navy|azure)\b/i, '#34516f'],
  [/\b(green|olive|forest|sage)\b/i, '#59664b'],
  [/\b(pink|rose)\b/i, '#d58b98'],
  [/\b(grey|gray|silver|stone)\b/i, '#999b9b'],
  [/\b(beige|sand|sable|taupe)\b/i, '#c2b49b'],
  [/\b(orange|rust)\b/i, '#bd6634'],
  [/\b(yellow|gold)\b/i, '#c3a34f'],
  [/\b(purple|aubergine)\b/i, '#68466e'],
];

function swatchColor(color) {
  return COLOR_SWATCHES.find(([pattern]) => pattern.test(color))?.[1] || '#aaa49a';
}

export default function ProductPage() {
  const { id } = useParams();
  const { add } = useCart();
  const { curatedLeadTime } = useSettings();
  const [product, setProduct] = useState(null);
  const [selectedVariantId, setSelectedVariantId] = useState('');
  const [active, setActive] = useState(0);
  const [qty, setQty] = useState(1);
  const [error, setError] = useState('');

  const selectedProductVariant = product?.variants?.find((variant) => variant.id === selectedVariantId);
  const seoPrice = selectedProductVariant?.price ?? product?.price;
  const seoAvailable = selectedProductVariant
    ? selectedProductVariant.available
    : (product?.stock ?? 0) > 0;
  const seoDescription = product
    ? product.description || `${product.name}${product.brand ? ` by ${product.brand}` : ''}. ${product.category} bag curated by Mason Rouge.`
    : 'Explore this curated leather bag from Mason Rouge.';
  const seoImage = selectedProductVariant?.image || product?.image || product?.images?.[0];
  useSeo({
    title: product ? `${product.name}${product.brand ? ` by ${product.brand}` : ''} | Mason Rouge` : 'Curated Leather Bag | Mason Rouge',
    description: seoDescription,
    canonicalPath: `/product/${encodeURIComponent(id)}`,
    robots: error ? 'noindex,follow' : 'index,follow',
    image: seoImage,
    structuredData: product ? {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: product.name,
      description: seoDescription,
      sku: product.id,
      ...(product.brand ? { brand: { '@type': 'Brand', name: product.brand } } : {}),
      image: [...new Set([...(product.images || []), product.image, seoImage].filter(Boolean))],
      offers: {
        '@type': 'Offer',
        url: new URL(`/product/${encodeURIComponent(id)}`, `${SITE_URL}/`).href,
        priceCurrency: selectedProductVariant?.currency || product.currency,
        price: Number(seoPrice).toFixed(2),
        availability: seoAvailable ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
        itemCondition: 'https://schema.org/NewCondition',
      },
    } : undefined,
  });

  useEffect(() => {
    setProduct(null);
    setError('');
    setActive(0);
    setQty(1);
    setSelectedVariantId('');
    api.product(id)
      .then((loaded) => {
        setProduct(loaded);
        setSelectedVariantId(loaded.variants?.find((variant) => variant.available)?.id || loaded.variants?.[0]?.id || '');
      })
      .catch((e) => setError(e.message));
  }, [id]);

  if (error) return <p className="error">{error}</p>;
  if (!product) return <p className="empty">Loading…</p>;

  const selectedVariant = product.variants?.find((variant) => variant.id === selectedVariantId);
  const stock = selectedVariant?.stock ?? product.stock;
  const price = selectedVariant?.price ?? product.price;
  const color = selectedVariant?.color ?? product.color;
  const images = selectedVariant?.images?.length
    ? selectedVariant.images
    : product.images?.length ? product.images : [product.image].filter(Boolean);
  const specs = [
    ['Brand', product.brand],
    ['Colour', color],
    ['Material', product.material],
    ['Rating', product.rating && `★ ${product.rating} (${(product.reviewCount ?? 0).toLocaleString()} reviews)`],
    ['Availability', selectedVariant
      ? selectedVariant.available ? `Made to order · ships in ${curatedLeadTime}` : 'Sold out'
      : product.curated ? `Made to order · ships in ${curatedLeadTime}` : stock > 0 ? `${stock} in stock` : 'Sold out'],
  ].filter(([, v]) => v);
  const cartProduct = selectedVariant ? {
    ...product,
    variantId: selectedVariant.id,
    color: selectedVariant.color,
    colorHex: swatchColor(selectedVariant.color),
    price: selectedVariant.price,
    stock: selectedVariant.stock,
    image: selectedVariant.image || images[0] || product.image,
  } : product;
  const imageProduct = selectedVariant ? { ...product, colorHex: swatchColor(selectedVariant.color) } : product;

  return (
    <div className="detail">
      <Link to="/" className="back">
        ← Back to shop
      </Link>
      <div className="detail-grid">
        <div>
          <div className="detail-media">
            <ProductImage key={images[active]} product={imageProduct} src={images[active]} zoomable />
          </div>
          {images.length > 1 && (
            <div className="gallery">
              {images.map((src, i) => (
                <button key={src} className={i === active ? 'active' : ''} onClick={() => setActive(i)} aria-label={`Show image ${i + 1}`}>
                  <ProductImage product={imageProduct} src={src} />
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
          <p className="price big">{money(price, product.currency)}</p>
          {product.description && <p>{product.description}</p>}
          {product.curated && (
            <p className="note">
              Curated piece — 100% authentic, ordered for you from {product.brand}'s official store and delivered within {curatedLeadTime}.
            </p>
          )}
          {product.variants?.length > 1 && (
            <div className="variant-picker">
              <p><strong>Colour:</strong> {color || 'Select a colour'}</p>
              <div className="color-swatches" role="group" aria-label="Available colours">
                {product.variants.map((variant) => (
                  <button
                    key={variant.id}
                    type="button"
                    className={`color-swatch${variant.id === selectedVariantId ? ' active' : ''}${variant.available ? '' : ' unavailable'}`}
                    style={{ '--swatch-color': swatchColor(variant.color) }}
                    onClick={() => {
                      setSelectedVariantId(variant.id);
                      setActive(0);
                      setQty(1);
                    }}
                    disabled={!variant.available}
                    aria-label={`${variant.color}${variant.available ? '' : ', sold out'}`}
                    aria-pressed={variant.id === selectedVariantId}
                    title={`${variant.color}${variant.available ? '' : ' — sold out'}`}
                  />
                ))}
              </div>
            </div>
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
              <button onClick={() => setQty((q) => Math.min(stock, q + 1))} disabled={qty >= stock} aria-label="Increase quantity">+</button>
            </div>
            <button className="btn" disabled={stock <= 0} onClick={() => add(cartProduct, qty)}>
              Add to cart
            </button>
          </div>
        </div>
      </div>
      <Reviews product={product} />
    </div>
  );
}
