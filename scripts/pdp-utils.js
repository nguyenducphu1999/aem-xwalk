import {
  getMetadata, createOptimizedPicture, loadCSS,
} from './aem.js';

const jsonCache = new Map();

/* ------------------------------------------------------------------ */
/* DOM helpers                                                         */
/* ------------------------------------------------------------------ */

/**
 * Tiny hyperscript helper.
 * h('a', { class: 'x', href: '/y', text: 'Hi' }, child1, child2)
 */
export function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  Object.entries(props).forEach(([key, value]) => {
    if (value === undefined || value === null || value === false) return;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on') && typeof value === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else node.setAttribute(key, value === true ? '' : value);
  });
  children.flat().forEach((child) => {
    if (child === undefined || child === null || child === false) return;
    node.append(child.nodeType ? child : document.createTextNode(child));
  });
  return node;
}

/* ------------------------------------------------------------------ */
/* Config + data loading                                               */
/* ------------------------------------------------------------------ */

function toLocalPath(href) {
  try {
    const url = new URL(href, window.location.origin);
    return url.origin === window.location.origin ? `${url.pathname}${url.search}` : href;
  } catch (e) {
    return href;
  }
}

/**
 * Reads the key/value rows of a block:
 *   | product-data | /data/oled65c66lb.json |
 * Key-value block rows as written by Universal Editor ([field name | value]).
 * Names are matched without case, spaces or dashes ("Product Data" -> "productdata").
 * If the value cell holds a link, the href is used (same-origin -> path only).
 */
export function readConfig(block) {
  const config = {};
  [...block.children].forEach((row) => {
    const [keyCell, valueCell] = row.children;
    if (!keyCell || !valueCell) return;
    const key = keyCell.textContent.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!key) return;
    const link = valueCell.querySelector('a');
    config[key] = link ? toLocalPath(link.getAttribute('href')) : valueCell.textContent.trim();
  });
  return config;
}

export function getByPath(obj, path) {
  if (!path) return obj;
  return path.split('.').reduce((acc, part) => (acc == null ? acc : acc[part]), obj);
}

export async function fetchJson(url) {
  if (!jsonCache.has(url)) {
    jsonCache.set(url, fetch(url).then((resp) => {
      if (!resp.ok) throw new Error(`${resp.status} while loading ${url}`);
      return resp.json();
    }).catch((e) => {
      jsonCache.delete(url);
      throw e;
    }));
  }
  return jsonCache.get(url);
}

export function loadSharedStyles() {
  return loadCSS(`${window.hlx.codeBasePath}/styles/pdp-shared.css`);
}

/**
 * Resolves the product JSON for a block.
 *
 * Config field (block row OR page metadata):
 *   productdata      (metadata: product-data)      path/URL of the static JSON file
 *   productdatakey   (metadata: product-data-key)  optional dot-path inside the JSON
 *
 * Block row wins over page metadata, so one page can mix sources if needed.
 */
export async function loadProduct(block) {
  loadSharedStyles();
  const config = readConfig(block);
  const source = config.productdata || getMetadata('product-data');
  const rootKey = config.productdatakey || getMetadata('product-data-key');

  if (!source) {
    // eslint-disable-next-line no-console
    console.warn('[pdp] No "Product data" configured (block row or page metadata).', block);
    return { config, product: null };
  }
  try {
    const json = await fetchJson(source);
    const product = rootKey ? getByPath(json, rootKey) : (json.product || json);
    return { config, product: product || null };
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error('[pdp] Could not load product data', e);
    return { config, product: null };
  }
}

/** sections can be an array ([{id}]) or an object ({ id: {...} }). */
export function findSection(product, id) {
  const sections = product?.sections;
  if (!sections || !id) return null;
  if (Array.isArray(sections)) return sections.find((s) => s.id === id) || null;
  return sections[id] ? { id, ...sections[id] } : null;
}

/**
 * Block that cannot render (no product data, unknown section...):
 * nothing on the live site, a short message for authors in Universal Editor.
 */
export function showHint(block, message) {
  // eslint-disable-next-line no-console
  console.warn(`[pdp] ${message}`);
  block.replaceChildren();
  if (document.documentElement.classList.contains('adobe-ue-edit')) {
    block.append(h('p', { class: 'pdp-hint', text: message }));
  }
}

export function setAnchor(block, id) {
  if (!id) return;
  block.id = id;
  block.classList.add('pdp-anchor');
}

/* ------------------------------------------------------------------ */
/* Media                                                               */
/* ------------------------------------------------------------------ */

function createVideo(media) {
  const video = h('video', {
    poster: media.poster,
    loop: true,
    playsinline: true,
    preload: 'none',
    'aria-label': media.alt || '',
  });
  video.muted = true;
  video.src = media.src;

  const button = h('button', {
    type: 'button',
    class: 'pdp-video-toggle',
    'aria-label': 'Play video',
  });
  const sync = () => {
    button.setAttribute('aria-label', video.paused ? 'Play video' : 'Pause video');
    button.classList.toggle('is-playing', !video.paused);
  };
  button.addEventListener('click', () => {
    if (video.paused) video.play().catch(() => {}); else video.pause();
  });
  video.addEventListener('play', sync);
  video.addEventListener('pause', sync);

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduceMotion) {
    new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) video.play().catch(() => {});
        else video.pause();
      });
    }, { threshold: 0.4 }).observe(video);
  }
  return h('div', { class: 'pdp-media pdp-video' }, video, button);
}

function isExternal(src) {
  try {
    return new URL(src, window.location.href).origin !== window.location.origin;
  } catch (e) {
    return false;
  }
}

/**
 * media: { type?: 'image'|'video', src, alt?, poster? }
 * Images from another site (absolute URL, e.g. lg.com) are used as they are:
 * createOptimizedPicture only keeps the path and would drop the domain.
 */
export function renderMedia(media, { eager = false, sizes = [{ width: '1200' }] } = {}) {
  if (!media || !media.src) return h('div', { class: 'pdp-media pdp-media-empty' });
  if (media.type === 'video' || /\.(mp4|webm)(\?|$)/i.test(media.src)) return createVideo(media);
  if (isExternal(media.src)) {
    return h('picture', { class: 'pdp-media' }, h('img', {
      src: media.src,
      alt: media.alt || '',
      loading: eager ? 'eager' : 'lazy',
    }));
  }
  const picture = createOptimizedPicture(media.src, media.alt || '', eager, sizes);
  picture.classList.add('pdp-media');
  return picture;
}

export function renderCta(cta, className = '') {
  return h('a', {
    class: `button ${cta.variant || 'secondary'} ${className}`.trim(),
    href: cta.href || '#',
    target: cta.external ? '_blank' : undefined,
    rel: cta.external ? 'noopener' : undefined,
    text: cta.label,
  });
}

/* ------------------------------------------------------------------ */
/* Carousel (CSS scroll-snap)                                          */
/* ------------------------------------------------------------------ */

export function createCarousel(slides, { label = 'Carousel', dots = true, onChange } = {}) {
  const track = h('ul', { class: 'pdp-carousel-track' });
  slides.forEach((slide, i) => {
    track.append(h('li', {
      class: 'pdp-carousel-slide',
      role: 'group',
      'aria-roledescription': 'slide',
      'aria-label': `${i + 1} / ${slides.length}`,
    }, slide));
  });
  const items = [...track.children];
  let current = 0;

  const prev = h('button', {
    class: 'pdp-carousel-btn pdp-carousel-prev', type: 'button', 'aria-label': 'Previous slide',
  });
  const next = h('button', {
    class: 'pdp-carousel-btn pdp-carousel-next', type: 'button', 'aria-label': 'Next slide',
  });
  const dotBtns = items.map((_, i) => h('button', {
    class: 'pdp-carousel-dot',
    type: 'button',
    'aria-label': `Go to slide ${i + 1}`,
    onclick: () => go(i), // eslint-disable-line no-use-before-define
  }));

  function update(index) {
    current = index;
    prev.disabled = index <= 0;
    next.disabled = index >= items.length - 1;
    dotBtns.forEach((d, i) => d.setAttribute('aria-current', i === index ? 'true' : 'false'));
    if (onChange) onChange(index);
  }

  function go(i) {
    const index = Math.max(0, Math.min(i, items.length - 1));
    track.scrollTo({ left: items[index].offsetLeft, behavior: 'smooth' });
    update(index);
  }

  prev.addEventListener('click', () => go(current - 1));
  next.addEventListener('click', () => go(current + 1));

  let raf;
  track.addEventListener('scroll', () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const left = track.scrollLeft;
      const index = items.reduce((best, item, i) => (
        Math.abs(item.offsetLeft - left) < Math.abs(items[best].offsetLeft - left) ? i : best
      ), 0);
      if (index !== current) update(index);
    });
  }, { passive: true });

  const multiple = items.length > 1;
  const root = h(
    'div',
    {
      class: `pdp-carousel${multiple ? '' : ' is-single'}`,
      role: 'region',
      'aria-roledescription': 'carousel',
      'aria-label': label,
    },
    track,
    multiple ? prev : null,
    multiple ? next : null,
    multiple && dots ? h('div', { class: 'pdp-carousel-dots' }, dotBtns) : null,
  );
  update(0);
  return { root, go, getIndex: () => current };
}

/* ------------------------------------------------------------------ */
/* Paged carousel: several cards per view, "1 / 2" pager underneath    */
/* ------------------------------------------------------------------ */

export function createPagedCarousel(slides, { label = 'Carousel' } = {}) {
  const track = h('ul', { class: 'pdp-carousel-track' });
  slides.forEach((slide, i) => {
    track.append(h('li', {
      class: 'pdp-carousel-slide',
      role: 'group',
      'aria-roledescription': 'slide',
      'aria-label': `${i + 1} / ${slides.length}`,
    }, slide));
  });
  const items = [...track.children];
  const prev = h('button', {
    class: 'pdp-pager-btn pdp-pager-prev', type: 'button', 'aria-label': 'Previous page',
  });
  const next = h('button', {
    class: 'pdp-pager-btn pdp-pager-next', type: 'button', 'aria-label': 'Next page',
  });
  const status = h('span', { class: 'pdp-pager-status', 'aria-live': 'polite' });
  const pager = h('div', { class: 'pdp-pager' }, prev, status, next);
  let page = 0;

  const perView = () => {
    const first = items[0];
    if (!first || !first.offsetWidth) return 1;
    const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
    return Math.max(1, Math.round((track.clientWidth + gap) / (first.offsetWidth + gap)));
  };
  const pageCount = () => Math.max(1, Math.ceil(items.length / perView()));

  const render = () => {
    const total = pageCount();
    page = Math.min(page, total - 1);
    status.textContent = `${page + 1} / ${total}`;
    prev.disabled = page <= 0;
    next.disabled = page >= total - 1;
    pager.hidden = total <= 1;
  };

  const go = (target) => {
    page = Math.max(0, Math.min(target, pageCount() - 1));
    const item = items[Math.min(page * perView(), items.length - 1)];
    track.scrollTo({ left: item.offsetLeft - items[0].offsetLeft, behavior: 'smooth' });
    render();
  };

  prev.addEventListener('click', () => go(page - 1));
  next.addEventListener('click', () => go(page + 1));

  let raf;
  track.addEventListener('scroll', () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const atEnd = track.scrollLeft + track.clientWidth >= track.scrollWidth - 2;
      const left = track.scrollLeft + items[0].offsetLeft;
      const index = items.reduce((best, item, i) => (
        Math.abs(item.offsetLeft - left) < Math.abs(items[best].offsetLeft - left) ? i : best
      ), 0);
      page = atEnd ? pageCount() - 1 : Math.floor(index / perView());
      render();
    });
  }, { passive: true });
  new ResizeObserver(render).observe(track);

  const root = h(
    'div',
    {
      class: 'pdp-carousel pdp-paged', role: 'region', 'aria-roledescription': 'carousel', 'aria-label': label,
    },
    track,
    pager,
  );
  render();
  return { root, go };
}
