import { getMetadata } from '../../scripts/aem.js';
import { loadFragment } from '../fragment/fragment.js';

const desktop = window.matchMedia('(width >= 900px)');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const SVG = 'viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
const ICONS = {
  search: `<svg ${SVG}><circle cx="11" cy="11" r="7"/><path d="M20 20l-4.2-4.2"/></svg>`,
  cart: `<svg ${SVG}><path d="M3 4h2.5l2.2 10.2a1 1 0 0 0 1 .8h8.6a1 1 0 0 0 1-.8L20 8H6.2"/><circle cx="9.5" cy="19.5" r="1.4"/><circle cx="17" cy="19.5" r="1.4"/></svg>`,
  user: `<svg ${SVG}><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/></svg>`,
  prev: `<svg ${SVG}><path d="M15 5l-7 7 7 7"/></svg>`,
  next: `<svg ${SVG}><path d="M9 5l7 7-7 7"/></svg>`,
  pause: `<svg ${SVG}><path d="M9 5v14M15 5v14" stroke-width="2.6"/></svg>`,
  play: `<svg ${SVG}><path d="M8 5l11 7-11 7z" fill="currentColor"/></svg>`,
  close: `<svg ${SVG}><path d="M6 6l12 12M18 6L6 18"/></svg>`,
  arrow: '<svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M3 9l6-6M4 3h5v5"/></svg>',
};

// fields shown for each item type, mirroring the "condition" rules in
// blocks/header-menu/_header-menu.json.
// Universal Editor only hides a field, it keeps its old value, so hidden fields are ignored here.
export const FIELDS = {
  brand: ['url', 'image'],
  announcement: ['label', 'url', 'badge', 'description', 'image', 'newTab'],
  utility: ['label', 'url', 'newTab'],
  tool: ['label', 'url', 'newTab'],
  top: ['label', 'url', 'newTab'],
  side: ['label'],
  column: ['label'],
  heading: ['label'],
  link: ['label', 'badge', 'linkUrl', 'newTab'],
  promo: ['label', 'url', 'description', 'image', 'newTab'],
};
// field held by each cell of a row, in the order of the model (_header-menu.json)
export const COLUMNS = ['type', 'label', 'url', 'badge', 'description', 'image', 'linkUrl', 'newTab'];
const TYPES = Object.keys(FIELDS);

const el = (tag, className, html) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (html !== undefined) node.innerHTML = html;
  return node;
};

const normalize = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');

/** Lets authors type "/shop", "https://...", "www.lg.com", "#", "mailto:..." */
function toHref(value) {
  const v = (value || '').trim();
  if (!v) return '';
  if (/^(https?:|mailto:|tel:|\/|#)/i.test(v)) return v;
  if (/^www\./i.test(v)) return `https://${v}`;
  return `/${v.replace(/^\/+/, '')}`;
}

const rawLink = (cell) => cell?.querySelector('a')?.getAttribute('href') || cell?.textContent.trim() || '';

/** Logs an authoring problem so it can be found in the browser console */
function warn(item, message) {
  // eslint-disable-next-line no-console
  console.warn(`[header] ${item.type} "${item.label || '(no text)'}": ${message}`);
}

/**
 * Lists the required fields an item is missing.
 * Also used by the header-menu block to show the warnings while authors edit /nav.
 */
export function findProblems(item) {
  const problems = [];
  if (item.type === 'link') {
    if (!item.label) problems.push('missing Display text');
    if (!item.href) problems.push('missing Link');
  }
  if (item.type === 'promo') {
    const img = item.picture?.tagName === 'IMG' ? item.picture : item.picture?.querySelector('img');
    if (!img) problems.push('missing Image');
    else if (!img.alt) problems.push('missing Image alt text');
  }
  return problems;
}

function validate(item) {
  findProblems(item).forEach((m) => warn(item, m));
  return item;
}

/**
 * Each row of the header-menu block is one item:
 * [type, label, url, badge, description, image(+alt), linkUrl, newTab]
 * Type "link" keeps its URL in linkUrl (required); every other type uses url.
 */
export function parseRow(row) {
  const cells = [...row.children];
  const text = (i) => cells[i]?.textContent.trim() || '';
  const raw = normalize(text(0));
  const type = TYPES.includes(raw) ? raw : 'link';
  const has = (field) => FIELDS[type].includes(field);
  let href = '';
  // a Link keeps its URL in linkUrl; items created before that field existed used url
  if (has('linkUrl')) href = rawLink(cells[6]) || rawLink(cells[2]);
  else if (has('url')) href = rawLink(cells[2]);
  return {
    type,
    label: has('label') ? text(1) : '',
    href: toHref(href),
    badge: has('badge') ? text(3) : '',
    description: has('description') ? text(4) : '',
    picture: has('image') ? cells[5]?.querySelector('picture, img') || null : null,
    newTab: has('newTab') && /true/i.test(text(7)),
  };
}

function parseItems(block) {
  return [...block.children].map(parseRow).map(validate)
    .filter((item) => item.label || item.picture || item.href || item.type === 'column' || item.type === 'brand');
}

/** Groups the flat rows into a tree: top > (side | column > heading/link) + promo */
function buildModel(items) {
  const model = {
    brand: null, announcements: [], utilities: [], tools: [], tops: [],
  };
  let top = null;
  let column = null;
  items.forEach((item) => {
    switch (item.type) {
      case 'brand': model.brand = item; break;
      case 'announcement': model.announcements.push(item); break;
      case 'utility': model.utilities.push(item); break;
      case 'tool': model.tools.push(item); break;
      case 'top':
        top = {
          ...item, side: null, columns: [], promos: [],
        };
        column = null;
        model.tops.push(top);
        break;
      case 'side':
        if (!top) break;
        column = { items: [], title: item.label };
        top.side = column;
        break;
      case 'column':
        if (!top) break;
        column = { items: [] };
        top.columns.push(column);
        break;
      case 'promo':
        if (top) top.promos.push(item);
        break;
      default: // heading, link
        if (!top) break;
        if (!column) {
          column = { items: [] };
          top.columns.push(column);
        }
        column.items.push(item);
    }
  });
  return model;
}

/** The arrow icon and target=_blank only appear when the author ticks "Open in new tab" */
function makeLink(item, className = '') {
  const a = el('a', className);
  if (item.href) a.href = item.href;
  a.textContent = item.label;
  if (item.newTab) {
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.classList.add('is-external');
    a.insertAdjacentHTML('beforeend', ICONS.arrow);
  }
  if (item.badge) a.append(el('span', 'nav-badge', item.badge));
  return a;
}

function buildAnnouncements(list) {
  if (!list.length) return null;
  try {
    if (sessionStorage.getItem('nav-announce-closed') === '1') return null;
  } catch (e) { /* ignore */ }

  const bar = el('div', 'nav-announce');
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', 'Announcements');
  const messages = list.map((item) => {
    const p = el('p', 'nav-announce-msg');
    p.append(item.label);
    if (item.href) {
      const a = makeLink({ ...item, label: item.description || 'Learn more', badge: '' });
      p.append(' ', a);
    }
    return p;
  });
  const track = el('div', 'nav-announce-track');
  track.append(...messages);
  bar.append(track);

  const controls = el('div', 'nav-announce-controls');
  const button = (cls, label, icon) => {
    const b = el('button', cls, icon);
    b.type = 'button';
    b.setAttribute('aria-label', label);
    return b;
  };
  const prev = button('nav-announce-prev', 'Previous announcement', ICONS.prev);
  const toggle = button('nav-announce-toggle', 'Pause', ICONS.pause);
  const next = button('nav-announce-next', 'Next announcement', ICONS.next);
  const close = button('nav-announce-close', 'Close announcements', ICONS.close);
  if (messages.length > 1) {
    const group = el('div', 'nav-announce-pill');
    group.append(prev, toggle, next);
    controls.append(group);
  }
  controls.append(close);
  bar.append(controls);

  let index = 0;
  let paused = reduceMotion.matches;
  const show = (i) => {
    index = (i + messages.length) % messages.length;
    messages.forEach((m, n) => { m.hidden = n !== index; });
  };
  show(0);
  if (paused) toggle.innerHTML = ICONS.play;
  prev.addEventListener('click', () => show(index - 1));
  next.addEventListener('click', () => show(index + 1));
  toggle.addEventListener('click', () => {
    paused = !paused;
    toggle.innerHTML = paused ? ICONS.play : ICONS.pause;
    toggle.setAttribute('aria-label', paused ? 'Resume' : 'Pause');
  });
  if (messages.length > 1) {
    setInterval(() => { if (!paused && !document.hidden) show(index + 1); }, 5000);
  }
  close.addEventListener('click', () => {
    bar.remove();
    try { sessionStorage.setItem('nav-announce-closed', '1'); } catch (e) { /* ignore */ }
  });
  return bar;
}

function toolIcon(item) {
  // English keywords, plus unaccented Vietnamese ones so existing content keeps working
  const key = normalize(`${item.href} ${item.label}`);
  if (/tim.?kiem|search/.test(key)) return ICONS.search;
  if (/gio.?hang|cart|basket/.test(key)) return ICONS.cart;
  if (/dang.?nhap|tai.?khoan|account|login|user/.test(key)) return ICONS.user;
  return null;
}

const heading = (label) => {
  const p = el('p', 'nav-heading');
  p.textContent = label;
  return p;
};

function buildPanel(top) {
  const panel = el('div', 'nav-panel');
  const inner = el('div', 'nav-panel-inner');

  const body = el('div', 'nav-panel-body');
  if (top.side) {
    const side = el('div', 'nav-side');
    if (top.side.title) side.append(heading(top.side.title));
    top.side.items.forEach((item) => {
      side.append(item.type === 'heading' ? heading(item.label) : makeLink(item, 'nav-link'));
    });
    body.append(side);
  }
  const cols = el('div', 'nav-cols');
  top.columns.forEach((column) => {
    const c = el('div', 'nav-col');
    column.items.forEach((item) => {
      c.append(item.type === 'heading' ? heading(item.label) : makeLink(item, 'nav-link'));
    });
    cols.append(c);
  });
  if (cols.children.length) body.append(cols);
  inner.append(body);

  if (top.promos.length) {
    const promos = el('div', 'nav-promos');
    top.promos.forEach((promo) => {
      const a = el('a', 'nav-promo');
      if (promo.href) a.href = promo.href;
      if (promo.label || promo.description) {
        const text = el('span', 'nav-promo-text');
        const title = el('strong');
        title.textContent = promo.label;
        text.append(title);
        if (promo.description) {
          const sub = el('small');
          sub.innerHTML = promo.description;
          text.append(sub);
        }
        a.append(text);
        a.classList.add('has-text');
      }
      if (promo.picture) {
        const media = el('span', 'nav-promo-media');
        media.append(promo.picture);
        a.append(media);
      }
      promos.append(a);
    });
    inner.append(promos);
  }
  panel.append(inner);
  return panel;
}

function closeDrops(nav, except = null) {
  nav.querySelectorAll('.nav-drop[aria-expanded="true"]').forEach((li) => {
    if (li !== except) li.setAttribute('aria-expanded', 'false');
  });
}

function toggleMenu(nav, button, force) {
  const expanded = force !== undefined ? force : nav.getAttribute('aria-expanded') !== 'true';
  nav.setAttribute('aria-expanded', expanded ? 'true' : 'false');
  button.setAttribute('aria-label', expanded ? 'Close menu' : 'Open menu');
  document.body.style.overflowY = expanded && !desktop.matches ? 'hidden' : '';
  if (!expanded) closeDrops(nav);
}

function buildNav(model) {
  const nav = el('nav');
  nav.id = 'nav';
  nav.setAttribute('aria-label', 'Main navigation');
  nav.setAttribute('aria-expanded', 'false');
  const bar = el('div', 'nav-bar');

  const hamburger = el('button', 'nav-hamburger', '<span class="nav-hamburger-icon"></span>');
  hamburger.type = 'button';
  hamburger.setAttribute('aria-controls', 'nav');
  hamburger.setAttribute('aria-label', 'Open menu');

  const brand = el('div', 'nav-brand');
  if (model.brand) {
    const a = el('a');
    a.href = model.brand.href || '/';
    const logo = model.brand.picture;
    const img = logo?.tagName === 'IMG' ? logo : logo?.querySelector('img');
    a.setAttribute('aria-label', img?.alt || 'Home');
    if (logo) a.append(logo);
    else a.textContent = 'Home';
    brand.append(a);
  }

  const utility = el('ul', 'nav-utility');
  model.utilities.forEach((item) => {
    const li = el('li');
    li.append(makeLink(item));
    utility.append(li);
  });

  const menu = el('ul', 'nav-menu');
  model.tops.forEach((top) => {
    const li = el('li');
    li.append(makeLink(top));
    const hasPanel = top.side || top.columns.length || top.promos.length;
    if (hasPanel) {
      li.classList.add('nav-drop');
      li.setAttribute('aria-expanded', 'false');
      li.append(buildPanel(top));
    }
    menu.append(li);
  });

  const tools = el('ul', 'nav-tools');
  model.tools.forEach((item) => {
    const li = el('li');
    const a = makeLink({ ...item, badge: '' });
    const icon = toolIcon(item);
    if (icon) {
      a.classList.add('nav-tool-icon');
      if (icon === ICONS.search) a.classList.add('nav-tool-search');
      a.setAttribute('aria-label', item.label);
      a.title = item.label;
      a.innerHTML = `${icon}<span class="nav-tool-label">${item.label}</span>`;
    }
    li.append(a);
    tools.append(li);
  });

  bar.append(hamburger, brand, utility, menu, tools);
  nav.append(bar);

  // mega menu: hover and focus on desktop, tap to open the accordion on mobile
  let hoverTimer;
  menu.querySelectorAll(':scope > .nav-drop').forEach((li) => {
    const link = li.querySelector(':scope > a');
    const open = () => {
      clearTimeout(hoverTimer);
      closeDrops(nav, li);
      li.setAttribute('aria-expanded', 'true');
    };
    li.addEventListener('mouseenter', () => { if (desktop.matches) open(); });
    li.addEventListener('mouseleave', () => {
      if (!desktop.matches) return;
      hoverTimer = setTimeout(() => li.setAttribute('aria-expanded', 'false'), 120);
    });
    li.addEventListener('focusin', () => { if (desktop.matches) open(); });
    link.addEventListener('click', (e) => {
      if (desktop.matches && link.getAttribute('href')) return;
      e.preventDefault();
      const isOpen = li.getAttribute('aria-expanded') === 'true';
      closeDrops(nav);
      li.setAttribute('aria-expanded', isOpen ? 'false' : 'true');
    });
  });

  hamburger.addEventListener('click', () => toggleMenu(nav, hamburger));
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Escape') return;
    closeDrops(nav);
    if (nav.getAttribute('aria-expanded') === 'true') toggleMenu(nav, hamburger, false);
  });
  document.addEventListener('click', (e) => {
    if (desktop.matches && !nav.contains(e.target)) closeDrops(nav);
  });
  desktop.addEventListener('change', () => toggleMenu(nav, hamburger, false));
  return nav;
}

/**
 * The header reads its content from the /nav page, which holds ONE "Header Menu" block:
 * each row is one item (see parseRow).
 * @param {Element} block
 */
export default async function decorate(block) {
  const navMeta = getMetadata('nav');
  const navPath = navMeta ? new URL(navMeta, window.location).pathname : '/nav';
  const fragment = await loadFragment(navPath);

  block.textContent = '';
  const wrapper = el('div', 'nav-wrapper');
  const menuBlock = fragment?.querySelector('.header-menu');

  if (!menuBlock) {
    // no Header Menu block yet: show the raw content so authors can see and fix it
    if (fragment) wrapper.append(...fragment.childNodes);
    block.append(wrapper);
    return;
  }

  const model = buildModel(parseItems(menuBlock));
  const announce = buildAnnouncements(model.announcements);
  if (announce) wrapper.append(announce);
  wrapper.append(buildNav(model));
  block.append(wrapper);
}
