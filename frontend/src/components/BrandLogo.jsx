import { useState } from 'react';

// Brand favicon, falling back to the brand's initial.
export default function BrandLogo({ brand }) {
  const [failed, setFailed] = useState(false);
  if (!brand.domain || failed) return <span className="brand-logo brand-initial" aria-hidden="true">{brand.name[0]}</span>;
  return <img className="brand-logo" src={`https://www.google.com/s2/favicons?domain=${brand.domain}&sz=64`} alt="" loading="lazy" onError={() => setFailed(true)} />;
}
