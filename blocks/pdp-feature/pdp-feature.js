import {
  loadProduct, findSection, h, renderMedia, renderCta, createCarousel, setAnchor,
} from '../../scripts/pdp-utils.js';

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

/* ---- variant: tabs ------------------------------------------------ */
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

/* ---- variant: carousel -------------------------------------------- */
function renderCarousel(section) {
  const slides = (section.items || []).map((item, i) => renderItem(item, i === 0));
  return createCarousel(slides, { label: section.title || 'Features' }).root;
}

/* ---- variant: stack (alternating media/text rows) ----------------- */
function renderStack(section) {
  return h(
    'div',
    { class: 'pdp-stack' },
    (section.items || []).map((item, i) => h('div', { class: `pdp-stack-row${i % 2 ? ' is-reverse' : ''}` }, renderItem(item))),
  );
}

function renderGallery(section) {
  const galleries = section?.gallery;
  return h(
    'div',
    { class: 'pdp-stack' },
    galleries?.title ? h('span', { class: 'pdp-award-title', text: galleries?.title }) : null,
    (galleries?.items || []).map((item, i) => h('div', { class: `pdp-stack-row${i % 2 ? ' is-reverse' : ''}` }, renderItem(item))),
  );
}

function renderAwards(section) {
  const slides = (section?.awards || []).map((award) => h(
    'figure',
    { class: 'pdp-award' },
    award.badge
      ? renderMedia(
        { src: award.badge, alt: award.publisher },
        { sizes: [{ width: '240' }] },
      )
      : null,
    h(
      'figcaption',
      {},
      h('strong', { class: 'pdp-award-publisher', text: award.publisher }),
      award.title
        ? h('span', { class: 'pdp-award-title', text: award.title })
        : null,
      award.quote ? h('blockquote', { text: award.quote }) : null,
    ),
  ));

  const { root } = createCarousel(slides, { label: 'Awards and reviews' });
  return h(
    'div',
    { class: 'pdp-awards-inner' },
    root,
    section.awardsNote
      ? h('p', { class: 'pdp-awards-note', text: section.awardsNote })
      : null,
  );
}

function renderDisclamer(section) {
  const disclaimer = section?.disclaimer;
  if (!disclaimer?.notes?.length) {
    return null;
  }
  return h(
    'details',
    { class: 'pdp-disclaimer-details' },
    h('summary', { text: disclaimer.title || 'Disclaimer' }),
    h('ul', {}, disclaimer.notes.map((note) => h('li', { text: note }))),
  );
}

const VARIANTS = { tabs: renderTabs, carousel: renderCarousel, stack: renderStack };

export default async function decorate(block) {
  const { config, product } = await loadProduct(block);
  const section = findSection(product, config.section);
  if (!section) {
    // eslint-disable-next-line no-console
    console.warn(`[pdp-feature] section "${config.section}" not found in product data`);
    block.replaceChildren();
    return;
  }
  setAnchor(block, config.anchor || section.anchor);

  // block row `variant` (optional) overrides the type declared in the JSON
  const type = config.variant || section.type || 'stack';
  const render = VARIANTS[type] || renderStack;
  block.classList.add(`pdp-feature-${type}`);

  block.replaceChildren(h(
    'div',
    { class: 'pdp-feature-inner' },
    section.title ? h(
      'div',
      { class: 'pdp-section-head' },
      h('h2', { text: section.title }),
      section.description ? h('p', { text: section.description }) : null,
    ) : null,
    render(section),
    renderAwards(section),
    renderGallery(section),
    renderDisclamer(section),
  ));
}
