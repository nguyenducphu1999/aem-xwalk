import { createOptimizedPicture } from '../../scripts/aem.js';

/*
 * Product List (API): loads products from an API endpoint or a JSON file from Assets
 * and shows them as a carousel of product cards ("Our Picks for You").
 *
 * The block is a key-value block: each row is [field name | value] (see _product-list.json).
 *
 * Accepted responses (the product list is found with "Products path", or detected):
 *  - an array of products, or an object holding one (products, items, data, results)
 *  - tabs: { "tabs": [{ "title": "New", "products": [...] }] }, a spreadsheet JSON with
 *    several sheets (one tab per sheet), or products with a "tab" field
 *  - the LG assets response: [{ "productListTitle": "New", "productList": [...] }]
 * Product fields (the first name found is used):
 *  name | title | userFriendlyName, sku | model | modelName, url | link | modelUrlPath,
 *  buyUrl, image | imageUrl | mediumImageAddr, imageAlt | imageAltText,
 *  rating | srating2, reviews | reviewCount | pcount, price | msrp, oldPrice | originalPrice,
 *  save | discount, memberPrice, currency (ISO code, or derived from localeCode),
 *  installment, energyClass | energyLabelName (A-G), energyUrl | productSheetDocUrl
 * Paths starting with "/" (image, link, info sheet) are completed with "Base URL".
 */

const DEFAULT_LIMIT = 8;
const PER_VIEW = { desktop: [4, 1, 6], mobile: [1.2, 1, 3] }; // [default, min, max]
// prices are written the way the currency's country writes them, whatever the page language
const CURRENCY_LOCALE = {
  GBP: 'en-GB', USD: 'en-US', EUR: 'en-IE', VND: 'vi-VN', AUD: 'en-AU', CAD: 'en-CA', INR: 'en-IN',
};
// country of the product (localeCode) -> currency, when the API sends prices without one
const LOCALE_CURRENCY = {
  UK: 'GBP', GB: 'GBP', US: 'USD', IE: 'EUR', DE: 'EUR', FR: 'EUR', IT: 'EUR', ES: 'EUR', AU: 'AUD', CA: 'CAD', IN: 'INR', VN: 'VND',
};
const ENERGY_COLORS = {
  A: '#00a651', B: '#50b848', C: '#bed630', D: '#fff200', E: '#fdb913', F: '#f37021', G: '#ed1c24',
};
const COPY_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>';
const ARROW = (d) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
};

/* ---------- configuration ---------- */

/** Cell text with one line per paragraph or <br>, so multi-line fields keep their lines */
function cellText(cell) {
  const tmp = document.createElement('div');
  tmp.innerHTML = cell.innerHTML.replace(/<\/(p|div|li)>|<br\s*\/?>/gi, '\n');
  return tmp.textContent.replace(/\n{2,}/g, '\n').trim();
}

/** Reads the [name | value] rows; names are matched without case, spaces or dashes */
function readConfig(block) {
  const config = {};
  [...block.children].forEach((row) => {
    const [key, value] = row.children;
    if (!key || !value) return;
    const name = key.textContent.toLowerCase().replace(/[^a-z0-9]/g, '');
    config[name] = {
      text: cellText(value),
      href: value.querySelector('a')?.getAttribute('href') || '',
    };
  });
  const text = (name) => config[name]?.text || '';
  const link = (name) => config[name]?.href || text(name);
  const limit = parseInt(text('limit'), 10);
  const perView = (name, [fallback, min, max]) => {
    const n = parseFloat(text(name).replace(',', '.'));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };
  return {
    title: text('title'),
    source: text('source') === 'asset' ? 'asset' : 'url',
    endpoint: link('endpoint'),
    asset: link('asset'),
    method: (text('method') || 'GET').toUpperCase(),
    headers: text('headers'),
    body: text('body'),
    baseimageurl: link('baseimageurl').replace(/\/+$/, ''),
    baseurl: link('baseurl').replace(/\/+$/, ''),
    datapath: text('datapath'),
    limit: limit > 0 ? limit : DEFAULT_LIMIT,
    perDesktop: perView('perdesktop', PER_VIEW.desktop),
    perMobile: perView('permobile', PER_VIEW.mobile),
    buylabel: text('buylabel') || 'Buy Now',
    learnlabel: text('learnlabel') || 'Learn More',
  };
}

/** "key=value" or "key: value" lines -> [key, value] pairs */
function pairs(text, separator) {
  return text.split('\n').map((line) => {
    const i = line.search(separator);
    if (i < 1) return null;
    return [line.slice(0, i).trim(), line.slice(i + 1).trim()];
  }).filter(Boolean);
}

/* ---------- request ---------- */

// eslint-disable-next-line max-len
/** The body is sent as typed. Content-Type: the header set by the author, else JSON when the body is JSON, else form fields or text */
function buildBody(config, headers) {
  const text = config.body.trim();
  if (!text) return null;
  if (headers.has('Content-Type')) return text;
  try {
    JSON.parse(text);
    headers.set('Content-Type', 'application/json');
  } catch (e) {
    const isFields = text.split('\n').every((line) => /^[^=:\s]+\s*=/.test(line.trim()));
    headers.set('Content-Type', isFields ? 'application/x-www-form-urlencoded;charset=UTF-8' : 'text/plain;charset=UTF-8');
    if (isFields) return new URLSearchParams(pairs(text, /=/)).toString();
  }
  return text;
}

async function loadData(config) {
  if (config.source === 'asset') {
    if (!config.asset) throw new Error('no JSON file selected');
    const resp = await fetch(config.asset);
    if (!resp.ok) throw new Error(`JSON file: HTTP ${resp.status}`);
    return resp.json();
  }

  if (!config.endpoint) throw new Error('no API endpoint');
  const headers = new Headers();
  pairs(config.headers, /:/).forEach(([k, v]) => {
    try { headers.append(k, v); } catch (e) { /* invalid header name: skip it */ }
  });
  const options = { method: config.method, headers };
  if (!['GET', 'HEAD'].includes(config.method)) {
    const body = buildBody(config, headers);
    if (body !== null) options.body = body;
  }
  let resp;
  try {
    resp = await fetch(config.endpoint, options);
  } catch (e) {
    // eslint-disable-next-line max-len
    // fetch only throws a bare "Failed to fetch" when the browser blocked the call (CORS) or there is no network
    throw new Error('the browser could not reach the API. Open the browser console: a "CORS policy" message means the API does not allow this site (ask the API owner to allow this origin)');
  }
  if (!resp.ok) throw new Error(`API: HTTP ${resp.status}`);
  return resp.json();
}

/* ---------- response -> tabs of products ---------- */

const LIST_KEYS = ['products', 'items', 'data', 'results', 'productList'];

function findList(value) {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object') return null;
  const key = LIST_KEYS.find((k) => Array.isArray(value[k]) || (value[k] && typeof value[k] === 'object'));
  return key ? findList(value[key]) : null;
}

const byPath = (data, path) => path.split('.').filter(Boolean)
  .reduce((value, key) => (value == null ? value : value[key]), data);

/** Returns [{ title, products }]; a single list gives one tab without a title */
function toTabs(data, config) {
  const root = config.datapath ? byPath(data, config.datapath) : data;
  // LG assets response: an array of { productListTitle, productList }, one entry per tab
  if (Array.isArray(root) && root.some((t) => Array.isArray(t?.productList))) {
    return root.map((t) => ({ title: t.productListTitle || t.title || '', products: t.productList || [] }));
  }
  if (Array.isArray(root?.tabs)) {
    return root.tabs.map((t) => ({ title: t.title || t.name || '', products: findList(t) || [] }));
  }
  // spreadsheet JSON with several sheets: { ":names": ["new", "popular"], "new": { data: [] } }
  if (Array.isArray(root?.[':names']) && root[':names'].length > 1) {
    return root[':names'].map((name) => ({ title: name, products: findList(root[name]) || [] }));
  }
  const list = findList(root) || [];
  if (list.some((p) => p && p.tab)) {
    const tabs = new Map();
    list.forEach((p) => {
      const title = p.tab || '';
      if (!tabs.has(title)) tabs.set(title, []);
      tabs.get(title).push(p);
    });
    return [...tabs].map(([title, products]) => ({ title, products }));
  }
  return [{ title: '', products: list }];
}

// eslint-disable-next-line max-len
/** Installment text from the API is HTML (payment logos, links): only a small set of tags and attributes is kept */
const SAFE_TAGS = new Set(['SPAN', 'A', 'BR', 'IMG', 'STRONG', 'B', 'EM', 'I', 'SMALL', 'S', 'U']);
const SAFE_ATTRS = new Set(['class', 'href', 'target', 'rel', 'src', 'alt', 'title']);

function safeHtml(html) {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const clean = (node) => {
    [...node.childNodes].forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) return;
      if (child.nodeType !== Node.ELEMENT_NODE || !SAFE_TAGS.has(child.tagName)) {
        child.remove();
        return;
      }
      [...child.attributes].forEach((attr) => {
        const bad = !SAFE_ATTRS.has(attr.name)
          || (['href', 'src'].includes(attr.name) && !/^(https?:)?\/\/|^\//i.test(attr.value.trim()));
        if (bad) child.removeAttribute(attr.name);
      });
      if (child.target === '_blank') child.rel = 'noopener noreferrer';
      clean(child);
    });
  };
  clean(doc.body);
  const frag = document.createDocumentFragment();
  frag.append(...doc.body.childNodes);
  return frag;
}

const pick = (obj, ...keys) => {
  const key = keys.find((k) => obj[k] !== undefined && obj[k] !== null && obj[k] !== '');
  return key ? obj[key] : '';
};

// eslint-disable-next-line max-len
/** Adobe Commerce (Magento) products, like the LG GraphQL API: prices live in price_range.minimum_price */
function commerceFields(raw) {
  const min = raw.price_range?.minimum_price;
  if (!min) return {};
  const final = min.final_price?.value;
  const regular = min.regular_price?.value;
  const member = typeof raw.membership_price === 'object' ? raw.membership_price?.value : raw.membership_price;
  return {
    // "OLED65C66LB.AEK.EEUK.UK" -> model "OLED65C66LB"
    model: typeof raw.sku === 'string' ? raw.sku.split('.')[0] : '',
    price: final ?? '',
    oldPrice: regular !== undefined && final !== undefined && regular > final ? regular : '',
    currency: min.final_price?.currency || '',
    save: min.discount?.amount_off > 0 ? min.discount.amount_off : '',
    memberPrice: member > 0 ? member : '',
    installment: raw.installment?.intro_text || '',
  };
}

function toProduct(source) {
  const raw = { ...source, ...Object.fromEntries(Object.entries(commerceFields(source)).filter(([, v]) => v !== '')) };
  const image = pick(raw, 'image', 'imageUrl', 'img', 'thumbnail', 'small_image', 'picture', 'mediumImageAddr', 'smallImageAddr');
  const num = (v) => (v === '' ? NaN : Number(String(v).replace(/[^\d.-]/g, '')));
  const price = pick(raw, 'price', 'salePrice', 'finalPrice', 'msrp');
  const oldPrice = pick(raw, 'oldPrice', 'originalPrice', 'regularPrice', 'listPrice', 'wasPrice');
  const energy = String(pick(raw, 'energyClass', 'energyLabelName', 'energyLabel')).trim().toUpperCase();
  return {
    name: String(pick(raw, 'name', 'title', 'productName', 'userFriendlyName')).trim(),
    model: String(pick(raw, 'model', 'modelName', 'modelId', 'sku')),
    sku: String(pick(raw, 'sku')),
    url: pick(raw, 'url', 'link', 'href', 'pdpUrl', 'productUrl', 'modelUrlPath'),
    buyUrl: pick(raw, 'buyUrl', 'addToCartUrl', 'cartUrl'),
    image: typeof image === 'object' ? image.url || image.src || '' : image,
    imageAlt: pick(raw, 'imageAlt', 'alt', 'imageAltText'),
    rating: num(pick(raw, 'rating', 'averageRating', 'stars', 'srating2')),
    reviews: num(pick(raw, 'reviews', 'reviewCount', 'ratingCount', 'pcount')),
    price,
    oldPrice,
    save: pick(raw, 'save', 'discount', 'saving'),
    memberPrice: pick(raw, 'memberPrice', 'membersPrice'),
    currency: pick(raw, 'currency', 'currencyCode') || LOCALE_CURRENCY[String(raw.localeCode || '').toUpperCase()] || '',
    installment: [pick(raw, 'installment', 'finance')].find((v) => typeof v === 'string') || '',
    // a class is one letter A-G: other values (the LG "energyLabel" is a number) are ignored
    energyClass: /^[A-G]$/.test(energy.charAt(0)) && energy.length <= 2 ? energy.charAt(0) : '',
    energyUrl: pick(raw, 'energyUrl', 'productInfoSheet', 'infoSheetUrl', 'productSheetDocUrl'),
    priceValue: num(price),
    oldValue: num(oldPrice),
  };
}

/** Numbers are formatted in the page language (with the currency when known); text is kept */
function formatPrice(value, currency) {
  if (value === '' || value === null || value === undefined) return '';
  if (typeof value !== 'number' && !/^-?\d+(\.\d+)?$/.test(String(value))) return String(value);
  const lang = CURRENCY_LOCALE[currency] || document.documentElement.lang || undefined;
  const options = currency ? { style: 'currency', currency } : { maximumFractionDigits: 2 };
  try {
    return new Intl.NumberFormat(lang, options).format(Number(value));
  } catch (e) {
    return String(value);
  }
}

/* ---------- rendering ---------- */

function buildRating(p) {
  const wrap = el('span', 'pl-rating');
  const rating = Number.isFinite(p.rating) ? Math.max(0, Math.min(5, p.rating)) : 0;
  const count = Number.isFinite(p.reviews) ? p.reviews : 0;
  wrap.setAttribute('role', 'img');
  wrap.setAttribute('aria-label', `${rating.toFixed(1)} out of 5 stars, ${count} reviews`);
  const stars = el('span', 'pl-stars', '★★★★★');
  stars.style.setProperty('--r', rating);
  stars.setAttribute('aria-hidden', 'true');
  const value = el('span', 'pl-rating-value', `${rating.toFixed(1)} (${count})`);
  value.setAttribute('aria-hidden', 'true');
  wrap.append(stars, value);
  return wrap;
}

function buildModel(p) {
  const wrap = el('span', 'pl-model');
  wrap.append(el('span', 'pl-model-text', p.model));
  const copy = el('button', 'pl-copy');
  copy.type = 'button';
  copy.innerHTML = COPY_ICON;
  copy.setAttribute('aria-label', `Copy model number ${p.model}`);
  copy.title = 'Copy model number';
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(p.model);
      copy.classList.add('copied');
      copy.title = 'Copied';
      setTimeout(() => { copy.classList.remove('copied'); copy.title = 'Copy model number'; }, 1400);
    } catch (e) { /* clipboard blocked: nothing to do */ }
  });
  wrap.append(copy);
  return wrap;
}

function buildEnergy(p) {
  const row = el('div', 'pl-energy');
  if (!p.energyClass && !p.energyUrl) return row;
  if (p.energyClass) {
    // coloured class arrow + the small A-G scale, like the EU energy label
    const label = el('span', 'pl-energy-label');
    label.style.setProperty('--energy', ENERGY_COLORS[p.energyClass] || '#999');
    label.setAttribute('role', 'img');
    label.setAttribute('aria-label', `Energy class ${p.energyClass}, scale A to G`);
    label.append(el('span', 'pl-energy-class', p.energyClass));
    const scale = el('span', 'pl-energy-scale');
    scale.setAttribute('aria-hidden', 'true');
    ['A', '↑', 'G'].forEach((c) => scale.append(el('span', '', c)));
    label.append(scale);
    row.append(label);
  }
  // without a link (the API gives no address for the info sheet) the text is not clickable
  const sheet = p.energyUrl ? el('a', 'pl-energy-link', 'Product Information Sheet') : null;
  if (sheet) {
    sheet.href = p.energyUrl;
    sheet.target = '_blank';
    sheet.rel = 'noopener noreferrer';
    row.append(sheet);
  } else if (p.energyClass) {
    row.append(el('span', 'pl-energy-link', 'Product Information Sheet'));
  }
  return row;
}

function buildPrices(p) {
  const prices = el('div', 'pl-prices');
  let { save } = p;
  const { priceValue, oldValue } = p;
  if (!save && Number.isFinite(priceValue) && Number.isFinite(oldValue) && oldValue > priceValue) {
    save = Math.round((oldValue - priceValue) * 100) / 100;
  }
  prices.append(el('div', 'pl-save', save ? `Save ${formatPrice(save, p.currency)}` : ''));
  const row = el('div', 'pl-price-row');
  if (p.price !== '') row.append(el('span', 'pl-price', formatPrice(p.price, p.currency)));
  if (p.oldPrice !== '') row.append(el('s', 'pl-old', formatPrice(p.oldPrice, p.currency)));
  prices.append(row);
  prices.append(el('div', 'pl-member', p.memberPrice ? `Members Only ${formatPrice(p.memberPrice, p.currency)}` : ''));
  const installment = el('div', 'pl-installment');
  if (/<[a-z]/i.test(p.installment || '')) installment.append(safeHtml(p.installment));
  else installment.textContent = p.installment || '';
  prices.append(installment);
  return prices;
}

function buildCard(product, config, eager) {
  const isPath = (path) => /^\/(?!\/)/.test(path);
  // eslint-disable-next-line max-len
  const withImageBase = (path) => (isPath(path) && config.baseimageurl ? config.baseimageurl + path : path);
  const withBase = (path) => (isPath(path) && config.baseurl ? config.baseurl + path : path);
  // an info sheet that is only a query string ("DOC_ID=...") has no address to open: no link
  const sheet = /^[\w.]+=/.test(product.energyUrl) ? '' : product.energyUrl;
  const p = {
    ...product,
    image: withImageBase(product.image),
    buyUrl: withBase(product.buyHref),
    url: withBase(product.url),
    energyUrl: withBase(sheet),
  };
  const li = el('li', 'pl-card');
  li.append(el('h3', 'pl-name', p.name));

  const meta = el('div', 'pl-meta');
  if (p.model) meta.append(buildModel(p));
  if (Number.isFinite(p.rating)) meta.append(buildRating(p));
  li.append(meta);

  const media = el('div', 'pl-media');
  if (p.image) {
    const isRelative = /^\//.test(p.image) && !/^\/\//.test(p.image);
    if (isRelative) {
      media.append(createOptimizedPicture(p.image, p.imageAlt || p.name, eager, [{ width: '600' }]));
    } else {
      const img = el('img');
      img.src = p.image;
      img.alt = p.imageAlt || p.name;
      img.loading = eager ? 'eager' : 'lazy';
      media.append(img);
    }
  }
  li.append(media);

  li.append(buildEnergy(p), buildPrices(p));

  const actions = el('div', 'pl-actions');
  if (p.url) {
    const learn = el('a', 'pl-learn', config.learnlabel);
    learn.href = p.url;
    if (p.name) learn.setAttribute('aria-label', `${config.learnlabel}: ${p.name}`);
    actions.append(learn);
  }
  const buyHref = p.buyUrl || p.url;
  if (buyHref) {
    const buy = el('a', 'pl-buy', config.buylabel);
    buy.href = buyHref;
    if (p.name) buy.setAttribute('aria-label', `${config.buylabel}: ${p.name}`);
    actions.append(buy);
  }
  li.append(actions);
  return li;
}

function skeleton(count) {
  const list = el('ul', 'pl-track is-loading');
  for (let i = 0; i < count; i += 1) list.append(el('li', 'pl-card pl-skeleton'));
  return list;
}

/** Paging: "1 / 7" counter and previous / next buttons for the visible track */
function setupPaging(head, getTrack) {
  const nav = el('div', 'pl-nav');
  const counter = el('span', 'pl-counter');
  counter.setAttribute('aria-live', 'polite');
  const prev = el('button', 'pl-prev');
  prev.type = 'button';
  prev.innerHTML = ARROW('M15 5l-7 7 7 7');
  prev.setAttribute('aria-label', 'Previous products');
  const next = el('button', 'pl-next');
  next.type = 'button';
  next.innerHTML = ARROW('M9 5l7 7-7 7');
  next.setAttribute('aria-label', 'Next products');
  nav.append(counter, prev, next);
  head.append(nav);

  // like LG: one click moves one card, so with 10 cards and 4 visible there are 7 positions (1 / 7)
  const metrics = (track) => {
    const card = track.firstElementChild;
    const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
    const step = (card?.offsetWidth || track.clientWidth) + gap;
    const visible = Math.max(1, Math.floor((track.clientWidth + gap) / step + 0.01));
    const pages = Math.max(1, track.children.length - visible + 1);
    return { step, pages };
  };
  const update = () => {
    const track = getTrack();
    if (!track) return;
    const { step, pages } = metrics(track);
    const atEnd = track.scrollLeft + track.clientWidth >= track.scrollWidth - 2;
    const page = atEnd ? pages : Math.min(pages, Math.round(track.scrollLeft / step) + 1);
    counter.textContent = `${page} / ${pages}`;
    prev.disabled = track.scrollLeft <= 2;
    next.disabled = atEnd;
    nav.hidden = pages < 2;
  };
  const move = (dir) => {
    const track = getTrack();
    if (track) track.scrollBy({ left: dir * metrics(track).step, behavior: 'smooth' });
  };
  prev.addEventListener('click', () => move(-1));
  next.addEventListener('click', () => move(1));
  window.addEventListener('resize', update);
  return update;
}

function render(block, config, tabs) {
  const body = block.querySelector('.pl-body');
  body.textContent = '';
  const head = block.querySelector('.pl-head');
  const tabsWithProducts = tabs.filter((t) => t.products.length);
  if (!tabsWithProducts.length) throw new Error('the response has no products');

  let current = null;
  const update = setupPaging(head, () => current);

  const panels = tabsWithProducts.map((tab, t) => {
    const track = el('ul', 'pl-track');
    tab.products.slice(0, config.limit).map(toProduct)
      .forEach((p, i) => track.append(buildCard(p, config, t === 0 && i < 2)));
    let ticking = false;
    track.addEventListener('scroll', () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => { ticking = false; update(); });
    });
    return track;
  });

  if (tabsWithProducts.length > 1) {
    const list = el('div', 'pl-tabs');
    list.setAttribute('role', 'tablist');
    const id = `pl-${Math.random().toString(36).slice(2, 8)}`;
    const buttons = tabsWithProducts.map((tab, t) => {
      const b = el('button', 'pl-tab', tab.title || `Tab ${t + 1}`);
      b.type = 'button';
      b.id = `${id}-tab-${t}`;
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-controls', `${id}-panel-${t}`);
      panels[t].id = `${id}-panel-${t}`;
      panels[t].setAttribute('role', 'tabpanel');
      panels[t].setAttribute('aria-labelledby', b.id);
      list.append(b);
      return b;
    });
    const select = (index) => {
      buttons.forEach((b, t) => {
        b.setAttribute('aria-selected', String(t === index));
        b.tabIndex = t === index ? 0 : -1;
        panels[t].hidden = t !== index;
      });
      current = panels[index];
      current.scrollLeft = 0;
      update();
    };
    buttons.forEach((b, t) => b.addEventListener('click', () => select(t)));
    list.addEventListener('keydown', (e) => {
      const i = buttons.indexOf(document.activeElement);
      if (i < 0 || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      const n = (i + (e.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length;
      buttons[n].focus();
      select(n);
    });
    body.append(list, ...panels);
    select(0);
  } else {
    [current] = panels;
    body.append(current);
    update();
  }
}

/**
 * @param {Element} block
 */
export default function decorate(block) {
  const config = readConfig(block);
  const editing = block.hasAttribute('data-aue-resource') || !!block.closest('[data-aue-resource]');

  block.textContent = '';
  // n products per view need ceil(n) - 1 gaps: 4 -> 3 gaps, 1.2 -> 1 gap (before the partial card)
  block.style.setProperty('--pl-per-desktop', config.perDesktop);
  block.style.setProperty('--pl-gaps-desktop', Math.ceil(config.perDesktop) - 1);
  block.style.setProperty('--pl-per-mobile', config.perMobile);
  block.style.setProperty('--pl-gaps-mobile', Math.ceil(config.perMobile) - 1);
  const head = el('div', 'pl-head');
  if (config.title) head.append(el('h2', 'pl-title', config.title));
  const body = el('div', 'pl-body');
  body.append(skeleton(Math.ceil(config.perDesktop)));
  block.append(head, body);

  const load = async () => {
    try {
      render(block, config, toTabs(await loadData(config), config));
    } catch (error) {
      // eslint-disable-next-line no-console
      console.warn(`[product-list] ${error.message}`);
      if (editing) {
        body.textContent = '';
        body.append(el('p', 'pl-error', `Product List: ${error.message}`));
      } else {
        block.hidden = true;
      }
    }
  };

  // load the products only when the block comes close to the viewport
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    observer.disconnect();
    load();
  }, { rootMargin: '300px' });
  observer.observe(block);
}
