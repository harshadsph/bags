import { useState } from 'react';
import BagArt from './BagArt.jsx';

// Real product photo when available, falling back to the vector illustration.
export default function ProductImage({ product, src = product.image, className = '', zoomable = false }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <BagArt product={product} className={className} />;
  if (!zoomable) {
    return <img className={`product-img ${className}`} src={src} alt={product.name} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
  }

  const handlePointerMove = (event) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - bounds.left) / bounds.width) * 100;
    const y = ((event.clientY - bounds.top) / bounds.height) * 100;
    event.currentTarget.style.setProperty('--zoom-x', `${x}%`);
    event.currentTarget.style.setProperty('--zoom-y', `${y}%`);
  };

  return (
    <div className="product-zoom" onPointerMove={handlePointerMove}>
      <img className={`product-img ${className}`} src={src} alt={product.name} loading="eager" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      <span className="product-zoom-hint" aria-hidden="true">Move to zoom</span>
    </div>
  );
}
