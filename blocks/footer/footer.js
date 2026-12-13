import { getMetadata } from '../../scripts/aem.js';
import { loadFragment } from '../fragment/fragment.js';

// fields shown for each item type, mirroring the "condition" rules in
// blocks/footer-menu/_footer-menu.json.
// Universal Editor only hides a field, it keeps its old value, so hidden fields are ignored here.
export const FIELDS = {
  disclaimer: ['label', 'description'],
  column: ['label'],
  heading: ['label'],
  link: ['label', 'linkUrl', 'newTab'],
  social: ['url', 'image'],
  legal: ['label', 'url', 'newTab'],
  copyright: ['label', 'url', 'image', 'newTab', 'position'],
};
// field held by each cell of a row, in the order of the model (_footer-menu.json)
export const COLUMNS = ['type', 'label', 'url', 'description', 'image', 'linkUrl', 'newTab', 'position'];
const TYPES = Object.keys(FIELDS);
// content authored with the old types keeps working
const TYPE_ALIASES = {
  note: 'disclaimer', about: 'disclaimer', contact: 'disclaimer', badge: 'copyright',
};

const SOCIAL_ATTR = 'viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"';
const SOCIAL_ICONS = {
  facebook: `<svg ${SOCIAL_ATTR}><path d="M13.5 21v-7.5H16l.5-3h-3V8.7c0-.9.3-1.5 1.6-1.5h1.5V4.5c-.3 0-1.2-.1-2.2-.1-2.3 0-3.9 1.4-3.9 4v2.1H8v3h2.5V21z"/></svg>`,
  youtube: `<svg ${SOCIAL_ATTR}><path d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2C2 8.8 2 12 2 12s0 3.2.4 4.8a2.5 2.5 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8c.4-1.6.4-4.8.4-4.8s0-3.2-.4-4.8zM10 15V9l5.2 3z"/></svg>`,
  instagram: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="5"/><circle cx="12" cy="12" r="3.6"/><circle cx="17" cy="7" r="1" fill="currentColor" stroke="none"/></svg>',
  linkedin: `<svg ${SOCIAL_ATTR}><path d="M5.2 9.5h2.9V19H5.2zM6.6 5a1.7 1.7 0 1 1 0 3.400 1.700 1.700 0 0 1 0-3.400zM10 9.500h2.800v1.300c.4-.8 1.400-1.500 2.900-1.500 3 0 3.600 2 3.600 4.600V19h-2.900v-4.500c0-1.100 0-2.500-1.500-2.500s-1.700 1.200-1.700 2.400V19H10z"/></svg>`,
  zalo: '<span class="footer-social-text" aria-hidden="true">Zalo</span>',
  tiktok: '<span class="footer-social-text" aria-hidden="true">TT</span>',
};

const GLOBE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.500 2.600 3.700 5.600 3.700 9S14.500 18.400 12 21c-2.500-2.600-3.700-5.600-3.700-9S9.500 5.600 12 3z"/></svg>';
const ARROW = '<svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M3 9l6-6M4 3h5v5"/></svg>';

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const normalize = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');

/** Lets authors type "/terms", "https://...", "www.lg.com", "#", "mailto:..." */
function toHref(value) {
  const v = (value || '').trim();
  if (!v) return '';
  if (/^(https?:|mailto:|tel:|\/|#)/i.test(v)) return v;
  if (/^www\./i.test(v)) return `https://${v}`;
  return `/${v.replace(/^\/+/, '')}`;
}

/** Logs an authoring problem so it can be found in the browser console */
function warn(item, message) {
  // eslint-disable-next-line no-console
  console.warn(`[footer] ${item.type} "${item.label || item.href || '(no text)'}": ${message}`);
}

/**
 * Lists the required fields an item is missing: link, social and legal items need a link;
 * link and legal also need display text (social has no display text field).
 * Also used by the footer-menu block to show the warnings while authors edit /footer.
 */
export function findProblems(item) {
  const problems = [];
  if (['link', 'legal'].includes(item.type) && !item.label) problems.push('missing Display text');
  if (['link', 'social', 'legal'].includes(item.type) && !item.href) problems.push('missing Link');
  return problems;
}

function validate(item) {
  findProblems(item).forEach((m) => warn(item, m));
  return item;
}

/** The arrow icon and target=_blank only appear when the author ticks "Open in new tab" */
function makeLink(label, href, className = '', newTab = false) {
  const a = el('a', className, label);
  if (href) a.href = href;
  if (newTab) {
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.classList.add('is-external');
    a.insertAdjacentHTML('beforeend', ARROW);
  }
  return a;
}

/** Turns e-mail addresses and URLs inside a line of text into links */
function linkify(line) {
  const frag = document.createDocumentFragment();
  const re = /([\w.+-]+@[\w-]+(?:\.[\w-]+)+)|(https?:\/\/[^\s]+)/g;
  let last = 0;
  let m = re.exec(line);
  while (m) {
    if (m.index > last) frag.append(line.slice(last, m.index));
    const a = el('a', 'footer-inline-link', m[0]);
    a.href = m[1] ? `mailto:${m[1]}` : m[2];
    frag.append(a);
    last = m.index + m[0].length;
    m = re.exec(line);
  }
  if (last < line.length) frag.append(line.slice(last));
  return frag;
}

/** Splits a cell into lines at paragraph and <br> boundaries, so no text is lost or flattened */
function cellLines(cell) {
  if (!cell) return [];
  const html = cell.innerHTML.replace(/<\/(p|div|li)>|<br\s*\/?>/gi, '\n');
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  return tmp.textContent.split(/\n+/).map((l) => l.trim()).filter(Boolean);
}

const RICH_TAGS = new Set(['P', 'BR', 'A', 'STRONG', 'B', 'EM', 'I', 'U', 'S', 'SUB', 'SUP', 'UL', 'OL', 'LI']);
const SKIPPED_TAGS = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED']);
const SAFE_HREF = /^(https?:|mailto:|tel:|\/|#)/i;

/** Copies the allowed tags of a rich text cell; other tags are removed but their text is kept */
function copyRich(from, to) {
  from.childNodes.forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) {
      to.append(child.textContent);
      return;
    }
    if (child.nodeType !== Node.ELEMENT_NODE || SKIPPED_TAGS.has(child.tagName)) return;
    if (!RICH_TAGS.has(child.tagName)) {
      copyRich(child, to);
      return;
    }
    const copy = document.createElement(child.tagName);
    if (child.tagName === 'A') {
      const href = child.getAttribute('href') || '';
      if (SAFE_HREF.test(href)) copy.setAttribute('href', href);
      copy.className = 'footer-inline-link';
      if (child.target === '_blank') {
        copy.target = '_blank';
        copy.rel = 'noopener noreferrer';
      }
    }
    copyRich(child, copy);
    to.append(copy);
  });
}

/** Plain URLs and e-mail addresses typed in the text (outside a link) become links */
function autoLink(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) {
    if (!walker.currentNode.parentElement?.closest('a')) nodes.push(walker.currentNode);
  }
  nodes.forEach((node) => node.replaceWith(linkify(node.textContent)));
}

/**
 * The description is rich text: paragraphs, bold and links are kept.
 * Content entered when it was a plain text area (one paragraph per line) keeps working.
 */
function richContent(cell) {
  const root = el('div');
  if (!cell) return root;
  if (cell.querySelector('p, ul, ol')) copyRich(cell, root);
  else cellLines(cell).forEach((line) => root.append(el('p', '', line)));
  autoLink(root);
  return root;
}

const rawLink = (cell) => cell?.querySelector('a')?.getAttribute('href') || cell?.textContent.trim() || '';

/**
 * Each row of the footer-menu block is one item:
 * [type, label, url, description, image(+alt), linkUrl, newTab, position]
 * Type "link" keeps its URL in linkUrl (required); the other types use url.
 */
export function parseRow(row) {
  const cells = [...row.children];
  const text = (i) => cells[i]?.textContent.trim() || '';
  const raw = normalize(text(0));
  const alias = TYPE_ALIASES[raw] || raw;
  const type = TYPES.includes(alias) ? alias : 'link';
  const has = (field) => FIELDS[type].includes(field);
  let href = '';
  // a Link keeps its URL in linkUrl; items created before that field existed used url
  if (has('linkUrl')) href = rawLink(cells[5]) || rawLink(cells[2]);
  else if (has('url')) href = rawLink(cells[2]);
  // description may be several paragraphs (or lines): keep each one, do not flatten them
  const lines = has('description') ? cellLines(cells[3]) : [];
  return {
    type,
    label: has('label') ? text(1) : '',
    href: toHref(href),
    description: lines.join(' '),
    lines,
    descriptionCell: has('description') ? cells[3] || null : null,
    picture: has('image') ? cells[4]?.querySelector('picture, img') || null : null,
    newTab: has('newTab') && /true/i.test(text(6)),
    position: has('position') && /right/i.test(text(7)) ? 'right' : 'left',
  };
}

function parseItems(block) {
  return [...block.children].map(parseRow).map(validate)
    .filter((item) => item.label || item.description || item.picture || item.href || item.type === 'column');
}

/** Groups the flat rows: column > group (heading + links) */
function buildModel(items) {
  const model = {
    disclaimers: [], columns: [], socials: [], legal: [], copyright: [],
  };
  let column = null;
  let group = null;
  items.forEach((item) => {
    switch (item.type) {
      case 'disclaimer': model.disclaimers.push(item); break;
      case 'social': model.socials.push(item); break;
      case 'legal': model.legal.push(item); break;
      case 'copyright': model.copyright.push(item); break;
      case 'column':
        column = [];
        group = null;
        model.columns.push(column);
        break;
      case 'heading':
        if (!column) { column = []; model.columns.push(column); }
        group = { title: item.label, links: [] };
        column.push(group);
        break;
      default: // link
        if (!column) { column = []; model.columns.push(column); }
        if (!group) { group = { title: '', links: [] }; column.push(group); }
        group.links.push(item);
    }
  });
  return model;
}

const desktop = window.matchMedia('(width >= 900px)');

function buildColumns(columns) {
  const wrap = el('div', 'footer-cols');
  columns.forEach((column) => {
    const col = el('div', 'footer-col');
    column.forEach((group) => {
      const section = el('section', 'footer-group');
      const list = el('ul', 'footer-links');
      group.links.forEach((link) => {
        const li = el('li');
        li.append(makeLink(link.label, link.href, '', link.newTab));
        list.append(li);
      });
      if (group.title) {
        const title = el('h3', 'footer-title');
        const button = el('button', '', group.title);
        button.type = 'button';
        button.setAttribute('aria-expanded', 'false');
        button.addEventListener('click', () => {
          if (desktop.matches) return;
          const open = button.getAttribute('aria-expanded') === 'true';
          button.setAttribute('aria-expanded', String(!open));
          section.classList.toggle('open', !open);
        });
        title.append(button);
        section.append(title);
      }
      section.append(list);
      col.append(section);
    });
    wrap.append(col);
  });
  return wrap;
}

/** Network name from the link (or the optional text), e.g. facebook.com -> facebook */
const SOCIAL_HOSTS = [
  ['facebook', /facebook\.com|fb\.com|fb\.me/], ['youtube', /youtube\.com|youtu\.be/],
  ['instagram', /instagram\.com/], ['linkedin', /linkedin\.com/], ['zalo', /zalo\.me|zalo\.vn/],
  ['tiktok', /tiktok\.com/],
];

function socialName(item) {
  const key = normalize(`${item.href} ${item.label}`);
  const hit = SOCIAL_HOSTS.find(([name, re]) => re.test(key) || key.includes(name));
  return hit ? hit[0] : '';
}

function buildSocials(socials) {
  const list = el('ul', 'footer-social');
  socials.forEach((item) => {
    const name = socialName(item);
    const title = item.label || (name ? name.charAt(0).toUpperCase() + name.slice(1) : 'Social');
    if (!name && !item.picture) warn(item, 'network not recognised from the Link, add an Image as the icon');
    const li = el('li');
    const a = el('a', 'footer-social-link');
    if (item.href) a.href = item.href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.setAttribute('aria-label', title);
    a.title = title;
    if (item.picture) a.append(item.picture);
    else a.innerHTML = name ? SOCIAL_ICONS[name] : `<span class="footer-social-text" aria-hidden="true">${title.charAt(0).toUpperCase()}</span>`;
    li.append(a);
    list.append(li);
  });
  return list;
}

// eslint-disable-next-line max-len
/** Country and language come from the page itself: <html lang>, the "locale" page metadata, else the first path segment */
function detectLocale() {
  let lang = document.documentElement.lang || '';
  const meta = getMetadata('locale') || getMetadata('og:locale') || '';
  if (!/[-_][A-Za-z]{2}$/.test(lang) && /^[a-z]{2}[-_][A-Za-z]{2}$/i.test(meta)) lang = meta;
  if (!/[-_][A-Za-z]{2}$/.test(lang)) {
    const seg = window.location.pathname.split('/').filter(Boolean)[0] || '';
    if (/^[a-z]{2}$/i.test(seg)) lang = `${lang || 'en'}-${seg.toUpperCase()}`;
  }
  return lang.replace('_', '-');
}

function buildLanguage() {
  const locale = detectLocale();
  if (!locale) return null;
  try {
    const [language, region] = locale.split('-');
    const parts = [];
    if (region) parts.push(new Intl.DisplayNames([locale], { type: 'region' }).of(region.toUpperCase()));
    parts.push(new Intl.DisplayNames([locale], { type: 'language' }).of(language));
    const span = el('span', 'footer-language', parts.filter(Boolean).join(', '));
    span.insertAdjacentHTML('afterbegin', GLOBE);
    return span;
  } catch (e) {
    return null;
  }
}

/** One row per disclaimer item: optional title, then the rich text under it */
function buildDisclaimers(list) {
  const wrap = el('div', 'footer-disclaimer');
  list.forEach((item) => {
    const row = el('div', 'footer-disclaimer-row');
    const body = el('div', 'footer-disclaimer-text');
    const content = richContent(item.descriptionCell);
    if (content.childNodes.length) {
      if (item.label) row.append(el('p', 'footer-disclaimer-label', item.label));
      body.append(...content.childNodes);
    } else if (item.label) {
      body.append(el('p', '', item.label));
    }
    if (!body.childNodes.length) return;
    row.append(body);
    wrap.append(row);
  });
  return wrap;
}

function buildTop(model) {
  const top = el('div', 'footer-top');
  if (model.disclaimers.length) top.append(buildDisclaimers(model.disclaimers));
  if (model.columns.length) top.append(buildColumns(model.columns));

  const language = buildLanguage();
  if (language || model.socials.length) {
    const meta = el('div', 'footer-meta');
    if (language) meta.append(language);
    if (model.socials.length) meta.append(buildSocials(model.socials));
    top.append(meta);
  }
  return top;
}

function buildBottom(model) {
  if (!model.legal.length && !model.copyright.length) return null;
  const bottom = el('div', 'footer-bottom');

  // the legal links use the whole width of the footer
  if (model.legal.length) {
    const list = el('ul', 'footer-legal');
    model.legal.forEach((item) => {
      const li = el('li');
      li.append(makeLink(item.label, item.href, '', item.newTab));
      list.append(li);
    });
    bottom.append(list);
  }

  // eslint-disable-next-line max-len
  // copyright and badge are one type: an item with an image is a badge, without one it is a text line
  const badgeItems = model.copyright.filter((c) => c.picture);
  const textItems = model.copyright.filter((c) => !c.picture);
  if (!textItems.length && !badgeItems.length) return bottom;

  const row = el('div', 'footer-bottom-row');
  const text = el('div', 'footer-bottom-text');
  textItems.forEach((c) => {
    const p = el('p', `footer-copyright is-${c.position}`);
    if (c.href) p.append(makeLink(c.label, c.href, '', c.newTab));
    else p.textContent = c.label;
    text.append(p);
  });
  row.append(text);

  if (badgeItems.length) {
    const badges = el('div', 'footer-badges');
    badgeItems.forEach((b) => {
      const a = el('a', 'footer-badge');
      if (b.href) a.href = b.href;
      a.setAttribute('aria-label', b.label);
      a.append(b.picture);
      if (b.label) a.append(el('span', 'footer-badge-label', b.label));
      if (b.newTab) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
      badges.append(a);
    });
    row.append(badges);
  }
  bottom.append(row);
  return bottom;
}

/**
 * The footer reads its content from the /footer page. That page holds ONE "Footer Menu" block:
 * each row is one item (type, label, link, description, image).
 * @param {Element} block
 */
export default async function decorate(block) {
  const footerMeta = getMetadata('footer');
  block.textContent = '';
  const footerPath = footerMeta ? new URL(footerMeta, window.location).pathname : '/footer';
  const fragment = await loadFragment(footerPath);
  const menuBlock = fragment?.querySelector('.footer-menu');

  const footer = el('div', 'footer-wrap');
  if (!menuBlock) {
    // no Footer Menu block yet: show the content as is so authors can see and edit it
    if (fragment) footer.append(...fragment.childNodes);
    block.append(footer);
    return;
  }

  const model = buildModel(parseItems(menuBlock));
  footer.append(buildTop(model));
  const bottom = buildBottom(model);
  if (bottom) footer.append(bottom);
  block.append(footer);
}
