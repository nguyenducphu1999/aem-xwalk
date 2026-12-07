import { getMetadata } from '../../scripts/aem.js';
import { loadFragment } from '../fragment/fragment.js';

const TYPES = ['note', 'about', 'contact', 'column', 'heading', 'link', 'language', 'social', 'legal', 'copyright', 'badge'];

const SOCIAL_ATTR = 'viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"';
const SOCIAL_ICONS = {
  facebook: `<svg ${SOCIAL_ATTR}><path d="M13.5 21v-7.5H16l.5-3h-3V8.7c0-.9.3-1.5 1.6-1.5h1.5V4.5c-.3 0-1.2-.1-2.2-.1-2.3 0-3.9 1.4-3.9 4v2.1H8v3h2.5V21z"/></svg>`,
  youtube: `<svg ${SOCIAL_ATTR}><path d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2C2 8.8 2 12 2 12s0 3.2.4 4.8a2.5 2.5 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8c.4-1.6.4-4.8.4-4.8s0-3.2-.4-4.8zM10 15V9l5.2 3z"/></svg>`,
  instagram: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="5"/><circle cx="12" cy="12" r="3.6"/><circle cx="17" cy="7" r="1" fill="currentColor" stroke="none"/></svg>',
  linkedin: `<svg ${SOCIAL_ATTR}><path d="M5.2 9.5h2.9V19H5.2zM6.6 5a1.7 1.7 0 1 1 0 3.400 1.700 1.700 0 0 1 0-3.400zM10 9.500h2.800v1.300c.4-.8 1.400-1.500 2.900-1.500 3 0 3.600 2 3.600 4.600V19h-2.900v-4.500c0-1.100 0-2.500-1.500-2.500s-1.700 1.200-1.700 2.400V19H10z"/></svg>`,
  zalo: '<span class="footer-social-text" aria-hidden="true">Zalo</span>',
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

function isExternal(href) {
  try {
    return /^https?:/i.test(href) && new URL(href, window.location.href).origin !== window.location.origin;
  } catch (e) {
    return false;
  }
}

function makeLink(label, href, className = '') {
  const a = el('a', className, label);
  if (href) a.href = href;
  if (isExternal(href)) {
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.insertAdjacentHTML('beforeend', ARROW);
  }
  return a;
}

/** Splits a cell into lines at paragraph and <br> boundaries, so no text is lost or flattened */
function cellLines(cell) {
  if (!cell) return [];
  const html = cell.innerHTML.replace(/<\/(p|div|li)>|<br\s*\/?>/gi, '\n');
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  return tmp.textContent.split(/\n+/).map((l) => l.trim()).filter(Boolean);
}

/** Each row of the footer-menu block is one item: [type, label, url, description, image] */
function parseItems(block) {
  return [...block.children].map((row) => {
    const cells = [...row.children];
    const text = (i) => cells[i]?.textContent.trim() || '';
    const anchor = cells[2]?.querySelector('a');
    const type = normalize(text(0));
    // description may be several paragraphs (or lines): keep each one, do not flatten them
    const lines = cellLines(cells[3]);
    return {
      type: TYPES.includes(type) ? type : 'link',
      label: text(1),
      href: toHref(anchor?.getAttribute('href') || text(2)),
      description: lines.join(' '),
      lines,
      picture: cells[4]?.querySelector('picture, img') || null,
    };
  }).filter((item) => item.label || item.description || item.picture || item.type === 'column');
}

/** Groups the flat rows: column > group (heading + links) */
function buildModel(items) {
  const model = {
    notes: [],
    about: null,
    contacts: [],
    columns: [],
    language: null,
    socials: [],
    legal: [],
    copyright: [],
    badges: [],
  };
  let column = null;
  let group = null;
  items.forEach((item) => {
    switch (item.type) {
      case 'note': model.notes.push(item); break;
      case 'about': model.about = item; break;
      case 'contact': model.contacts.push(item); break;
      case 'language': model.language = item; break;
      case 'social': model.socials.push(item); break;
      case 'legal': model.legal.push(item); break;
      case 'copyright': model.copyright.push(item); break;
      case 'badge': model.badges.push(item); break;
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
        li.append(makeLink(link.label, link.href));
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

function buildSocials(socials) {
  const list = el('ul', 'footer-social');
  socials.forEach((item) => {
    const key = normalize(`${item.href} ${item.label}`);
    const name = Object.keys(SOCIAL_ICONS).find((k) => key.includes(k));
    const li = el('li');
    const a = el('a', 'footer-social-link');
    if (item.href) a.href = item.href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.setAttribute('aria-label', item.label);
    a.title = item.label;
    a.innerHTML = name ? SOCIAL_ICONS[name] : `<span class="footer-social-text" aria-hidden="true">${item.label.charAt(0).toUpperCase()}</span>`;
    li.append(a);
    list.append(li);
  });
  return list;
}

function buildTop(model) {
  const top = el('div', 'footer-top');

  if (model.notes.length) {
    const notes = el('div', 'footer-notes');
    model.notes.forEach((n) => notes.append(el('p', '', n.label)));
    top.append(notes);
  }

  if (model.about) {
    const about = el('div', 'footer-about');
    about.append(el('strong', '', model.about.label));
    const body = el('div', 'footer-about-text');
    (model.about.lines.length ? model.about.lines : [model.about.description])
      .filter(Boolean).forEach((line) => body.append(el('p', '', line)));
    about.append(body);
    if (model.about.href) about.append(makeLink('Thêm', model.about.href, 'footer-more'));
    top.append(about);
  }

  if (model.contacts.length) {
    const contact = el('div', 'footer-contact');
    model.contacts.forEach((c) => {
      const item = el('div', 'footer-contact-item');
      item.append(c.href ? makeLink(c.label, c.href, 'footer-contact-link') : el('strong', '', c.label));
      c.lines.forEach((line) => item.append(el('p', 'footer-contact-line', line)));
      contact.append(item);
    });
    top.append(contact);
  }

  if (model.columns.length) top.append(buildColumns(model.columns));

  if (model.language || model.socials.length) {
    const meta = el('div', 'footer-meta');
    if (model.language) {
      const lang = makeLink(model.language.label, model.language.href, 'footer-language');
      lang.insertAdjacentHTML('afterbegin', GLOBE);
      meta.append(lang);
    }
    if (model.socials.length) meta.append(buildSocials(model.socials));
    top.append(meta);
  }
  return top;
}

function buildBottom(model) {
  if (!model.legal.length && !model.copyright.length && !model.badges.length) return null;
  const bottom = el('div', 'footer-bottom');
  const text = el('div', 'footer-bottom-text');

  if (model.legal.length) {
    const list = el('ul', 'footer-legal');
    model.legal.forEach((item) => {
      const li = el('li');
      li.append(makeLink(item.label, item.href));
      list.append(li);
    });
    text.append(list);
  }
  model.copyright.forEach((c) => {
    const p = el('p', 'footer-copyright');
    if (c.href) p.append(makeLink(c.label, c.href));
    else p.textContent = c.label;
    text.append(p);
  });
  bottom.append(text);

  if (model.badges.length) {
    const badges = el('div', 'footer-badges');
    model.badges.forEach((b) => {
      const a = el('a', 'footer-badge');
      if (b.href) a.href = b.href;
      a.setAttribute('aria-label', b.label);
      if (b.picture) {
        a.append(b.picture);
        // keep the text next to the logo, do not drop it
        if (b.label) a.append(el('span', 'footer-badge-label', b.label));
      } else a.textContent = b.label;
      if (isExternal(b.href)) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
      badges.append(a);
    });
    bottom.append(badges);
  }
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
