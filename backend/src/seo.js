const DEFAULT_SITE_URL = 'https://masonrouge.com';

export function normalizeSiteUrl(value = DEFAULT_SITE_URL) {
  const parsed = new URL(value);
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('PUBLIC_SITE_URL must use HTTP or HTTPS');
  }
  return parsed.origin;
}

export function buildRobotsTxt(siteUrl) {
  return `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`;
}

export function buildSitemapXml(products, siteUrl) {
  const urls = [`${siteUrl}/`, `${siteUrl}/terms`];
  for (const product of products) {
    urls.push(`${siteUrl}/product/${encodeURIComponent(product.id)}`);
  }
  const entries = urls.map((url) => `  <url><loc>${escapeXml(url)}</loc></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`;
}

export function renderSeoDocument(document, pathname, product, siteUrl) {
  let title = 'Mason Rouge | Curated Premium Leather Bags';
  let description = 'Discover curated premium leather bags for women and men from independent brands and official stores.';
  let canonicalPath = pathname;
  let robots = 'index,follow';
  let status = 200;
  let structuredData;
  let noScriptContent = '';
  let socialImage;

  if (pathname === '/') {
    title = 'Mason Rouge | Curated Premium Leather Bags';
    description = 'Discover curated premium leather bags for women and men from independent brands and official stores. Shop the Mason Rouge edit.';
    canonicalPath = '/';
    structuredData = [
      { '@context': 'https://schema.org', '@type': 'Organization', name: 'Mason Rouge', url: `${siteUrl}/` },
      { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Mason Rouge', url: `${siteUrl}/` },
    ];
  } else if (pathname === '/terms') {
    title = 'Terms & Curation Disclosure | Mason Rouge';
    description = 'Read how Mason Rouge curates products, sources orders, and explains pricing, brand relationships, delivery estimates, and seller policies.';
  } else if (pathname.startsWith('/product/')) {
    if (!product) {
      title = 'Product Not Found | Mason Rouge';
      description = 'This product could not be found in the Mason Rouge catalogue.';
      robots = 'noindex,follow';
      status = 404;
    } else {
      title = `${product.name}${product.brand ? ` by ${product.brand}` : ''} | Mason Rouge`;
      description = product.description || `${product.name}${product.brand ? ` by ${product.brand}` : ''}. ${product.category} bag curated by Mason Rouge.`;
      description = description.slice(0, 300);
      const productUrl = new URL(pathname, `${siteUrl}/`).href;
      const image = product.image || product.images?.[0];
      if (image) {
        try {
          const parsed = new URL(image, `${siteUrl}/`);
          if (['http:', 'https:'].includes(parsed.protocol)) socialImage = parsed.href;
        } catch {
          socialImage = undefined;
        }
      }
      const variant = product.variants?.find((item) => item.available) || product.variants?.[0];
      const price = variant?.price ?? product.price;
      const available = variant ? variant.available : product.stock > 0;
      structuredData = {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: product.name,
        description,
        sku: product.id,
        ...(product.brand ? { brand: { '@type': 'Brand', name: product.brand } } : {}),
        image: [...new Set([...(product.images || []), product.image].filter(Boolean))],
        offers: {
          '@type': 'Offer',
          url: productUrl,
          priceCurrency: variant?.currency || product.currency,
          price: Number(price).toFixed(2),
          availability: available ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
        },
      };
      noScriptContent = `<noscript><article><h1>${escapeHtml(product.name)}</h1><p>${escapeHtml(product.brand || '')}${product.category ? ` · ${escapeHtml(product.category)}` : ''}</p><p>${escapeHtml(description)}</p><p>${escapeHtml(formatPrice(price, variant?.currency || product.currency))}</p></article></noscript>`;
    }
  } else if (
    pathname === '/checkout' ||
    pathname === '/admin' ||
    pathname === '/admin/orders' ||
    /^\/order\/[^/]+$/.test(pathname)
  ) {
    robots = 'noindex,nofollow';
  } else {
    title = 'Page Not Found | Mason Rouge';
    description = 'The requested page could not be found.';
    robots = 'noindex,follow';
    status = 404;
  }

  const canonicalUrl = new URL(canonicalPath, `${siteUrl}/`).href;
  const head = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}">`,
    `<meta name="robots" content="${robots}">`,
    `<link rel="canonical" href="${escapeHtml(canonicalUrl)}">`,
    '<meta property="og:site_name" content="Mason Rouge">',
    `<meta property="og:type" content="${pathname.startsWith('/product/') ? 'product' : 'website'}">`,
    `<meta property="og:title" content="${escapeHtml(title)}">`,
    `<meta property="og:description" content="${escapeHtml(description)}">`,
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}">`,
    ...(socialImage ? [`<meta property="og:image" content="${escapeHtml(socialImage)}">`] : []),
    `<meta name="twitter:card" content="${socialImage ? 'summary_large_image' : 'summary'}">`,
    ...(structuredData ? [`<script id="page-structured-data" type="application/ld+json">${safeJson(structuredData)}</script>`] : []),
  ].join('\n    ');

  const cleaned = document
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<meta\b[^>]*(?:name|property)=["'](?:description|robots|og:[^"']+|twitter:[^"']+)["'][^>]*>/gi, '')
    .replace(/<link\b[^>]*rel=["']canonical["'][^>]*>/gi, '')
    .replace(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi, '');
  const withHead = cleaned.replace('</head>', `    ${head}\n  </head>`);
  const withContent = noScriptContent
    ? withHead.replace('<div id="root"></div>', `<div id="root">${noScriptContent}</div>`)
    : withHead;

  return { document: withContent, status };
}

function formatPrice(value, currency) {
  if (!Number.isFinite(Number(value)) || !currency) return '';
  return `${currency} ${Number(value).toFixed(2)}`;
}

function safeJson(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
