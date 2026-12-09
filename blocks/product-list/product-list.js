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
 * Product fields (the first name found is used):
 *  name | title, sku | model, url | link, buyUrl, image | imageUrl, imageAlt,
 *  rating, reviews | reviewCount, price, oldPrice | originalPrice, save | discount,
 *  memberPrice, currency (ISO code, used when prices are numbers), installment,
 *  energyClass (A-G), energyUrl (product information sheet)
 */

const DEFAULT_LIMIT = 8;
const PER_VIEW = { desktop: [4, 1, 6], mobile: [1.2, 1, 3] }; // [default, min, max]
const RAW_TYPES = {
  json: 'application/json',
  text: 'text/plain',
  xml: 'application/xml',
  html: 'text/html',
  javascript: 'application/javascript',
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
    bodymode: text('bodymode') || 'none',
    body: text('body'),
    rawformat: text('rawformat') || 'json',
    binaryfile: link('binaryfile'),
    query: text('query'),
    variables: text('variables'),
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

async function buildBody(config, headers) {
  const setType = (type) => { if (!headers.has('Content-Type')) headers.set('Content-Type', type); };
  switch (config.bodymode) {
    case 'form-data': {
      // the browser sets the multipart Content-Type with its boundary
      const form = new FormData();
      pairs(config.body, /[=:]/).forEach(([k, v]) => form.append(k, v));
      return form;
    }
    case 'urlencoded':
      setType('application/x-www-form-urlencoded;charset=UTF-8');
      return new URLSearchParams(pairs(config.body, /[=:]/));
    case 'raw':
      setType(RAW_TYPES[config.rawformat] || RAW_TYPES.text);
      return config.body;
    case 'binary': {
      if (!config.binaryfile) return null;
      const file = await fetch(config.binaryfile);
      if (!file.ok) throw new Error(`binary file: HTTP ${file.status}`);
      const blob = await file.blob();
      if (blob.type) setType(blob.type);
      return blob;
    }
    case 'graphql': {
      let variables = {};
      if (config.variables) {
        try {
          variables = JSON.parse(config.variables);
        } catch (e) {
          throw new Error('GraphQL variables are not valid JSON');
        }
      }
      setType('application/json');
      return JSON.stringify({ query: config.query, variables });
    }
    default:
      return null;
  }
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
    const body = await buildBody(config, headers);
    if (body !== null) options.body = body;
  }
  const resp = await fetch(config.endpoint, options);
  if (!resp.ok) throw new Error(`API: HTTP ${resp.status}`);
  return resp.json();
}

/* ---------- response -> tabs of products ---------- */

const LIST_KEYS = ['products', 'items', 'data', 'results'];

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

const pick = (obj, ...keys) => {
  const key = keys.find((k) => obj[k] !== undefined && obj[k] !== null && obj[k] !== '');
  return key ? obj[key] : '';
};

function toProduct(raw) {
  const image = pick(raw, 'image', 'imageUrl', 'img', 'thumbnail', 'picture');
  const num = (v) => (v === '' ? NaN : Number(String(v).replace(/[^\d.-]/g, '')));
  const price = pick(raw, 'price', 'salePrice', 'finalPrice');
  const oldPrice = pick(raw, 'oldPrice', 'originalPrice', 'regularPrice', 'listPrice', 'wasPrice');
  return {
    name: String(pick(raw, 'name', 'title', 'productName')),
    model: String(pick(raw, 'sku', 'model', 'modelName', 'modelId')),
    url: pick(raw, 'url', 'link', 'href', 'pdpUrl', 'productUrl'),
    buyUrl: pick(raw, 'buyUrl', 'addToCartUrl', 'cartUrl'),
    image: typeof image === 'object' ? image.url || image.src || '' : image,
    imageAlt: pick(raw, 'imageAlt', 'alt'),
    rating: num(pick(raw, 'rating', 'averageRating', 'stars')),
    reviews: num(pick(raw, 'reviews', 'reviewCount', 'ratingCount')),
    price,
    oldPrice,
    save: pick(raw, 'save', 'discount', 'saving'),
    memberPrice: pick(raw, 'memberPrice', 'membersPrice'),
    currency: pick(raw, 'currency', 'currencyCode'),
    installment: pick(raw, 'installment', 'finance'),
    energyClass: String(pick(raw, 'energyClass', 'energyLabel')).trim().toUpperCase().charAt(0),
    energyUrl: pick(raw, 'energyUrl', 'productInfoSheet', 'infoSheetUrl'),
    priceValue: num(price),
    oldValue: num(oldPrice),
  };
}

/** Numbers are formatted in the page language (with the currency when known); text is kept */
function formatPrice(value, currency) {
  if (value === '' || value === null || value === undefined) return '';
  if (typeof value !== 'number' && !/^-?\d+(\.\d+)?$/.test(String(value))) return String(value);
  const lang = document.documentElement.lang || undefined;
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
    const label = el('span', 'pl-energy-label', p.energyClass);
    label.style.setProperty('--energy', ENERGY_COLORS[p.energyClass] || '#999');
    label.setAttribute('aria-label', `Energy class ${p.energyClass}`);
    row.append(label);
  }
  if (p.energyUrl) {
    const a = el('a', 'pl-energy-link', 'Product Information Sheet');
    a.href = p.energyUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    row.append(a);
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
  prices.append(el('div', 'pl-installment', p.installment || ''));
  return prices;
}

function buildCard(p, config, eager) {
  const li = el('li', 'pl-card');
  li.append(el('h3', 'pl-name', p.name));

  const meta = el('div', 'pl-meta');
  if (p.model) meta.append(buildModel(p));
  meta.append(buildRating(p));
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

  // one step = the number of whole cards visible at once (e.g. 4 for 4.3 per view)
  const metrics = (track) => {
    const card = track.firstElementChild;
    const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
    const cardStep = (card?.offsetWidth || track.clientWidth) + gap;
    const perStep = Math.max(1, Math.floor((track.clientWidth + gap) / cardStep + 0.01));
    const pages = Math.max(1, Math.ceil(track.children.length / perStep));
    return { step: cardStep * perStep, pages };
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
