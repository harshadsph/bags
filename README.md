# Mason Rouge — Premium Leather Bags

A lightweight e-commerce SPA for premium leather bags (white / red / black theme).

**Business model — curated resale, no inventory:** the scanner pulls premium leather bags from brands' official online stores into the home-page catalogue, priced in **SGD** with a configurable markup. Shoppers buy through the Mason Rouge cart; each order shows you (in `/admin`) exactly where to buy the item and what it costs at source, so you purchase it from the brand and forward it to the customer.

- **frontend/** — React 19 + Vite + React Router SPA, mobile-first and responsive.
- **backend/** — Zero-dependency Node.js API (built-in `http` module only) with JSON-file storage.

## Features
- Home page = the full catalogue (curated bags + any of your own stock), filtered by **Women / Men**, **category**, **brand**, search and sort (all reflected in the URL), 24 at a time with "Show more".
- Product page with real product photos (image gallery), Shopify colour swatches where the retailer exposes colour variants, variant-specific price and availability, brand, and a "made to order · ships in 7–14 business days" note for curated pieces.
- **Ratings & reviews** on every product page, collected from the review platforms the brands' own stores use (Judge.me, Stamped, Okendo, schema.org) plus the brand's **Trustpilot** store rating, always labelled with their source. Product cards show `★ 4.8 (101)` and "Top rated" sorts by rating, then review count.
- Slide-in **shopping cart** (persisted in `localStorage`), checkout and order confirmation.
- Stripe-hosted card checkout: prices and selected colour variants are validated on the server, orders are marked paid only after a verified Stripe webhook or session check, and in-house stock is decremented only after payment succeeds.
- Retailer, source URL and source cost are **never sent to shoppers** — they are stored only on the order for fulfilment.
- **`/admin`** (token-protected): scan report, a "Rescan retailers" button and a **Stripe on/off toggle**. With Stripe off, checkout still works: orders are placed with payment status `manual`, stock is reserved, you are notified, and you collect payment from the customer yourself.
- **`/admin/orders`** (token-protected): a dedicated order table with status filters, order counts, editable progress status, and expandable customer and fulfilment details.

## Run locally
Requires Node.js 20+.

```bash
npm run install:all      # installs frontend deps (backend has none)

export ADMIN_TOKEN="$(openssl rand -hex 32)"
echo "$ADMIN_TOKEN"
npm run dev:api          # API on http://localhost:4000
npm run dev:web          # SPA on http://localhost:5173 (proxies /api to :4000)
```

Production: `npm run build && ADMIN_TOKEN=... STRIPE_SECRET_KEY=... STRIPE_WEBHOOK_SECRET=... npm start` — the backend serves `frontend/dist` and the API on one port. Without `ADMIN_TOKEN` the admin page and scan endpoint are disabled; without the Stripe keys, online checkout is disabled.

## New-order notifications

You are alerted as soon as an order is confirmed **paid** (not when checkout is merely started), or placed while Stripe is switched off in `/admin`. Each channel is optional and independent; notification failures are logged and never block checkout.

| Channel | Where | What you get |
| --- | --- | --- |
| Chat webhook | Slack, Discord or Teams | Order ID, customer, total, what to fulfil, link to `/admin/orders` |
| Email | Any SMTP provider | Same details plus the shipping address |
| Admin page | `/admin/orders` (browser) | Banner, tab-title count and optional desktop notification |

Set the variables below in `backend/.env` locally, or `/etc/maison-rouge.env` on Lightsail, then restart the service.

### Chat webhook

| Variable | Description |
| --- | --- |
| `NOTIFY_WEBHOOK_URL` | Incoming-webhook URL (Slack, Discord or Teams) |

### Email (SMTP)

| Variable | Required | Description |
| --- | --- | --- |
| `NOTIFY_EMAIL_TO` | Yes | Recipient; comma-separate for several |
| `SMTP_HOST` | Yes | e.g. `smtp.gmail.com` |
| `SMTP_PORT` | No | `465` = TLS, anything else uses STARTTLS (default `587`) |
| `SMTP_USER` / `SMTP_PASS` | Usually | SMTP login (Gmail needs an app password) |
| `NOTIFY_EMAIL_FROM` | No | Sender, e.g. `Mason Rouge <shop@example.com>`; defaults to `SMTP_USER` |

Works with any SMTP provider (Gmail, SES, SendGrid, …). Credentials are never sent unencrypted.

#### Troubleshooting email

1. Send a test email with the same settings the server uses: `npm run email:test` (locally, from the repo root). On Lightsail, run it with the service's environment: `cd /opt/maison-rouge/app && sudo bash -c 'set -a; . /etc/maison-rouge.env; set +a; npm run email:test'`. It prints the settings it found (password masked) and a hint for the error.
2. Check the server log for `Order email failed for #…`: `sudo journalctl -u maison-rouge -n 200 --no-pager | grep -i "email\|notification"`.
3. If you see `SMTP timeout`, test the port: `nc -v smtp.gmail.com 587` should print a line starting with `220`. AWS Lightsail and EC2 block outbound port 25 by default; ports 587/465 normally work, but some networks, VPNs and providers block them too. Try `SMTP_PORT=465`.
4. If you see `535` (login rejected) with Gmail, `SMTP_PASS` must be an app password (Google Account → Security → 2-Step Verification → App passwords).
5. After editing `/etc/maison-rouge.env`, restart the service: `sudo systemctl restart maison-rouge`.

### Admin page alerts

No configuration needed. While `/admin/orders` is open it checks every 30 seconds, shows a banner and updates the tab title. Click **Enable desktop notifications** to also get browser pop-ups.

## Stripe payments

1. Create and activate a Stripe account for the Singapore-registered business, then use **test mode** first. The store currency is SGD; payment card details are entered on Stripe-hosted Checkout and are never handled by this app.
2. Keep the Stripe secret key in the server environment only. For local testing, add `STRIPE_SECRET_KEY=sk_test_...` and `STRIPE_WEBHOOK_SECRET=whsec_...` to the ignored `backend/.env`; never put either value in frontend files or commit it.
3. In Stripe Dashboard, create a webhook endpoint at `https://masonrouge.com/api/stripe/webhook` and subscribe to `checkout.session.completed`, `checkout.session.expired`, `checkout.session.async_payment_failed`, and `checkout.session.async_payment_succeeded`. Store its signing secret as `STRIPE_WEBHOOK_SECRET`.
4. Configure both `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in `/etc/maison-rouge.env` on Lightsail, then restart the service. Stripe webhooks need public HTTPS access to the exact endpoint above.
5. Test a complete checkout using Stripe's documented test card details in test mode. Verify the customer returns to an order page showing **Payment confirmed**, and the order appears in `/admin/orders` with payment status `paid`. Also test cancel and failed/expired payments; these must not be fulfilable as paid orders.
6. When you're ready to accept real money, complete Stripe's account verification and payout setup, switch the server to the live secret key, and register a live-mode webhook endpoint to obtain its live signing secret. Keep live keys private and never test with real card details.

The application requests card payments through Stripe Checkout. Checkout sessions expire after 30 minutes. Do not treat the browser redirect alone as proof of payment: fulfil orders only after the admin shows `paid`. The backend verifies Stripe webhook signatures and checks the session's order reference, currency, and amount. Configure your tax, shipping, refund, privacy, and customer-support policies in accordance with your business and Singapore's requirements before taking live payments; this application does not calculate tax or automate refunds.

## Search and AI discovery

- The backend serves `robots.txt` and a sitemap generated from the current product catalogue. The sitemap includes the shop, terms, and product pages; checkout, order, and admin routes are marked `noindex`.
- Product requests receive server-generated titles, descriptions, canonical URLs, Open Graph metadata, Product structured data, and a no-JavaScript product summary. The React app updates the page metadata when navigating without a full reload.
- `frontend/public/llms.txt` is an optional plain-text guide for AI crawlers; it is supplementary and does not replace public crawlable pages or the sitemap.
- Set `PUBLIC_SITE_URL=https://masonrouge.com` in the production service environment. It controls canonical URLs and the sitemap/robots host. The site must be publicly reachable over HTTPS for crawlers to use these resources.
- After deployment, verify `https://masonrouge.com/`, `/robots.txt`, `/sitemap.xml`, and a live `/product/<id>` URL return the expected content. Submit the sitemap in Google Search Console and Bing Webmaster Tools, then monitor indexing and crawl errors.

The product schema intentionally does not mark up ratings collected from other retailers as Mason Rouge customer reviews. Keep product prices, availability, descriptions, and any future business/contact details accurate and current.

## Deploy updates to AWS Lightsail

The Node backend serves the built React frontend, so both deploy together on the Lightsail instance. These steps assume the app is installed at `/opt/maison-rouge/app`, runs as the `maison-rouge` systemd service, and stores runtime JSON data outside the Git checkout using `DATA_DIR`.

### 1. Push the changes from your computer

Commit and push only the source files and dependency lockfile you intend to deploy. Do not commit `backend/.env`, admin tokens, or real customer/order data.

```bash

git add .
git diff --cached --stat
git commit -m "Use public npm registry in frontend lockfile"
git push
```

The frontend lockfile must resolve packages from the public `registry.npmjs.org` registry. If it still contains private registry URLs, update and push the lockfile first; changing npm's `--registry` option alone does not replace URLs already recorded in the lockfile.

### 2. Pull and build on Lightsail

Connect to the instance, then pull the pushed commit:

```bash
ssh -i /path/to/LightsailDefaultKey.pem ubuntu@<LIGHTSAIL_IP>
cd /opt/maison-rouge/app
git status --short
git pull --ff-only
```

If `git status` shows unexpected server-side changes, stop and investigate rather than resetting or cleaning the checkout. Runtime data should remain in `DATA_DIR`, not in the code directory.

Install the exact frontend dependencies from the lockfile and build the site:

```bash
npm --prefix frontend ci --registry=https://registry.npmjs.org/ --userconfig=/dev/null
npm run build
```

The backend has no npm dependencies to install. Do not restart the service if the install or build fails.

### 3. Restart and verify

Before using the domain for customers or search indexing, point the domain's DNS records to the Lightsail instance, configure the web proxy to redirect HTTP to HTTPS and proxy the canonical hostname to `127.0.0.1:4000`, and install a valid TLS certificate. Set `PUBLIC_SITE_URL=https://masonrouge.com` in `/etc/maison-rouge.env`, and allow inbound ports 80 and 443 in the Lightsail firewall. Keep port 4000 closed to public traffic.

```bash
sudo systemctl restart maison-rouge
sudo systemctl status maison-rouge --no-pager
curl -fsS http://127.0.0.1:4000/api/health
```

The health check should return `{"ok":true}`. If the service is not healthy, inspect its logs:

```bash
sudo journalctl -u maison-rouge -n 100 --no-pager
```

For initial testing, an IP-only deployment can be accessed at `http://<LIGHTSAIL_IP>` with the proxy and inbound HTTP configured. IP-only access uses unencrypted HTTP: use it for testing, not for admin sign-in or sensitive customer data. Do not submit the site to search engines until the canonical HTTPS domain and certificate are working.

### Rotate the admin token on Lightsail

Rotate the token immediately if it was exposed or shared. The systemd service reads it from `/etc/maison-rouge.env`.

1. On the Lightsail instance, generate a new token and copy it securely:

   ```bash
   openssl rand -hex 32
   ```

2. Edit the service environment file:

   ```bash
   sudo nano /etc/maison-rouge.env
   ```

   Replace the existing `ADMIN_TOKEN` value with the new token, using `ADMIN_TOKEN=<new-token>` with no `export`. Do not add a second `ADMIN_TOKEN` line or commit the value to Git.

3. Restart the service so it loads the new value:

   ```bash
   sudo systemctl restart maison-rouge
   sudo systemctl status maison-rouge --no-pager
   ```

4. In the browser on the admin site, clear the token cached for that tab in DevTools Console and reload:

   ```js
   sessionStorage.removeItem('maison-rouge-admin');
   location.reload();
   ```

   Sign in with the new token. Do not use the admin page over IP-only HTTP: the token is sent unencrypted. Configure HTTPS before signing in, and rotate again if you have already used the token over public HTTP.

## Pricing & settings
[`backend/data/settings.json`](backend/data/settings.json):

| Key | Default | Meaning |
|---|---|---|
| `currency` | `SGD` | Store currency |
| `markupPercent` | `20` | Markup after currency conversion; capped at 20% |
| `shipping.flat` / `shipping.freeOver` | `25` / `500` | Shipping fee and free-shipping threshold (store currency) |
| `curated.maxQtyPerOrder` | `3` | Max units of one curated item per order |
| `curated.leadTime` | `7–14 business days` | Shown on product, checkout and confirmation pages |
| `fallbackRates` | USD/GBP/EUR | Used only if live FX rates couldn't be fetched during the scan |

Retail item price = `floor to cents((sourcePrice ÷ FX rate) × (1 + min(markupPercent, 20)/100))`. This keeps the item price at or below 20% above the converted retailer price. Shipping is calculated separately at checkout. Live rates come from open.er-api.com at scan time and are stored with the scan. Prices are recomputed when the server starts and after every scan, so after editing `settings.json` just restart the server.

The catalogue is curated-only: `backend/data/products.json` holds the category list and an empty `products` array. If you ever hold your own stock, add items there (they are stock-tracked and decremented on order).

## API
| Method | Path | Notes |
|---|---|---|
| GET | `/api/settings` | currency, shipping rules, curated lead time |
| GET | `/api/categories` | only categories that currently have products |
| GET | `/api/brands` | |
| GET | `/api/products?category=&gender=&brand=&q=&sort=` | sort: `featured`, `price-asc`, `price-desc`, `rating` |
| GET | `/api/products/:id` | includes `reviews: { platform, summary:{rating,count}, items[], store }` |
| POST | `/api/orders` | `{ items:[{id,variantId?,qty}], customer:{name,email,address} }` (`variantId` is required for products with color variants) |
| GET | `/api/admin/orders` | admin* |
| PATCH | `/api/admin/orders/:id` | admin*, `{ status }` |
| GET | `/api/admin/scan` | admin*, last product and review scan reports |
| POST | `/api/admin/scan` | admin*, starts a rescan in the background |
| GET | `/api/admin/trends` | admin*, latest market-trend report |
| POST | `/api/admin/trends` | admin*, runs the trend agent in the background |

\* requires `Authorization: Bearer $ADMIN_TOKEN`.

Environment variables: `PORT` (4000), `ADMIN_TOKEN`, `SCAN_INTERVAL_HOURS` (0 = off), `TREND_INTERVAL_HOURS` (0 = off), `LLM_API_KEY` / `LLM_BASE_URL` / `LLM_MODEL` (see [Market-trend agent](#market-trend-agent)), `DATA_DIR`. They can also be put in `backend/.env` (git-ignored), which the server and CLIs load automatically. Variables set in the shell take precedence.

## Web scanner (the USP)
Configure retailer pages in [`backend/data/sources.json`](backend/data/sources.json), then run `npm run scan` (or use **Rescan retailers** in `/admin`, or set `SCAN_INTERVAL_HOURS`). Restart the server after a CLI scan; admin/interval scans refresh the catalogue automatically.

Two source types are supported:
- **`shopify`** — reads the store's public `/collections/<handle>/products.json` feed (currency auto-detected from `/meta.json`, sold-out items skipped, thumbnails requested at 480px). Most independent premium leather brands run on Shopify, so this is the most reliable option.
- **`jsonld`** (default) — reads the **schema.org `Product` JSON-LD** embedded in a listing page (handles `@graph`, `ItemList`, `ProductGroup`).

For Shopify products with an explicit colour option, the scanner retains each colour's variant ID, price, availability and variant-specific images. Shoppers select a colour on the product page; the cart keeps each colour as a separate line, and checkout revalidates the selected variant and price. Products with additional selectable options (such as both colour and size) do not show a colour-only picker, since the other option would also need a selection. JSON-LD products keep their existing behaviour unless the retailer publishes them as separate product listings.

After deploying this support, rescan retailers from `/admin` (or run `npm run scan`) to refresh cached products; existing scan data does not yet include variant details.

For every source the scanner checks `robots.txt` first, waits 2 s between requests, identifies itself with a bot User-Agent, keeps only in-stock items with an image that look like **leather bags**, classifies them as women / men / unisex and into a category (handbags, totes, crossbody, clutches, backpacks, briefcases, travel, wallets), caps each source at `maxItems` (default 12) and interleaves brands so no single store dominates. Results are stored in `data/external.json`.

Source options: `id`, `name`, `type`, `urls[]`, `gender` (fallback when it can't be detected), `currency` (override), `maxItems`, `enabled`, `assumeLeatherBags` (skip keyword filtering).

Pre-configured feeds (verified Nov 2026): Mansur Gavriel, DeMellier, Polène, Cuyana, Von Baer, Portland Leather Goods (women); Bennett Winch, Von Baer, Saddleback Leather, Leatherology, Carl Friedrik (men); Mahi Leather (unisex). Large marketplaces such as Farfetch and Coach block bots (HTTP 403) and are not included.

> ⚠️ **Legal note — read before going live:** Reselling other brands' products using their photos and descriptions needs their permission. Product images and copy are copyrighted, many retailers' Terms of Service prohibit scraping and resale, and brands may refuse orders that look like reselling (or void the warranty). Before launch, get written agreements (wholesale / dropship / authorised-reseller) with each brand, or switch to an **affiliate model** (Awin, Rakuten, CJ, brand partner programmes) where you link out and earn commission. Also check Singapore requirements for import GST, consumer-protection disclosures (state clearly that items are sourced from the brand and the delivery time), and returns.

## Market-trend agent
`npm run trends` (or **Run trend agent** in `/admin`, or `TREND_INTERVAL_HOURS`) runs an agent that finds emerging leather-bag trends, estimates demand for each and points the scanner at them. It runs in four steps:

1. **Collect.** Reads public RSS/Atom feeds from fashion publishers (PurseBlog, BoF, Vogue, Harper's Bazaar, ELLE, WWD, Who What Wear…) and keeps the articles about bags and leather, storing only the headline, a short snippet, the date and the link. Articles are kept in `data/trend-docs.json` across runs for the lookback window, so momentum builds up over time. It also reads monthly **Wikipedia pageviews** (open data) as a stand-in for search interest, and the **store-wide Shopify feeds** of every brand in `sources.json` to see what brands are launching.
2. **Extract.** An LLM reads the articles and returns trends as JSON, each with a type (silhouette, material, colour, detail, theme or brand), shopper keywords, a summary, a sentiment score and the ids of the articles it is based on. Output that doesn't follow the schema or cites made-up article ids is dropped. A built-in fashion lexicon also runs: it's the fallback when no LLM is configured or the call fails, and it catches trends the LLM misses. The two result sets are merged.
3. **Evaluate demand.** Each trend gets a **0–100 demand score** built from:
   - buzz: number of articles and distinct publications
   - momentum: the last 14 days against the earlier part of the lookback, adjusted by sentiment
   - search interest: Wikipedia growth relative to the median of the baseline articles, so site-wide traffic swings cancel out
   - brand launches in the last 90 days
   - customer demand: review volume and rating plus order units for matching bags we already sell

   If a signal is missing, its weight is spread over the others. The report also shows the change since the last run, a confidence level, the price band in SGD and a recommendation: *Expand range*, *Promote*, *Test & watch* or *Low priority* (brands get *Consider sourcing* or *Monitor*; themes get *Run campaign* or *Monitor*).
4. **Trend-driven scan.** For the strongest product trends (silhouette, material, colour, detail; score ≥ `minDemandScore`), the agent picks in-stock leather bags that match the trend from the brands' full stores, beyond the configured collections. Newest launches come first, with caps per trend and per store. The picks are saved to `data/trend-picks.json`, merged into the catalogue (and the review scan), and every matching bag gets a **Trending** badge and is listed first under "Featured". Talked-about brands that aren't configured are listed as *Brands to consider*. They are never scanned automatically.

`npm run trends -- --dry-run` writes the report without changing the catalogue. Output: `data/trends.json` (the latest report, also shown in `/admin`) and `data/trends-history.json` (score snapshots for each run).

**LLM configuration** (any OpenAI-compatible Chat Completions API: OpenAI, Azure OpenAI, GitHub Models, Ollama, LM Studio…):

| Env var | Default | |
|---|---|---|
| `LLM_API_KEY` (or `OPENAI_API_KEY`) | — | Without a key the lexicon is used (a local `LLM_BASE_URL` needs no key) |
| `LLM_BASE_URL` | `https://api.openai.com/v1` | e.g. `http://localhost:11434/v1` for Ollama |
| `LLM_MODEL` | `gpt-4o-mini` | |

Only public headlines and snippets are sent to the LLM; no customer or order data. Feeds, Wikipedia articles, lookback, batch size, score weights and automation limits (`minDemandScore`, `maxTrends`, `maxItemsPerTrend`, `maxItemsPerSource`, `storePages`) are set in [`backend/data/trend-sources.json`](backend/data/trend-sources.json).

Sources left out on purpose: Google News, Reddit and DuckDuckGo (their robots.txt disallows bots) and Bing News RSS (its terms forbid commercial use). robots.txt is checked before every request, and requests are spaced 1.5 s apart. The legal note above applies to trend picks as well.

## Ratings & reviews
`npm run scan` also collects reviews after the products (`npm run scan -- --reviews-only` to refresh just the reviews, ~5 min). For each curated bag it opens the brand's product page and detects which review platform the store uses:

| Platform | Brands (Nov 2026) | How |
|---|---|---|
| Judge.me | Cuyana, Portland Leather, Saddleback | public widget endpoint (`judge.me/reviews/reviews_for_widget`) |
| Stamped | Von Baer, Mahi Leather | public widget endpoint (`stamped.io/api/widget/reviews`) |
| Okendo | Carl Friedrik | reviews server-rendered in the product page (Okendo's API disallows bots in robots.txt, so it isn't called) |
| schema.org JSON-LD | Leatherology | `aggregateRating` / `review` in the product page |
| Trustpilot (store rating) | Bennett Winch, Mahi Leather | public TrustBox data |

Mansur Gavriel, DeMellier and Polène publish no product reviews; Bennett Winch only has its Trustpilot store rating. Up to 5 recent reviews per bag are stored in `data/reviews.json` together with the average and total count; robots.txt is respected and requests are spaced 1 s apart. Store-wide scores (e.g. Trustpilot in product JSON-LD) are never shown as a product rating.

> ⚠️ Reviews are written by customers of the **brand's** store, not of Mason Rouge. The product page always says so and names the platform; keep it that way (presenting them as your own reviews would mislead consumers under Singapore's CPFTA). Review text is the reviewers'/platforms' content — check each platform's terms or ask the brand before going live.

## Social media kit
`marketing/` renders ready-to-post images and short videos from the **live catalogue** (real product photos, prices, ratings and screenshots of the site) using headless Chromium + ffmpeg:

```bash
npm --prefix marketing install        # once: Playwright + ffmpeg-static
npx --prefix marketing playwright install chromium
MR_URL=http://localhost:4000 SHOP_LINK=https://masonrouge.com npm run marketing   # server must be running
```

Output in `marketing/out/` (regenerate after every scan so prices and ratings stay current):

| File | Size | Use |
|---|---|---|
| `images/instagram-post-collection`, `-womens-edit`, `-mens-edit` | 1080×1080 | Instagram/Facebook feed, WhatsApp chats |
| `images/instagram-carousel-1…5` | 1080×1350 | Instagram carousel: top-rated bags with rating + source |
| `images/story-spotlight`, `website-showcase-story` | 1080×1920 | Instagram/Facebook Stories, WhatsApp Status, LINE VOOM |
| `images/website-showcase` | 1080×1080 | "Now online" launch post (laptop + phone mock-up) |
| `images/line-collection` | 1040×1040 | LINE Official Account rich message / broadcast |
| `images/link-preview` | 1200×630 | `og:image` link preview for WhatsApp/LINE/Facebook shares |
| `videos/reel-top-rated` | 1080×1920, 18 s | Reels, Stories, WhatsApp Status, LINE VOOM, TikTok |
| `videos/reel-website-tour` | 1080×1920, 15 s | Scrolling tour of the mobile site |
| `videos/feed-edits` | 1080×1080, 12 s | Feed video: women's edit → men's edit → CTA |
| `images/trend-story-<trend>` | 1080×1920 | **Trend stories**: Singapore lifestyle scenes with a fictional adult model and only real, trend-tagged catalogue bags (Instagram Stories, WhatsApp Status) |
| `videos/reel-trend-stories` | 1080×1920, ~19 s | All trend stories as one reel with a slow background zoom |
| `captions.md` | | Suggested captions and hashtags per platform, plus Instagram + WhatsApp copy for each trend story |

Videos are H.264/yuv420p MP4 with no audio (add a licensed/trending track in the app). `SHOP_LINK` is printed on CTAs (default "Link in bio"); pass asset names to render a subset, e.g. `npm run marketing -- reel-top-rated` or `npm run marketing -- trend-story reel-trend-stories`.

### Trend stories with AI-generated Singapore scenes
The stories are planned from the market-trend agent's latest report (`npm run trends` first; read from `backend/data/trends.json`, or the admin API when `ADMIN_TOKEN` is set). The generator takes the strongest silhouette/material/colour/detail trends that have at least 2 catalogue bags (S$100+, no wallets or small accessories). It adds a gift edit when "Gifting season" is trending, and matches each trend to a Singapore scene: Suede → Joo Chiat shophouses, Clutches → Marina Bay at blue hour, Minis → Haji Lane, Gifting → Orchard Road light-up, plus Gardens by the Bay, Jewel Changi, Raffles Place, Botanic Gardens and Chinatown.

Each scene features a **fictional adult model** in a Singapore setting, with styling tailored to the trend. AI creates the person and scene only; the generator overlays real product photos, so it never invents or alters a bag. Every featured bag, including those in the gift edit, must be tagged to a featured product trend. Set one of these in `backend/.env` (the generator loads it):

| Variable | Example | Notes |
|---|---|---|
| `IMAGE_API_KEY` (or `GEMINI_API_KEY`) | `AIza…` | Google AI Studio key → Gemini provider. An OpenAI key → OpenAI. Can reuse `LLM_API_KEY` when its configured endpoint is Gemini or OpenAI |
| `IMAGE_PROVIDER` | `gemini` / `openai` | Optional override |
| `IMAGE_MODEL` | `gemini-3.1-flash-image` (default), `imagen-4.0-generate-001`, `gpt-image-1` | Image model |
| `IMAGE_BASE_URL` | | Optional, for OpenAI-compatible gateways |
| `TREND_STORIES` | `4` | Max trend stories (the gift edit is extra) |
| `AI_FRESH` | `1` | Regenerate backgrounds instead of reusing the cache |

Generated scenes are cached in `marketing/out/backgrounds/` (one paid call per scene/prompt). To use your **own photo** instead, save it as `marketing/backgrounds/<scene-id>.jpg` (e.g. `marina-bay.jpg`, `joo-chiat.jpg`): it always takes priority. With no key, or if the API is blocked (e.g. by a corporate proxy such as Zscaler), the stories render with a labelled placeholder gradient.

> Post responsibly: stories with AI scenes carry a small "AI-generated background" note; also switch on Instagram's **AI info** label. Showing public landmarks as scenery is fine, but don't imply the venue (e.g. Marina Bay Sands, Jewel) endorses the brand, and don't use their logos.

> ⚠️ The kit uses the brands' product photos and names, so the legal note above applies even more to advertising: get each brand's permission before posting, and keep the "reviews on <brand>'s official store" attribution on any rating you show.

## Tests
`npm test` — backend unit tests for JSON-LD/Shopify extraction, gender and category classification, URL sanitising, robots.txt rules, pricing, the Judge.me / Stamped / Okendo / JSON-LD review parsers, and the trend agent (feed parsing, keyword matching, LLM output validation and fallback, demand scoring, trend-scan planning).
