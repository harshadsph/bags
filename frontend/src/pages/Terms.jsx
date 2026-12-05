import { Link } from 'react-router-dom';
import { useSeo } from '../seo.js';

export default function Terms() {
  useSeo({
    title: 'Terms & Curation Disclosure | Mason Rouge',
    description: 'Read how Mason Rouge curates products, sources orders, and explains pricing, brand relationships, delivery estimates, and seller policies.',
    canonicalPath: '/terms',
  });

  return (
    <div className="legal">
      <Link to="/" className="back">
        ← Back to shop
      </Link>
      <h1>Terms &amp; curation disclosure</h1>
      <p className="muted">Last updated: November 21, 2026</p>

      <section>
        <h2>Our curation service</h2>
        <p>
          Mason Rouge curates premium products from independent brand and retailer websites. When a product is
          marked as curated, we source it from the brand&apos;s or retailer&apos;s official website on your behalf and
          arrange delivery to you.
        </p>
      </section>

      <section>
        <h2>Pricing and platform service charge</h2>
        <p>
          Curated product prices include a platform service charge for product discovery, curation, ordering,
          coordination, and customer support. This charge is part of the displayed product price and is not a fee
          charged by the brand or retailer.
        </p>
      </section>

      <section>
        <h2>Brand relationship and authenticity</h2>
        <p>
          Mason Rouge is an independent curation service and is not affiliated with, endorsed by, or an official
          reseller of the brands shown on this site unless expressly stated. We aim to purchase curated products
          through official brand or retailer websites. Product availability, specifications, warranties, returns,
          and other policies may be governed by the original seller&apos;s terms.
        </p>
      </section>

      <section>
        <h2>Orders and delivery</h2>
        <p>
          A curated item is ordered after you place your order with us and may have a longer delivery time than an
          in-stock item. The estimated lead time shown on the product page is an estimate, not a guarantee. We will
          contact you if the requested product becomes unavailable or the expected timing materially changes.
        </p>
      </section>

      <section>
        <h2>Acceptance</h2>
        <p>
          By placing an order, you confirm that you have read and accepted these terms and the product-specific
          curation disclosure shown at checkout.
        </p>
      </section>

      <p className="legal-contact">
        Questions about a curated product? Contact us before ordering so we can clarify its source, estimated
        delivery timing, and applicable seller policies.
      </p>
    </div>
  );
}
