// Generates social-media images and short videos for Mason Rouge from the live catalogue.
// Usage: MR_URL=http://localhost:4000 SHOP_LINK=https://masonrouge.com node generate.mjs [asset names…]
import { chromium } from 'playwright';
import ffmpegPath from 'ffmpeg-static';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { backgroundFor, imageConfig } from './ai-image.mjs';
import { loadTrendReport, planStories, promptFor, storyCopy } from './trend-stories.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
// Shares the backend's .env (ADMIN_TOKEN, IMAGE_*/LLM_* keys); variables already set in the shell win.
const ENV_FILE = path.join(ROOT, '..', 'backend', '.env');
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
const OUT = path.join(ROOT, 'out');
const TMP = path.join(OUT, '.tmp');
const SITE = (process.env.MR_URL || 'http://localhost:4000').replace(/\/$/, '');
const SHOP_LINK = process.env.SHOP_LINK || '';
const FPS = 30;
const RED = '#c8102e';
const only = process.argv.slice(2);

// ---------- data ----------
async function api(p) {
  const res = await fetch(SITE + p);
  if (!res.ok) throw new Error(`${p}: HTTP ${res.status}`);
  return res.json();
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const money = (value, currency) => {
  const text = new Intl.NumberFormat('en-SG', { style: 'currency', currency, maximumFractionDigits: value % 1 ? 2 : 0 }).format(value);
  return currency === 'SGD' ? text.replace('$', 'S$') : text;
};

// Catalogue thumbnails are 480px; the Shopify CDN serves any width, so ask for a sharper one.
function hiRes(url, width = 1200) {
  try {
    const u = new URL(url);
    if (u.hostname !== 'cdn.shopify.com') return url;
    u.searchParams.set('width', width);
    return u.href;
  } catch {
    return url;
  }
}

function distinctBrands(list, n) {
  const seen = new Set();
  const out = [];
  for (const p of list) {
    if (!p.image || seen.has(p.brand)) continue;
    seen.add(p.brand);
    out.push(p);
    if (out.length === n) break;
  }
  return out;
}

// ---------- shared markup ----------
const HELPERS = `
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (x) => 1 - Math.pow(1 - clamp(x), 3);
const easeInOut = (x) => { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const prog = (t, start, dur) => ease((t - start) / dur);
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
function rise(el, t, start, dist = 40, dur = 0.6) {
  const k = prog(t, start, dur);
  el.style.opacity = k;
  el.style.transform = 'translateY(' + (1 - k) * dist + 'px)';
}
function show(el, o) { el.style.opacity = o; el.style.visibility = o > 0 ? 'visible' : 'hidden'; }
`;

const baseCss = (w, h) => `
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${w}px;height:${h}px;overflow:hidden;background:#fff}
body{font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;color:#111;-webkit-font-smoothing:antialiased;position:relative}
img{display:block}
.full{position:absolute;inset:0}
.logo{font-weight:800;letter-spacing:.18em;white-space:nowrap}
.logo span{color:${RED}}
.on-dark{color:#fff}
.on-red{background:${RED};color:#fff}
.on-red .logo span{color:#111}
.eyebrow{text-transform:uppercase;letter-spacing:.16em;font-weight:700;color:${RED}}
.muted{color:#6b6b6b}
.cover{width:100%;height:100%;object-fit:cover}
.pf{position:relative;overflow:hidden;background:#f4f4f4}
.pf .fg{position:relative;width:100%;height:100%;object-fit:contain}
.tile{position:relative;background:#fff;overflow:hidden;border-radius:18px;min-height:0;display:flex;flex-direction:column;border:1px solid #eee}
.tile .pf{flex:1;min-height:0}
.chip{background:#fff;padding:14px 18px;display:flex;justify-content:space-between;align-items:baseline;gap:10px;font-size:21px}
.r{flex-shrink:0}
.chip b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.chip .price{color:${RED};font-weight:800;white-space:nowrap}
.stars{position:relative;display:inline-block;color:#ddd;letter-spacing:.06em;line-height:1;white-space:nowrap}
.stars span{position:absolute;left:0;top:0;overflow:hidden;color:${RED}}
.pill{display:inline-block;border-radius:999px;padding:22px 48px;font-weight:700}
.clamp2{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
`;

const doc = (w, h, body, css = '', script = '') =>
  `<!doctype html><html><head><meta charset="utf-8"><style>${baseCss(w, h)}${css}</style></head><body>${body}<script>${FILL_BG}${HELPERS}${script}</script></body></html>`;

// Whole product, never cropped; the frame is filled with the photo's own background colour (see FILL_BG).
const photo = (src, style = '', pad = 0) =>
  `<div class="pf" style="${style}"><img class="fg" crossorigin="anonymous" src="${esc(src)}" style="padding:${pad}px" alt=""></div>`;

// Samples each photo's corners: packshots get their own background colour as fill, lifestyle shots fill the frame.
const FILL_BG = `window.fillBg = () => document.querySelectorAll('.pf .fg').forEach((img) => {
  try {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const px = [[3, 3], [c.width - 4, 3], [3, c.height - 4], [c.width - 4, c.height - 4]].map(([x, y]) => g.getImageData(x, y, 1, 1).data);
    if (px.some((p) => p[3] < 200)) return (img.parentElement.style.background = '#f5f3f0'); // transparent PNG
    const spread = Math.max(...[0, 1, 2].map((k) => Math.max(...px.map((p) => p[k])) - Math.min(...px.map((p) => p[k]))));
    if (spread > 40) return Object.assign(img.style, { objectFit: 'cover', padding: '0' }); // lifestyle shot: fill the frame
    const avg = [0, 1, 2].map((k) => Math.round(px.reduce((s, p) => s + p[k], 0) / px.length));
    img.parentElement.style.background = 'rgb(' + avg.join(',') + ')';
  } catch { /* keep the default fill */ }
});`;
const logo = (size) => `<div class="logo" style="font-size:${size}px">MASON <span>ROUGE</span></div>`;
const stars = (v) => `<span class="stars"><span style="width:${(v / 5) * 100}%">★★★★★</span>★★★★★</span>`;
const tile = (p, ctx) =>
  `<div class="tile">${photo(hiRes(p.image, 800), '', 14)}<div class="chip"><b>${esc(p.brand)}</b><span class="price">${money(p.price, ctx.currency)}</span></div></div>`;
const reviewLine = (p) =>
  `${p.reviewCount.toLocaleString('en-US')} reviews on ${esc(p.brand)}'s official store${p.platform ? ` · via ${esc(p.platform)}` : ''}`;
const cta = (ctx) => esc(SHOP_LINK || 'Link in bio');

// ---------- image templates ----------
function collectionPost(list, ctx, { w, h, eyebrow, title }) {
  return doc(
    w,
    h,
    `<div style="display:flex;flex-direction:column;height:100%;padding:56px 56px 0">
      <div style="display:flex;justify-content:space-between;align-items:center">${logo(32)}<div class="eyebrow" style="font-size:20px">${esc(eyebrow)}</div></div>
      <h1 style="font-size:${Math.round(w * 0.054)}px;line-height:1.08;letter-spacing:-.01em;margin:30px 0 28px">${title}</h1>
      <div style="flex:1;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:16px;min-height:0">${list.map((p) => tile(p, ctx)).join('')}</div>
      <div style="margin:28px -56px 0;background:#111;color:#fff;padding:26px 56px;display:flex;justify-content:space-between;font-size:22px;gap:20px">
        <span>✓ Authentic · From official brand stores · Free shipping over ${money(ctx.freeOver, ctx.currency)}</span>
        ${SHOP_LINK ? `<b style="color:#ff5a6e">${esc(SHOP_LINK)}</b>` : ''}
      </div>
    </div>`,
  );
}

// Product spotlight; shared by the portrait carousel, the story image and the reel slides.
function spotlightInner(p, ctx, { w, h, story, counter }) {
  const photoH = story ? 1080 : Math.round(h * 0.6);
  const big = story ? 1 : 0.82;
  return `
    <div class="photo" style="position:absolute;left:0;top:0;width:${w}px;height:${photoH}px;overflow:hidden">
      ${photo(hiRes(p.image), 'width:100%;height:100%', story ? 60 : 40)}
      <div style="position:absolute;left:48px;top:${story ? 150 : 44}px;background:#fff;border-radius:999px;padding:14px 26px">${logo(24)}</div>
      ${counter ? `<div style="position:absolute;right:48px;top:${story ? 150 : 44}px;background:${RED};color:#fff;border-radius:999px;padding:14px 24px;font-weight:700;font-size:22px;letter-spacing:.1em">TOP RATED ${counter}</div>` : ''}
    </div>
    <div style="position:absolute;left:0;right:0;top:${photoH}px;bottom:0;padding:${story ? '60px 70px' : '44px 56px'};display:flex;flex-direction:column;gap:${story ? 18 : 12}px">
      <div class="r eyebrow" style="font-size:${Math.round(28 * big)}px">${esc(p.brand)}</div>
      <div class="r clamp2" style="font-size:${Math.round(68 * big)}px;font-weight:800;line-height:1.06;letter-spacing:-.01em">${esc(p.name)}</div>
      ${
        p.rating
          ? `<div class="r" style="display:flex;align-items:center;gap:16px;font-size:${Math.round(44 * big)}px">${stars(p.rating)}<b>${p.rating.toFixed(1)}</b></div>
             <div class="r muted" style="font-size:${Math.round(27 * big)}px">${reviewLine(p)}</div>`
          : ''
      }
      <div class="r" style="display:flex;align-items:baseline;justify-content:space-between;gap:20px;margin-top:auto">
        <div style="font-size:${Math.round(84 * big)}px;font-weight:800;color:${RED}">${money(p.price, ctx.currency)}</div>
        <div class="muted" style="font-size:${Math.round(24 * big)}px;text-align:right">Authentic · Ships in ${esc(ctx.leadTime)}</div>
      </div>
      ${story ? `<div class="r" style="margin-bottom:200px"><span class="pill" style="background:#111;color:#fff;font-size:30px">Shop now · ${cta(ctx)}</span></div>` : ''}
    </div>`;
}

const spotlight = (p, ctx, dims) => doc(dims.w, dims.h, spotlightInner(p, ctx, dims));

const laptop = (src, width) => `
  <div style="width:${width}px">
    <div style="background:#111;border-radius:${width * 0.025}px ${width * 0.025}px 0 0;padding:${width * 0.018}px;box-shadow:0 30px 60px rgba(0,0,0,.25)">
      <img src="${src}" style="width:100%;aspect-ratio:1440/900;object-fit:cover;object-position:top;border-radius:4px" alt="">
    </div>
    <div style="height:${width * 0.03}px;margin:0 -${width * 0.06}px;background:linear-gradient(#e2e2e2,#b9b9b9);border-radius:0 0 ${width * 0.03}px ${width * 0.03}px"></div>
  </div>`;

const phone = (src, width, height, id = '') => `
  <div ${id ? `id="${id}"` : ''} style="width:${width}px;height:${height}px;background:#111;border-radius:${width * 0.12}px;padding:${width * 0.025}px;box-shadow:0 30px 60px rgba(0,0,0,.3)">
    <div class="screen" style="position:relative;width:100%;height:100%;overflow:hidden;border-radius:${width * 0.1}px;background:#fff">
      ${src ? `<img src="${src}" style="width:100%;height:100%;object-fit:cover;object-position:top" alt="">` : ''}
    </div>
  </div>`;

function websiteShowcase(ctx, shots, { w, h }) {
  const story = h > w;
  const lw = story ? 940 : 820;
  return doc(
    w,
    h,
    `<div class="full on-red" style="top:${story ? 1150 : 640}px"></div>
     <div style="position:absolute;left:0;right:0;top:${story ? 240 : 60}px;text-align:center;padding:0 60px">
       ${logo(story ? 40 : 30).replace('class="logo"', 'class="logo" style="display:inline-block"')}
       <h1 style="font-size:${story ? 84 : 60}px;line-height:1.05;letter-spacing:-.01em;margin-top:${story ? 40 : 22}px">Premium leather bags,<br>now online.</h1>
     </div>
     <div style="position:absolute;left:${story ? 50 : 60}px;top:${story ? 640 : 300}px">${laptop(shots.desktop, lw)}</div>
     <div style="position:absolute;right:${story ? 60 : 56}px;top:${story ? 820 : 430}px">${phone(shots.mobileTop, story ? 330 : 240, story ? 680 : 494)}</div>
     <div class="on-red" style="position:absolute;left:${story ? 70 : 60}px;right:${story ? 70 : 340}px;bottom:${story ? 230 : 56}px;font-size:${story ? 38 : 26}px;line-height:1.35">
       <b>${ctx.count} curated bags · ${ctx.brands} brands</b><br>
       Real reviews · Free shipping over ${money(ctx.freeOver, ctx.currency)}
       ${SHOP_LINK ? `<div style="margin-top:18px;font-weight:800">${esc(SHOP_LINK)}</div>` : ''}
     </div>`,
  );
}

function linkPreview(list, ctx) {
  return doc(
    1200,
    630,
    `<div style="position:absolute;left:60px;top:60px;bottom:60px;width:520px;display:flex;flex-direction:column">
       ${logo(30)}
       <h1 style="font-size:52px;line-height:1.06;letter-spacing:-.01em;margin-top:40px">The finest leather bags, curated for you.</h1>
       <p class="muted" style="font-size:24px;margin-top:auto">${ctx.brands} premium brands · Authentic · Free shipping over ${money(ctx.freeOver, ctx.currency)}</p>
       <div style="height:8px;width:120px;background:${RED};margin-top:24px"></div>
     </div>
     <div style="position:absolute;right:0;top:0;bottom:0;width:560px;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:10px;padding:10px">
       ${list.slice(0, 4).map((p) => `<div class="tile" style="border-radius:10px">${photo(hiRes(p.image, 600), '', 10)}</div>`).join('')}
     </div>`,
  );
}

// ---------- video templates (each defines window.render(t) and a duration) ----------
function reelTopRated(list, ctx) {
  const w = 1080;
  const h = 1920;
  const n = list.length;
  const IN = 2.2;
  const D = 2.6;
  const OUT = IN + n * D;
  const html = doc(
    w,
    h,
    `${list.map((p, i) => `<section class="full slide" style="background:#fff">${spotlightInner(p, ctx, { w, h, story: true, counter: `${i + 1}/${n}` })}</section>`).join('')}
     <section id="intro" class="full on-dark" style="background:#111;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;padding:0 80px">
       <div class="i">${logo(72)}</div>
       <div class="i" style="height:6px;width:140px;background:${RED};margin:48px 0"></div>
       <div class="i" style="font-size:64px;font-weight:800;line-height:1.1">Top-rated<br>leather bags</div>
       <div class="i" style="font-size:32px;margin-top:28px;color:#bbb">${list.reduce((sum, p) => sum + p.reviewCount, 0).toLocaleString('en-US')} reviews on the brands' own stores</div>
     </section>
     <section id="outro" class="full on-red" style="display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;padding:0 80px">
       <div class="o">${logo(64)}</div>
       <div class="o" style="font-size:84px;font-weight:800;line-height:1.05;margin-top:60px">Shop the edit</div>
       <div class="o" style="font-size:36px;margin-top:30px;line-height:1.4">${ctx.count} curated bags · ${ctx.brands} brands<br>Free shipping over ${money(ctx.freeOver, ctx.currency)}</div>
       <div class="o" style="margin-top:60px"><span class="pill" style="background:#fff;color:${RED};font-size:36px">${cta(ctx)}</span></div>
     </section>`,
    '',
    `const IN=${IN}, D=${D}, OUT=${OUT};
     window.render = (t) => {
       const intro = $('#intro');
       show(intro, 1 - prog(t, IN - 0.35, 0.4));
       $$('#intro .i').forEach((el, k) => rise(el, t, 0.15 + k * 0.2));
       $$('.slide').forEach((el, i) => {
         const s = IN - 0.35 + i * D;
         show(el, t < s ? 0 : prog(t, s, 0.35));
         el.querySelector('.photo .fg').style.transform = 'scale(' + (1.14 - 0.14 * clamp((t - s) / (D + 0.6))) + ')';
         [...el.querySelectorAll('.r')].forEach((r, k) => rise(r, t, s + 0.2 + k * 0.09, 30, 0.5));
       });
       show($('#outro'), prog(t, OUT - 0.35, 0.4));
       $$('#outro .o').forEach((el, k) => rise(el, t, OUT + k * 0.15));
     };`,
  );
  return { html, w, h, duration: OUT + 3 };
}

function reelWebsiteTour(ctx, shots) {
  const w = 1080;
  const h = 1920;
  const pw = 560;
  const ph = 1100;
  const screenW = pw - pw * 0.05; // phone bezel padding on both sides
  const screenH = ph - pw * 0.05;
  const k = screenW / shots.mobileWidth;
  const homeMax = Math.max(0, shots.homeHeight * k - screenH);
  const productTarget = Math.min(Math.max(0, shots.productHeight * k - screenH), Math.max(0, shots.reviewsTop * k - 140));
  const html = doc(
    w,
    h,
    `<div class="full on-red" style="top:1240px"></div>
     <div class="hd" style="position:absolute;left:0;right:0;top:190px;text-align:center">
       ${logo(40).replace('class="logo"', 'class="logo" style="display:inline-block"')}
       <h1 style="font-size:72px;line-height:1.05;letter-spacing:-.01em;margin-top:28px">Premium leather bags,<br>curated for you.</h1>
     </div>
     <div style="position:absolute;left:0;right:0;top:420px;height:60px;font-size:36px;text-align:center">
       <div class="cap full">Browse <b>${ctx.count} bags</b> from <b>${ctx.brands} brands</b></div>
       <div class="cap full">Real reviews from <b>each brand's store</b></div>
     </div>
     <div class="ph" style="position:absolute;left:${(w - pw) / 2}px;top:540px">${phone('', pw, ph, 'phone')}</div>
     <section id="outro" class="full on-dark" style="background:#111;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;padding:0 80px">
       <div class="o">${logo(64)}</div>
       <div class="o" style="font-size:80px;font-weight:800;line-height:1.05;margin-top:60px">Shop now</div>
       <div class="o" style="font-size:34px;margin-top:30px;color:#bbb;line-height:1.4">Authentic · From official brand stores<br>Free shipping over ${money(ctx.freeOver, ctx.currency)}</div>
       <div class="o" style="margin-top:60px"><span class="pill" style="background:${RED};color:#fff;font-size:36px">${cta(ctx)}</span></div>
     </section>`,
    `.screen img{position:absolute;left:0;top:0;width:100%;height:auto !important;object-fit:fill !important}`,
    `const screen = $('#phone .screen');
     screen.insertAdjacentHTML('beforeend', '<img id="home" src="${shots.mobileHome}"><img id="product" src="${shots.mobileProduct}">');
     window.render = (t) => {
       rise($('.hd'), t, 0, 40);
       rise($('.ph'), t, 0.2, 120, 0.9);
       const caps = $$('.cap');
       show(caps[0], prog(t, 0.6, 0.5) * (1 - prog(t, 7.0, 0.3)));
       show(caps[1], prog(t, 7.6, 0.5));
       $('#home').style.transform = 'translateY(' + -easeInOut((t - 1.6) / 5.4) * ${homeMax} + 'px)';
       const prod = $('#product');
       show(prod, prog(t, 7.2, 0.5));
       prod.style.transform = 'translateY(' + -easeInOut((t - 8.4) / 3.4) * ${productTarget} + 'px)';
       show($('#outro'), prog(t, 12.6, 0.4));
       $$('#outro .o').forEach((el, k) => rise(el, t, 12.9 + k * 0.15));
     };`,
  );
  return { html, w, h, duration: 15.5 };
}

function feedEdits(women, men, ctx) {
  const w = 1080;
  const h = 1080;
  const edit = (list, id, eyebrow, title) => `
    <section id="${id}" class="full" style="top:120px;padding:0 56px 56px;display:flex;flex-direction:column">
      <div class="eyebrow" style="font-size:22px">${eyebrow}</div>
      <h1 style="font-size:56px;line-height:1.08;letter-spacing:-.01em;margin:12px 0 26px">${title}</h1>
      <div style="flex:1;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:16px;min-height:0">${list.map((p) => tile(p, ctx)).join('')}</div>
    </section>`;
  const html = doc(
    w,
    h,
    `<div style="position:absolute;left:56px;right:56px;top:50px;display:flex;justify-content:space-between;align-items:center">${logo(30)}<span class="muted" style="font-size:20px">Curated from official brand stores</span></div>
     ${edit(women, 'e0', "The women's edit", 'Totes, crossbody &amp; handbags')}
     ${edit(men, 'e1', "The men's edit", 'Briefcases, backpacks &amp; travel')}
     <section id="outro" class="full on-red" style="display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;padding:0 80px">
       <div class="o">${logo(52)}</div>
       <div class="o" style="font-size:72px;font-weight:800;line-height:1.05;margin-top:44px">${ctx.count} bags.<br>${ctx.brands} brands.</div>
       <div class="o" style="font-size:30px;margin-top:26px">Authentic · Free shipping over ${money(ctx.freeOver, ctx.currency)}</div>
       <div class="o" style="margin-top:44px"><span class="pill" style="background:#fff;color:${RED};font-size:32px">${cta(ctx)}</span></div>
     </section>`,
    '',
    `window.render = (t) => {
       const phases = [[0, 5], [5, 9.8]];
       ['#e0', '#e1'].forEach((id, i) => {
         const [s, e] = phases[i];
         const el = $(id);
         show(el, t < s ? 0 : prog(t, s, 0.3) * (1 - prog(t, e - 0.3, 0.3)));
         rise(el.querySelector('.eyebrow'), t, s + 0.05, 30);
         rise(el.querySelector('h1'), t, s + 0.15, 30);
         [...el.querySelectorAll('.tile')].forEach((tl, k) => {
           const p = prog(t, s + 0.35 + k * 0.15, 0.5);
           tl.style.opacity = p;
           tl.style.transform = 'scale(' + (0.9 + 0.1 * p) + ')';
           tl.querySelector('.fg').style.transform = 'scale(' + (1.12 - 0.12 * clamp((t - s) / 5)) + ')';
         });
       });
       show($('#outro'), prog(t, 9.6, 0.4));
       $$('#outro .o').forEach((el, k) => rise(el, t, 9.8 + k * 0.15));
     };`,
  );
  return { html, w, h, duration: 12.5 };
}

// ---------- trend stories (real bag photos over an AI-generated Singapore scene) ----------
const SKY = {
  'marina-bay': ['#0b1a3a', '#36507f', '#e3a75c'],
  'joo-chiat': ['#f6d6c8', '#e9b6a4', '#9c6b4e'],
  'gardens-by-the-bay': ['#1d3b2a', '#5b7d45', '#e7b867'],
  'haji-lane': ['#1f6f78', '#e2b33c', '#e46f5a'],
  'jewel-changi': ['#cfe6ef', '#7fb3c8', '#3d7a5a'],
  'raffles-place': ['#c9d6e3', '#8aa0b8', '#4b5a6c'],
  'botanic-gardens': ['#f3ede0', '#c9d3b8', '#7b8f66'],
  chinatown: ['#2a0b0f', '#7a1a22', '#e0a040'],
  'orchard-road': ['#120d1f', '#4a1d2c', '#f0c26a'],
};

// Used when no image key is set or generation fails: a painted gradient with a Marina Bay skyline silhouette.
function placeholderBg(spot) {
  const [a, b, c] = SKY[spot.id] || SKY['marina-bay'];
  const towers = [[40, 520], [130, 640], [200, 560], [300, 700], [700, 610], [780, 720], [880, 580], [960, 660]]
    .map(([x, top]) => `<rect x="${x}" y="${top}" width="70" height="${1000 - top}" />`)
    .join('');
  return `<div class="full" style="background:linear-gradient(180deg,${a} 0%,${b} 55%,${c} 100%)"></div>
    <svg class="full" viewBox="0 0 1080 1920" preserveAspectRatio="xMidYMax slice" style="opacity:.28">
      <g fill="#000" transform="translate(0 700)">${towers}
        <path d="M410 470 l40 0 l-10 530 h-40z M520 470 l40 0 l-10 530 h-40z M630 470 l40 0 l-10 530 h-40z" />
        <path d="M380 450 q160 -30 340 0 l0 18 q-170 -22 -340 0z" />
      </g>
      <rect x="0" y="1700" width="1080" height="220" fill="#000" opacity=".25" />
    </svg>`;
}

const bgLayer = (story) =>
  story.bg
    ? `<div class="full bgwrap" style="overflow:hidden"><img class="cover bgimg" src="${pathToFileURL(story.bg.file).href}" alt=""></div>`
    : `<div class="full bgwrap">${placeholderBg(story.spot)}</div>`;

const bgNote = (story) =>
  story.bg?.source === 'AI-generated'
    ? `AI-generated background · ${esc(story.spot.name)}`
    : story.bg
      ? esc(story.spot.name)
      : `Placeholder background · ${esc(story.spot.name)}`;

const bagCard = (p, ctx, hero) => `
  <div class="r tcard" style="${hero ? 'height:540px' : 'flex:1;height:270px'}">
    ${photo(hiRes(p.image, hero ? 1000 : 600), 'flex:1;min-height:0', hero ? 30 : 16)}
    <div style="padding:${hero ? '20px 28px' : '12px 18px'};display:flex;justify-content:space-between;align-items:center;gap:14px">
      <div style="min-width:0">
        <div class="eyebrow" style="font-size:${hero ? 20 : 16}px">${esc(p.brand)}</div>
        ${hero ? `<div style="font-size:32px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:4px">${esc(p.name)}</div>` : ''}
        ${hero && p.rating ? `<div style="font-size:22px;margin-top:6px;display:flex;gap:10px;align-items:center">${stars(p.rating)}<b>${p.rating.toFixed(1)}</b><span class="muted">${p.reviewCount.toLocaleString('en-US')} reviews on ${esc(p.brand)}'s store</span></div>` : ''}
      </div>
      <div style="color:${RED};font-weight:800;font-size:${hero ? 40 : 24}px;white-space:nowrap">${money(p.price, ctx.currency)}</div>
    </div>
  </div>`;

const TREND_CSS = `
.tcard{background:#fff;color:#111;border-radius:26px;overflow:hidden;display:flex;flex-direction:column;box-shadow:0 24px 60px rgba(0,0,0,.35)}
.shade{background:linear-gradient(180deg,rgba(0,0,0,.62) 0%,rgba(0,0,0,.15) 32%,rgba(0,0,0,0) 50%,rgba(0,0,0,.45) 100%)}
.glass{background:rgba(255,255,255,.92);border-radius:999px}
`;

// Instagram/WhatsApp keep ~250px top and bottom for their own UI, so the key content sits between 150 and 1700.
function trendStoryInner(story, ctx) {
  const copy = storyCopy(story);
  const [hero, ...rest] = story.bags;
  return `${bgLayer(story)}<div class="full shade"></div>
    <div class="full on-dark" style="padding:150px 70px 0;display:flex;flex-direction:column">
      <div class="r" style="display:flex;justify-content:space-between;align-items:center">
        <div class="glass" style="padding:14px 26px;color:#111">${logo(24)}</div>
        <div style="background:${RED};border-radius:999px;padding:12px 22px;font-weight:700;font-size:20px;letter-spacing:.12em">${story.kind === 'gift' ? 'GIFT EDIT' : `TREND · ${story.trend.demandScore}/100`}</div>
      </div>
      <div class="r" style="font-size:24px;letter-spacing:.2em;text-transform:uppercase;font-weight:700;margin-top:44px;opacity:.9">${esc(copy.eyebrow)}</div>
      <h1 class="r" style="font-size:96px;line-height:1;letter-spacing:-.02em;margin-top:14px;text-shadow:0 4px 30px rgba(0,0,0,.4)">${story.kind === 'gift' ? copy.title : esc(copy.title)}</h1>
      <div class="r clamp2" style="font-size:32px;line-height:1.3;margin-top:20px;max-width:900px;text-shadow:0 2px 16px rgba(0,0,0,.5)">${esc(copy.hook)}</div>
      <div style="margin-top:auto;display:flex;flex-direction:column;gap:18px;margin-bottom:20px">
        ${bagCard(hero, ctx, true)}
        ${rest.length ? `<div style="display:flex;gap:18px">${rest.map((p) => bagCard(p, ctx, false)).join('')}</div>` : ''}
      </div>
      <div class="r" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:170px">
        <span class="pill" style="background:#fff;color:#111;font-size:30px;padding:20px 40px">Shop the ${story.kind === 'gift' ? 'edit' : 'trend'} · ${cta(ctx)}</span>
        <span style="font-size:18px;opacity:.85;text-align:right;max-width:330px;text-shadow:0 1px 8px rgba(0,0,0,.6)">${bgNote(story)}${copy.proof ? `<br>${esc(copy.proof)}` : ''}</span>
      </div>
    </div>`;
}

const trendStory = (story, ctx) => doc(1080, 1920, trendStoryInner(story, ctx), TREND_CSS);

function reelTrendStories(stories, ctx) {
  const w = 1080;
  const h = 1920;
  const D = 4;
  const OUT = stories.length * D;
  const html = doc(
    w,
    h,
    `${stories.map((s) => `<section class="full slide">${trendStoryInner(s, ctx)}</section>`).join('')}
     <section id="outro" class="full on-red" style="display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;padding:0 80px">
       <div class="o">${logo(64)}</div>
       <div class="o" style="font-size:84px;font-weight:800;line-height:1.05;margin-top:60px">Trending in<br>Singapore</div>
       <div class="o" style="font-size:36px;margin-top:30px;line-height:1.4">${stories.map((s) => esc(s.trend.name)).join(' · ')}</div>
       <div class="o" style="margin-top:60px"><span class="pill" style="background:#fff;color:${RED};font-size:36px">${cta(ctx)}</span></div>
     </section>`,
    TREND_CSS,
    `const D=${D}, OUT=${OUT};
     window.render = (t) => {
       $$('.slide').forEach((el, i) => {
         const s = i * D;
         show(el, t < s ? 0 : i === 0 ? 1 : prog(t, s, 0.4));
         const bg = el.querySelector('.bgwrap');
         bg.style.transform = 'scale(' + (1.12 - 0.12 * clamp((t - s) / (D + 0.4))) + ')';
         [...el.querySelectorAll('.r')].forEach((r, k) => rise(r, t, s + 0.15 + k * 0.12, 30, 0.5));
       });
       show($('#outro'), prog(t, OUT - 0.35, 0.4));
       $$('#outro .o').forEach((el, k) => rise(el, t, OUT + k * 0.15));
     };`,
  );
  return { html, w, h, duration: OUT + 3 };
}

const hashtag = (s) => '#' + s.replace(/&/g, 'And').replace(/[^a-z0-9]+/gi, ' ').trim().split(/\s+/).map((x) => x[0].toUpperCase() + x.slice(1)).join('');

function trendCaptions(stories, ctx) {
  const link = SHOP_LINK || '[your shop link]';
  const sections = stories.map((s) => {
    const copy = storyCopy(s);
    const tags = [hashtag(s.trend.name), hashtag(s.spot.name), '#MasonRouge', '#LeatherBags', '#SingaporeFashion', '#SGShopping', '#SingaporeStyle', '#OOTDSG'].join(' ');
    const list = s.bags.map((p) => `• ${p.brand} ${p.name} — ${money(p.price, ctx.currency)}${p.rating ? ` (${p.rating.toFixed(1)}★, ${p.reviewCount.toLocaleString('en-US')} reviews on ${p.brand}'s store)` : ''}`).join('\n');
    return `### ${copy.eyebrow.split(' · ')[0]}: ${s.trend.name} — out/images/trend-story-${s.id}-1080x1920.jpg
Scene: ${s.spot.name}${s.bg?.source === 'AI-generated' ? ' (AI-generated background)' : s.bg ? '' : ' (placeholder — see README to generate the AI scene)'}

**Instagram Story / Reel caption**
${s.kind === 'gift' ? '🎁 ' : '✨ '}${copy.hook}
Spotted against ${s.spot.name}, Singapore 🇸🇬
${list}
🛍️ ${SHOP_LINK ? link : 'Shop via the link in bio'}
${tags}

**WhatsApp Status / broadcast**
${s.kind === 'gift' ? '🎁 *The gift edit*' : `🔥 *Trending now: ${s.trend.name}*`}
${copy.hook}
${list}
✓ 100% authentic ✓ Free shipping over ${money(ctx.freeOver, ctx.currency)} ✓ Delivered in ${ctx.leadTime}
Shop: ${link}
`;
  });
  return `
## Trend stories — Instagram Stories & WhatsApp Status (1080×1920)
Built from the market-trend agent's latest report. The bags are real product photos; only the Singapore scene behind them is AI-generated.
Before posting: switch on Instagram's "AI info" label (Advanced settings → Add AI label) when the background is AI-generated, and don't suggest that the location or its owners endorse the brand.
Reel with all stories: out/videos/reel-trend-stories-1080x1920.mp4

${sections.join('\n')}`;
}

// ---------- rendering ----------
async function load(page, name, html, w, h) {
  const file = path.join(TMP, `${name}.html`);
  await writeFile(file, html);
  await page.setViewportSize({ width: w, height: h });
  await page.goto(pathToFileURL(file).href);
  await page.evaluate(() => document.fonts.ready);
  await page
    .waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 30000 })
    .catch(() => console.warn(`  ! ${name}: some images did not load`));
  await page.evaluate(() => window.fillBg());
}

async function renderImage(page, name, html, w, h, dir = 'images') {
  await load(page, name, html, w, h);
  const file = path.join(OUT, dir, `${name}.jpg`);
  await page.screenshot({ path: file, type: 'jpeg', quality: 92 });
  console.log(`  ✓ ${path.relative(ROOT, file)}`);
}

async function renderVideo(page, name, { html, w, h, duration }) {
  await load(page, name, html, w, h);
  const file = path.join(OUT, 'videos', `${name}.mp4`);
  // H.264 + yuv420p + faststart: accepted by Instagram, WhatsApp, LINE and Facebook.
  const ff = spawn(
    ffmpegPath,
    ['-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-r', String(FPS), '-movflags', '+faststart', file],
    { stdio: ['pipe', 'ignore', 'pipe'] },
  );
  let log = '';
  ff.stderr.on('data', (d) => (log = (log + d).slice(-2000)));
  const done = new Promise((resolve, reject) => ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg failed:\n${log}`)))));
  const frames = Math.round(duration * FPS);
  for (let f = 0; f < frames; f++) {
    await page.evaluate((t) => window.render(t), f / FPS);
    const buf = await page.screenshot({ type: 'jpeg', quality: 92 });
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
  }
  ff.stdin.end();
  await done;
  console.log(`  ✓ ${path.relative(ROOT, file)} (${duration}s, ${w}×${h})`);
}

async function eagerImages(page) {
  await page.evaluate(() => document.querySelectorAll('img[loading="lazy"]').forEach((i) => (i.loading = 'eager')));
  await page.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(300);
}

// Screenshots of the real website used in the device mock-ups.
async function captureSite(browser, product) {
  const shots = { mobileWidth: 390 };
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  let page = await desktop.newPage();
  await page.goto(`${SITE}/`);
  await page.waitForSelector('.card');
  await eagerImages(page);
  shots.desktop = path.join(TMP, 'site-desktop.jpg');
  await page.screenshot({ path: shots.desktop, type: 'jpeg', quality: 90 });
  await desktop.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  page = await mobile.newPage();
  await page.goto(`${SITE}/`);
  await page.waitForSelector('.card');
  await eagerImages(page);
  shots.mobileTop = path.join(TMP, 'site-mobile-top.jpg');
  await page.screenshot({ path: shots.mobileTop, type: 'jpeg', quality: 90 });
  shots.homeHeight = Math.min(await page.evaluate(() => document.documentElement.scrollHeight), 3600);
  shots.mobileHome = path.join(TMP, 'site-mobile-home.jpg');
  await page.screenshot({ path: shots.mobileHome, type: 'jpeg', quality: 88, fullPage: true, clip: { x: 0, y: 0, width: 390, height: shots.homeHeight } });

  await page.goto(`${SITE}/product/${product.id}`);
  await page.waitForSelector('.reviews');
  await eagerImages(page);
  shots.reviewsTop = await page.evaluate(() => document.querySelector('.reviews').getBoundingClientRect().top + window.scrollY);
  shots.productHeight = Math.min(await page.evaluate(() => document.documentElement.scrollHeight), 4200);
  shots.mobileProduct = path.join(TMP, 'site-mobile-product.jpg');
  await page.screenshot({ path: shots.mobileProduct, type: 'jpeg', quality: 88, fullPage: true, clip: { x: 0, y: 0, width: 390, height: shots.productHeight } });
  await mobile.close();
  for (const k of ['desktop', 'mobileTop', 'mobileHome', 'mobileProduct']) shots[k] = pathToFileURL(shots[k]).href;
  return shots;
}

function captions(ctx, top) {
  const tags = '#MasonRouge #LeatherBags #PremiumBags #Handbags #MensBags #SingaporeShopping #LuxuryLeather #CuratedStyle';
  const link = SHOP_LINK || '[your shop link]';
  return `# Mason Rouge — social captions

Copy, paste and adjust. Keep the "reviews on <brand>'s official store" wording whenever you quote ratings: the reviews belong to the brands' customers, not Mason Rouge.

## Instagram / Facebook feed — collection, women's & men's edit, feed-edits video
The finest leather bags, curated for you. ${ctx.count} pieces from ${ctx.brands} independent ateliers, all in one place. ✨
Authentic, ordered from each brand's official store · Free shipping over ${money(ctx.freeOver, ctx.currency)}.
🛍️ ${SHOP_LINK ? link : 'Shop via the link in bio'}
${tags}

## Instagram carousel — top-rated spotlights (swipe)
Our top-rated picks, as rated by the brands' own customers ⭐
${top.map((p, i) => `${i + 1}. ${p.brand} ${p.name} — ${p.rating.toFixed(1)}★ from ${p.reviewCount.toLocaleString('en-US')} reviews on ${p.brand}'s store, ${money(p.price, ctx.currency)}`).join('\n')}
Which one is yours? 👇
${tags}

## Reels / TikTok / Stories — reel-top-rated, reel-website-tour
Premium leather, zero guesswork: real reviews from each brand's store, prices in ${ctx.currency}, delivered in ${ctx.leadTime}. ${SHOP_LINK ? link : 'Link in bio'} 🔗
(Add a trending audio track in the app before posting.)

## WhatsApp (chat, broadcast list, Status)
Hi! 👋 Our new collection of premium leather bags is live — ${ctx.brands} top brands like ${top.slice(0, 3).map((p) => p.brand).join(', ')}.
✓ 100% authentic ✓ Free shipping over ${money(ctx.freeOver, ctx.currency)} ✓ Delivered in ${ctx.leadTime}
Shop here: ${link}

## LINE Official Account (rich message / broadcast / VOOM)
New: ${ctx.count} curated leather bags from ${ctx.brands} brands 👜 Authentic, with real ratings from each brand's store. Tap to shop → ${link}
`;
}

// ---------- main ----------
async function trendStories(products) {
  if (only.length && !only.some((o) => 'trend-story reel-trend-stories'.includes(o) || o.startsWith('trend-story'))) return [];
  const report = await loadTrendReport({ site: SITE, token: process.env.ADMIN_TOKEN, file: path.join(ROOT, '..', 'backend', 'data', 'trends.json') });
  if (!report?.trends?.length) {
    console.warn('  ! No trend report yet: run `npm run trends` first. Skipping the trend stories.');
    return [];
  }
  const stories = planStories(report, products, { max: Number(process.env.TREND_STORIES || 4) });
  const cfg = imageConfig();
  console.log(`Trend stories: ${stories.map((s) => `${s.trend.name} @ ${s.spot.name}`).join(', ') || 'none (no trend has 2+ catalogue bags)'}`);
  if (!cfg) console.log('  (no IMAGE_API_KEY/GEMINI_API_KEY set: using placeholder backgrounds or your own photos in marketing/backgrounds/)');
  for (const s of stories) {
    s.prompt = promptFor(s);
    s.bg = await backgroundFor(s.spot, s.prompt, { ownDir: path.join(ROOT, 'backgrounds'), cacheDir: path.join(OUT, 'backgrounds'), cfg, fresh: !!process.env.AI_FRESH });
  }
  return stories;
}

async function main() {
  const [byRating, featured, brands, settings] = await Promise.all([api('/api/products?sort=rating'), api('/api/products'), api('/api/brands'), api('/api/settings')]);
  const ctx = { currency: settings.currency, freeOver: settings.shipping.freeOver, leadTime: settings.curatedLeadTime, count: featured.length, brands: brands.length };

  const top = distinctBrands(byRating.filter((p) => p.rating >= 4.6 && p.reviewCount >= 20), 5);
  for (const p of top) {
    const detail = await api(`/api/products/${p.id}`);
    p.platform = detail.reviews?.platform;
    p.reviewItems = detail.reviews?.items?.length ?? 0;
  }
  const collection = distinctBrands(featured, 4);
  const women = distinctBrands(featured.filter((p) => p.gender === 'women'), 4);
  const men = distinctBrands(featured.filter((p) => p.gender === 'men'), 4);
  if (top.length < 3 || women.length < 4 || men.length < 4) throw new Error('Not enough rated products: run the scan (npm run scan) first.');

  await rm(TMP, { recursive: true, force: true });
  await Promise.all(['images', 'videos', '.tmp'].map((d) => mkdir(path.join(OUT, d), { recursive: true })));
  const want = (name) => !only.length || only.some((o) => name.includes(o));
  const stories = await trendStories(featured);

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    console.log('Images');
    if (want('instagram-post-collection')) await renderImage(page, 'instagram-post-collection-1080x1080', collectionPost(collection, ctx, { w: 1080, h: 1080, eyebrow: 'New arrivals', title: 'The finest leather bags,<br>curated for you.' }), 1080, 1080);
    if (want('instagram-post-womens')) await renderImage(page, 'instagram-post-womens-edit-1080x1080', collectionPost(women, ctx, { w: 1080, h: 1080, eyebrow: "The women's edit", title: 'Totes, crossbody<br>&amp; handbags.' }), 1080, 1080);
    if (want('instagram-post-mens')) await renderImage(page, 'instagram-post-mens-edit-1080x1080', collectionPost(men, ctx, { w: 1080, h: 1080, eyebrow: "The men's edit", title: 'Briefcases, backpacks<br>&amp; travel.' }), 1080, 1080);
    for (const [i, p] of top.entries()) {
      const name = `instagram-carousel-${i + 1}-1080x1350`;
      if (want(name)) await renderImage(page, name, spotlight(p, ctx, { w: 1080, h: 1350, counter: `${i + 1}/${top.length}` }), 1080, 1350);
    }
    if (want('story-spotlight')) await renderImage(page, 'story-spotlight-1080x1920', spotlight(top[0], ctx, { w: 1080, h: 1920, story: true }), 1080, 1920);
    if (want('line-collection')) await renderImage(page, 'line-collection-1040x1040', collectionPost(collection, ctx, { w: 1040, h: 1040, eyebrow: 'New arrivals', title: 'The finest leather bags,<br>curated for you.' }), 1040, 1040);
    if (want('link-preview')) await renderImage(page, 'link-preview-1200x630', linkPreview(collection, ctx), 1200, 630);

    let shots;
    const site = async () => {
      if (!shots) {
        console.log('  … capturing website screenshots');
        shots = await captureSite(browser, top.find((p) => p.reviewItems >= 3) || top[0]);
      }
      return shots;
    };
    if (want('website-showcase-1080x1080')) await renderImage(page, 'website-showcase-1080x1080', websiteShowcase(ctx, await site(), { w: 1080, h: 1080 }), 1080, 1080);
    if (want('website-showcase-story')) await renderImage(page, 'website-showcase-story-1080x1920', websiteShowcase(ctx, await site(), { w: 1080, h: 1920 }), 1080, 1920);
    for (const s of stories) {
      const name = `trend-story-${s.id}-1080x1920`;
      if (want(name)) await renderImage(page, name, trendStory(s, ctx), 1080, 1920);
    }

    console.log('Videos');
    if (want('reel-top-rated')) await renderVideo(page, 'reel-top-rated-1080x1920', reelTopRated(top, ctx));
    if (want('reel-website-tour')) await renderVideo(page, 'reel-website-tour-1080x1920', reelWebsiteTour(ctx, await site()));
    if (want('feed-edits')) await renderVideo(page, 'feed-edits-1080x1080', feedEdits(women, men, ctx));
    if (stories.length && want('reel-trend-stories')) await renderVideo(page, 'reel-trend-stories-1080x1920', reelTrendStories(stories, ctx));

    await writeFile(path.join(OUT, 'captions.md'), captions(ctx, top) + (stories.length ? trendCaptions(stories, ctx) : ''));
    console.log(`  ✓ out/captions.md\nDone → ${OUT}`);
  } finally {
    await browser.close();
    if (!process.env.KEEP_TMP) await rm(TMP, { recursive: true, force: true });
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
