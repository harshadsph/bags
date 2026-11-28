// Lightweight vector illustration so the catalogue looks good without hosting product photos.
// Replace with <img src={product.image}> once real photography is available.
const SHAPES = {
  handbags: { body: 'M30 70h140l-12 100H42z', handle: 'M60 70c0-45 80-45 80 0' },
  totes: { body: 'M25 65h150l-15 110H40z', handle: 'M55 65V40h25v25M120 65V40h25v25' },
  clutches: { body: 'M25 85h150v60H25z', handle: 'M25 85l75 35 75-35', onTop: true },
  crossbody: { body: 'M45 90h110v80H45z', handle: 'M52 95Q100-25 148 95' },
  backpacks: { body: 'M50 55q50-30 100 0v115H50z', handle: 'M80 45q20-30 40 0' },
  briefcases: { body: 'M20 70h160v100H20z', handle: 'M75 70V50h50v20' },
  travel: { body: 'M15 90q0-15 15-15h140q15 0 15 15v70H15z', handle: 'M70 75q30-40 60 0' },
  wallets: { body: 'M35 80h130v80H35z', handle: 'M35 105h130', onTop: true },
};

export default function BagArt({ product, className = '' }) {
  const shape = SHAPES[product.category] || SHAPES.handbags;
  const fill = product.colorHex || '#c8102e';
  const isLight = parseInt(fill.slice(1, 3), 16) > 200;
  const stroke = isLight ? '#111' : '#000';
  const handle = <path d={shape.handle} fill="none" stroke={shape.onTop ? (isLight ? '#111' : 'rgba(255,255,255,.35)') : stroke} strokeWidth={shape.onTop ? 3 : 6} strokeLinecap="round" />;
  return (
    <svg className={`bag-art ${className}`} viewBox="0 0 200 200" role="img" aria-label={product.name}>
      <rect width="200" height="200" fill={isLight ? '#f1f1f1' : '#fafafa'} />
      {!shape.onTop && handle}
      <path d={shape.body} fill={fill} stroke={stroke} strokeWidth="3" strokeLinejoin="round" />
      {shape.onTop && handle}
      <rect x="90" y={product.category === 'clutches' ? 112 : 95} width="20" height="10" rx="2" fill="#d4af37" />
    </svg>
  );
}
