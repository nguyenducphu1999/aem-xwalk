import {
  loadProduct, findSection, h, renderMedia, setAnchor,
} from '../../scripts/pdp-utils.js';

function renderCard(item) {
  const body = [
    item.media ? renderMedia(item.media, { sizes: [{ width: '600' }] }) : null,
    h(
      'div',
      { class: 'pdp-card-body' },
      h('h3', { text: item.title }),
      item.description ? h('p', { text: item.description }) : null,
      item.href ? h('span', { class: 'pdp-card-link', text: item.linkLabel || 'Learn More' }) : null,
    ),
  ];
  return item.href
    ? h('a', { class: 'pdp-card', href: item.href }, body)
    : h('div', { class: 'pdp-card' }, body);
}

export default async function decorate(block) {
  const { config, product } = await loadProduct(block);
  const section = findSection(product, config.section);
  if (!section) {
    // eslint-disable-next-line no-console
    console.warn(`[pdp-cards] section "${config.section}" not found in product data`);
    block.replaceChildren();
    return;
  }
  setAnchor(block, config.anchor || section.anchor || section.id);

  const columns = Number(config.columns || section.columns) || 3;
  const grid = h('div', { class: 'pdp-cards-grid', style: `--pdp-cols: ${columns}` }, (section.items || []).map(renderCard));

  block.replaceChildren(h(
    'div',
    { class: 'pdp-cards-inner' },
    section.title ? h(
      'div',
      { class: 'pdp-section-head' },
      h('h2', { text: section.title }),
      section.description ? h('p', { text: section.description }) : null,
    ) : null,
    grid,
  ));
}
