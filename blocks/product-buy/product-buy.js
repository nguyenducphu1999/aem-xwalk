import { createOptimizedPicture } from '../../scripts/aem.js';
import { moveInstrumentation } from '../../scripts/scripts.js';

const TYPES = [
  'crumb', 'image', 'title', 'model', 'rating', 'feature', 'link',
  'option-title', 'option', 'price', 'old-price', 'discount', 'member', 'member-banner',
  'installment', 'installment-step', 'installment-term', 'installment-bank', 'installment-note',
  'service', 'delivery', 'cta-primary', 'cta-secondary',
];

const SVG = 'viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
const ICONS = {
  prev: `<svg ${SVG}><path d="M15 5l-7 7 7 7"/></svg>`,
  next: `<svg ${SVG}><path d="M9 5l7 7-7 7"/></svg>`,
  star: `<svg ${SVG} fill="currentColor" stroke="none"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>`,
  share: `<svg ${SVG}><circle cx="6" cy="12" r="2.4"/><circle cx="18" cy="6" r="2.4"/><circle cx="18" cy="18" r="2.4"/><path d="M8.2 10.9l7.6-3.7M8.2 13.1l7.6 3.7"/></svg>`,
  close: `<svg ${SVG}><path d="M6 6l12 12M18 6L6 18"/></svg>`,
};

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const normalize = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');

/** Lets authors type "/vn/tv", "https://...", "www...", "#", "tel:..." */
function toHref(value) {
  const v = (value || '').trim();
  if (!v) return '';
  if (/^(https?:|mailto:|tel:|\/|#)/i.test(v)) return v;
  if (/^www\./i.test(v)) return `https://${v}`;
  return `/${v.replace(/^\/+/, '')}`;
}

/** Each row is one item: [type, label, url, value, description, image] */
function parseItems(block) {
  return [...block.children].map((row) => {
    const cells = [...row.children];
    const text = (i) => cells[i]?.textContent.trim() || '';
    const anchor = cells[2]?.querySelector('a');
    const type = normalize(text(0));
    return {
      row,
      type: TYPES.includes(type) ? type : 'feature',
      label: text(1),
      href: toHref(anchor?.getAttribute('href') || text(2)),
      value: text(3),
      description: text(4),
      picture: cells[5]?.querySelector('picture, img') || null,
    };
  }).filter((item) => item.label || item.picture);
}

const all = (items, type) => items.filter((i) => i.type === type);

/** Moves the Universal Editor attributes from the original row to the new element */
function bind(item, node) {
  moveInstrumentation(item.row, node);
  return node;
}

function link(item, className) {
  const a = el('a', className, item.label);
  if (item.href) a.href = item.href;
  return a;
}

function buildGallery(images, shareHref) {
  const wrap = el('section', 'pb-gallery');
  wrap.setAttribute('aria-label', 'Bộ sưu tập ảnh');
  const track = el('div', 'pb-slides');
  const thumbs = el('ul', 'pb-thumbs');
  images.forEach((item, i) => {
    const slide = el('div', 'pb-slide');
    slide.id = `pb-slide-${i}`;
    const img = item.picture.querySelector('img') || item.picture;
    slide.append(item.picture);
    bind(item, slide);
    track.append(slide);

    const li = el('li');
    const button = el('button');
    button.type = 'button';
    button.setAttribute('aria-label', `Ảnh ${i + 1}`);
    if (img?.src) button.append(createOptimizedPicture(img.src, img.alt || '', false, [{ width: '160' }]));
    button.addEventListener('click', () => {
      track.scrollTo({ left: slide.offsetLeft - track.offsetLeft, behavior: 'smooth' });
    });
    li.append(button);
    thumbs.append(li);
  });

  const counter = el('span', 'pb-counter', `1 / ${images.length}`);
  const go = (dir) => track.scrollBy({ left: dir * track.clientWidth, behavior: 'smooth' });
  const nav = el('div', 'pb-gallery-nav');
  const prev = el('button', 'pb-prev');
  prev.type = 'button';
  prev.setAttribute('aria-label', 'Ảnh trước');
  prev.innerHTML = ICONS.prev;
  const next = el('button', 'pb-next');
  next.type = 'button';
  next.setAttribute('aria-label', 'Ảnh sau');
  next.innerHTML = ICONS.next;
  prev.addEventListener('click', () => go(-1));
  next.addEventListener('click', () => go(1));
  nav.append(prev, counter, next);

  const update = () => {
    const i = Math.round(track.scrollLeft / Math.max(track.clientWidth, 1));
    counter.textContent = `${i + 1} / ${images.length}`;
    [...thumbs.children].forEach((li, n) => li.classList.toggle('active', n === i));
  };
  track.addEventListener('scroll', () => requestAnimationFrame(update), { passive: true });
  thumbs.firstElementChild?.classList.add('active');

  const share = el('button', 'pb-share');
  share.type = 'button';
  share.innerHTML = `${ICONS.share}<span>Chia sẻ</span>`;
  share.addEventListener('click', async () => {
    const url = shareHref || window.location.href;
    try {
      if (navigator.share) await navigator.share({ url, title: document.title });
      else {
        await navigator.clipboard.writeText(url);
        share.querySelector('span').textContent = 'Đã sao chép link';
      }
    } catch (e) { /* user cancelled */ }
  });

  if (images.length < 2) { nav.hidden = true; thumbs.hidden = true; }
  wrap.append(track, nav, thumbs, share);
  return wrap;
}

function buildOptions(items) {
  const groups = [];
  items.forEach((item) => {
    if (item.type === 'option-title') groups.push({ item, options: [] });
    else if (item.type === 'option') {
      if (!groups.length) groups.push({ item: null, options: [] });
      groups.at(-1).options.push(item);
    }
  });
  return groups.map((group) => {
    const fieldset = el('div', 'pb-options');
    fieldset.setAttribute('role', 'group');
    if (group.item) {
      fieldset.append(bind(group.item, el('p', 'pb-options-title', group.item.label)));
      fieldset.setAttribute('aria-label', group.item.label);
    }
    const list = el('div', 'pb-option-list');
    group.options.forEach((opt) => {
      const a = link(opt, 'pb-option');
      const selected = /^(selected|chon|true|x)$/i.test(normalize(opt.value));
      if (selected) {
        a.classList.add('selected');
        a.setAttribute('aria-current', 'true');
      }
      list.append(bind(opt, a));
    });
    fieldset.append(list);
    return fieldset;
  });
}

function buildPrice(items) {
  const price = items.find((i) => i.type === 'price');
  if (!price) return null;
  const box = el('div', 'pb-price');
  const row = el('div', 'pb-price-row');
  row.append(bind(price, el('strong', 'pb-price-now', price.label)));
  const old = items.find((i) => i.type === 'old-price');
  if (old) row.append(bind(old, el('s', 'pb-price-old', old.label)));
  const discount = items.find((i) => i.type === 'discount');
  if (discount) row.append(bind(discount, el('span', 'pb-discount', discount.label)));
  box.append(row);
  if (price.description) box.append(el('p', 'pb-price-note', price.description));
  const member = items.find((i) => i.type === 'member');
  if (member) {
    const m = el('p', 'pb-member');
    m.append(el('span', 'pb-member-label', member.label));
    if (member.value) m.append(el('strong', '', member.value));
    box.append(bind(member, m));
  }
  return box;
}

function buildMemberBanner(item) {
  if (!item) return null;
  const a = el(item.href ? 'a' : 'div', 'pb-banner');
  if (item.href) a.href = item.href;
  a.append(el('strong', '', item.label));
  if (item.description) a.append(el('span', '', item.description));
  return bind(item, a);
}

function buildInstallment(items) {
  const main = items.find((i) => i.type === 'installment');
  if (!main) return null;
  const wrap = el('div', 'pb-installment');
  const open = el('button', 'pb-installment-btn');
  open.type = 'button';
  open.append(el('strong', '', main.label));
  if (main.description) open.append(el('span', '', main.description));
  bind(main, open);

  const dialog = el('dialog', 'pb-dialog');
  dialog.setAttribute('aria-label', main.label);
  const head = el('div', 'pb-dialog-head');
  head.append(el('h2', '', main.label));
  const close = el('button', 'pb-dialog-close');
  close.type = 'button';
  close.setAttribute('aria-label', 'Đóng');
  close.innerHTML = ICONS.close;
  head.append(close);
  dialog.append(head);

  const body = el('div', 'pb-dialog-body');
  const steps = all(items, 'installment-step');
  if (steps.length) {
    const ol = el('ol', 'pb-steps');
    steps.forEach((s) => ol.append(bind(s, el('li', '', s.label))));
    body.append(el('h3', '', 'Các bước'), ol);
  }
  const terms = all(items, 'installment-term');
  if (terms.length) {
    const ul = el('ul', 'pb-terms');
    terms.forEach((t) => ul.append(bind(t, el('li', '', t.label))));
    body.append(el('h3', '', 'Kỳ hạn'), ul);
  }
  const banks = all(items, 'installment-bank');
  if (banks.length) {
    const ul = el('ul', 'pb-banks');
    banks.forEach((b) => {
      const li = el('li');
      if (b.picture) li.append(b.picture);
      else li.textContent = b.label;
      ul.append(bind(b, li));
    });
    body.append(el('h3', '', 'Ngân hàng áp dụng'), ul);
  }
  all(items, 'installment-note').forEach((n) => body.append(bind(n, el('p', 'pb-note', n.label))));
  dialog.append(body);

  open.addEventListener('click', () => dialog.showModal());
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  wrap.append(open, dialog);
  return wrap;
}

function buildServices(items) {
  if (!items.length) return null;
  const list = el('div', 'pb-services');
  items.forEach((s) => {
    const details = el('details', 'pb-service');
    const summary = el('summary');
    summary.append(el('span', 'pb-service-title', s.label));
    if (s.value) summary.append(el('span', 'pb-service-price', s.value));
    details.append(summary);
    const body = el('div', 'pb-service-body');
    if (s.description) body.append(el('p', '', s.description));
    if (s.href) body.append(link({ label: 'Tìm hiểu thêm', href: s.href }, 'pb-more'));
    details.append(body);
    list.append(bind(s, details));
  });
  return list;
}

function buildDelivery(items) {
  if (!items.length) return null;
  const box = el('div', 'pb-delivery');
  items.forEach((d) => {
    const row = el('div', 'pb-delivery-row');
    row.append(el('strong', '', d.label));
    if (d.description) row.append(el('span', '', d.description));
    box.append(bind(d, row));
  });
  return box;
}

/**
 * "Product Buy" block: the product buy page. Each row is one item
 * [type, label, link, value, description, image]; the order of the items decides the layout.
 * @param {Element} block
 */
export default function decorate(block) {
  const items = parseItems(block);
  const root = el('div', 'pb');

  const crumbs = all(items, 'crumb');
  if (crumbs.length) {
    const nav = el('nav', 'pb-crumbs');
    nav.setAttribute('aria-label', 'Breadcrumb');
    const ol = el('ol');
    crumbs.forEach((c) => {
      const li = el('li');
      if (c.href) li.append(link(c));
      else li.textContent = c.label;
      ol.append(bind(c, li));
    });
    nav.append(ol);
    root.append(nav);
  }

  const grid = el('div', 'pb-grid');
  const images = all(items, 'image').filter((i) => i.picture);
  if (images.length) grid.append(buildGallery(images, null));

  const info = el('section', 'pb-info');
  const title = items.find((i) => i.type === 'title');
  if (title) {
    const h1 = el('h1', 'pb-title', title.label);
    info.append(bind(title, h1));
  }
  const model = items.find((i) => i.type === 'model');
  const rating = items.find((i) => i.type === 'rating');
  if (model || rating) {
    const meta = el('div', 'pb-meta');
    if (model) meta.append(bind(model, el('span', 'pb-model', model.label)));
    if (rating) {
      const r = el('span', 'pb-rating');
      r.innerHTML = ICONS.star;
      r.append(el('strong', '', rating.label));
      if (rating.description) r.append(el('span', '', rating.description));
      meta.append(bind(rating, r));
    }
    info.append(meta);
  }

  const features = all(items, 'feature');
  if (features.length) {
    const ul = el('ul', 'pb-features');
    features.forEach((f) => ul.append(bind(f, el('li', '', f.label))));
    info.append(ul);
  }
  const links = all(items, 'link');
  if (links.length) {
    const p = el('p', 'pb-links');
    links.forEach((l) => p.append(bind(l, link(l, 'pb-link'))));
    info.append(p);
  }

  buildOptions(items).forEach((o) => info.append(o));

  [buildPrice(items), buildMemberBanner(items.find((i) => i.type === 'member-banner')),
    buildInstallment(items), buildServices(all(items, 'service')), buildDelivery(all(items, 'delivery')),
  ].filter(Boolean).forEach((n) => info.append(n));

  const primary = items.find((i) => i.type === 'cta-primary');
  const secondary = items.find((i) => i.type === 'cta-secondary');
  if (primary || secondary) {
    const bar = el('div', 'pb-cta');
    if (secondary) bar.append(bind(secondary, link(secondary, 'pb-btn pb-btn-secondary')));
    if (primary) bar.append(bind(primary, link(primary, 'pb-btn pb-btn-primary')));
    info.append(bar);
  }

  grid.append(info);
  root.append(grid);
  block.replaceChildren(root);
}
