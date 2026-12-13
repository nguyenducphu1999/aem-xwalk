import {
  loadProduct, findSection, h, renderMedia, renderCta, createCarousel, createPagedCarousel,
  setAnchor, showHint,
} from '../../scripts/pdp-utils.js';

/* ------------------------------------------------------------------ */
/* items: tabs | carousel | stack                                      */
/* ------------------------------------------------------------------ */

function renderItem(item, eager = false) {
  return h(
    'article',
    { class: 'pdp-item' },
    renderMedia(item.media, { eager }),
    h(
      'div',
      { class: 'pdp-item-text' },
      item.eyebrow ? h('p', { class: 'pdp-item-eyebrow', text: item.eyebrow }) : null,
      h('h3', {}, item.title, item.footnote ? h('sup', { class: 'pdp-footnote', text: item.footnote }) : null),
      item.description ? h('p', { text: item.description }) : null,
      item.cta ? renderCta({ variant: 'secondary', ...item.cta }) : null,
    ),
  );
}

function renderTabs(section) {
  const items = section.items || [];
  const tabs = [];
  const panels = [];

  const select = (index, focus = false) => {
    tabs.forEach((tab, i) => {
      const on = i === index;
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      tab.tabIndex = on ? 0 : -1;
      panels[i].hidden = !on;
      if (on && focus) tab.focus();
    });
  };

  items.forEach((item, i) => {
    const key = `${section.id}-${item.id || i}`;
    const tab = h('button', {
      role: 'tab',
      type: 'button',
      id: `tab-${key}`,
      'aria-controls': `panel-${key}`,
      'aria-selected': 'false',
      text: item.tab || item.title,
      onclick: () => select(i),
    });
    tab.addEventListener('keydown', (e) => {
      const last = items.length - 1;
      const moves = {
        ArrowRight: i === last ? 0 : i + 1,
        ArrowLeft: i === 0 ? last : i - 1,
        Home: 0,
        End: last,
      };
      if (e.key in moves) {
        e.preventDefault();
        select(moves[e.key], true);
      }
    });
    tabs.push(tab);
    panels.push(h('div', {
      role: 'tabpanel', id: `panel-${key}`, 'aria-labelledby': `tab-${key}`, class: 'pdp-tabs-panel',
    }, renderItem(item, i === 0)));
  });
  select(0);

  return h(
    'div',
    { class: 'pdp-tabs' },
    h('div', { class: 'pdp-tabs-list', role: 'tablist', 'aria-label': section.title || 'Features' }, tabs),
    panels,
  );
}

function renderCarousel(section) {
  const slides = (section.items || []).map((item, i) => renderItem(item, i === 0));
  return createCarousel(slides, { label: section.title || 'Features' }).root;
}

function renderStack(section) {
  return h(
    'div',
    { class: 'pdp-stack' },
    (section.items || []).map((item, i) => h('div', { class: `pdp-stack-row${i % 2 ? ' is-reverse' : ''}` }, renderItem(item))),
  );
}

const VARIANTS = { tabs: renderTabs, carousel: renderCarousel, stack: renderStack };

/** section title + description, then the items in the chosen layout */
function renderItems(section, config) {
  if (!section.items?.length) return null;
  const type = config.variant || section.type || 'stack';
  const wrap = h(
    'div',
    { class: `pdp-items pdp-items-${type}` },
    section.title ? h(
      'div',
      { class: 'pdp-section-head' },
      h('h2', { text: section.title }),
      section.description ? h('p', { text: section.description }) : null,
    ) : null,
    (VARIANTS[type] || renderStack)(section),
  );
  return wrap;
}

/* ------------------------------------------------------------------ */
/* awards: white cards, paged "1 / 2"                                  */
/* ------------------------------------------------------------------ */

function renderAward(award) {
  const heading = award.heading || [award.publisher, award.title].filter(Boolean).join(' – ');
  const children = [
    award.badge ? renderMedia({ src: award.badge, alt: '' }, { sizes: [{ width: '400' }] }) : null,
    h(
      'div',
      { class: 'pdp-award-body' },
      heading ? h('h3', { text: heading }) : null,
      award.category ? h('p', { class: 'pdp-award-category', text: award.category }) : null,
      award.quote ? h('p', { class: 'pdp-award-quote', text: `“${award.quote}”` }) : null,
    ),
  ];
  return award.href
    ? h('a', {
      class: 'pdp-award', href: award.href, target: '_blank', rel: 'noopener noreferrer',
    }, children)
    : h('div', { class: 'pdp-award' }, children);
}

function renderAwards(section) {
  if (!section.awards?.length) return null;
  const { root } = createPagedCarousel(section.awards.map(renderAward), { label: 'Awards and reviews' });
  return h(
    'div',
    { class: 'pdp-awards' },
    root,
    section.awardsNote ? h('p', { class: 'pdp-awards-note', text: section.awardsNote }) : null,
  );
}

/* ------------------------------------------------------------------ */
/* gallery: centred text, large media underneath, one item after the other */
/* ------------------------------------------------------------------ */

function renderGallery(section) {
  const { gallery } = section;
  if (!gallery?.items?.length) return null;
  return h(
    'div',
    { class: 'pdp-gallery' },
    gallery.title ? h('h2', { class: 'pdp-gallery-title', text: gallery.title }) : null,
    gallery.items.map((item) => h(
      'article',
      { class: 'pdp-gallery-item' },
      h(
        'div',
        { class: 'pdp-gallery-head' },
        item.eyebrow ? h('p', { class: 'pdp-gallery-eyebrow', text: item.eyebrow }) : null,
        h('h3', {}, item.title, item.footnote ? h('sup', { class: 'pdp-footnote', text: item.footnote }) : null),
        item.description ? h('p', { text: item.description }) : null,
        item.cta ? renderCta({ variant: 'secondary', ...item.cta }) : null,
      ),
      renderMedia(item.media),
    )),
  );
}

/* ------------------------------------------------------------------ */
/* disclaimer: plain notes, always visible. "\n" inside a note = new line */
/* ------------------------------------------------------------------ */

function renderDisclaimer(section) {
  const { disclaimer } = section;
  if (!disclaimer?.notes?.length) return null;
  return h(
    'div',
    { class: 'pdp-disclaimer' },
    h('p', { class: 'pdp-disclaimer-title', text: disclaimer.title || 'Disclaimer' }),
    disclaimer.notes.map((note) => h(
      'p',
      { class: 'pdp-disclaimer-note' },
      String(note).split('\n').flatMap((line, i) => (i ? [h('br'), line] : [line])),
    )),
  );
}

// parts are shown in the order of their keys in the JSON
const PARTS = {
  items: renderItems,
  awards: renderAwards,
  gallery: renderGallery,
  disclaimer: renderDisclaimer,
};

export default async function decorate(block) {
  const { config, product } = await loadProduct(block);
  const section = findSection(product, config.section);
  if (!section) {
    showHint(block, `PDP Feature: section "${config.section || ''}" not found in the product data.`);
    return;
  }
  setAnchor(block, config.anchor || section.anchor || section.id);
  if (section.type) block.classList.add(`pdp-feature-${config.variant || section.type}`);

  const parts = Object.keys(section)
    .filter((key) => PARTS[key])
    .map((key) => PARTS[key](section, config))
    .filter(Boolean);

  if (!parts.length) {
    showHint(block, `PDP Feature: section "${section.id}" has no items, awards, gallery or disclaimer.`);
    return;
  }
  block.replaceChildren(h('div', { class: 'pdp-feature-inner' }, parts));
}
