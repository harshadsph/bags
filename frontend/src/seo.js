import { useEffect } from 'react';

const SITE_URL = (import.meta.env.VITE_SITE_URL || 'https://masonrouge.com').replace(/\/+$/, '');

function setMeta(attribute, key, content) {
  let element = document.head.querySelector(`meta[${attribute}="${key}"]`);
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attribute, key);
    document.head.append(element);
  }
  element.setAttribute('content', content);
}

export function useSeo({
  title,
  description,
  canonicalPath = '/',
  robots = 'index,follow',
  image,
  structuredData,
}) {
  const structuredDataJson = structuredData ? JSON.stringify(structuredData) : '';

  useEffect(() => {
    const canonicalUrl = new URL(canonicalPath, `${SITE_URL}/`).href;
    document.title = title;
    setMeta('name', 'description', description);
    setMeta('name', 'robots', robots);
    setMeta('property', 'og:site_name', 'Mason Rouge');
    setMeta('property', 'og:type', canonicalPath.startsWith('/product/') ? 'product' : 'website');
    setMeta('property', 'og:title', title);
    setMeta('property', 'og:description', description);
    setMeta('property', 'og:url', canonicalUrl);
    setMeta('property', 'og:image', image || '');
    setMeta('name', 'twitter:card', image ? 'summary_large_image' : 'summary');
    setMeta('name', 'twitter:title', title);
    setMeta('name', 'twitter:description', description);

    let canonical = document.head.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.append(canonical);
    }
    canonical.href = canonicalUrl;

    let script = document.head.querySelector('script#page-structured-data');
    if (structuredDataJson) {
      if (!script) {
        script = document.createElement('script');
        script.id = 'page-structured-data';
        script.type = 'application/ld+json';
        document.head.append(script);
      }
      script.textContent = structuredDataJson;
    } else {
      script?.remove();
    }
  }, [title, description, canonicalPath, robots, image, structuredDataJson]);
}

export { SITE_URL };
