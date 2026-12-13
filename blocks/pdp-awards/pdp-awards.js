import {
  loadProduct, h, renderMedia, createCarousel, setAnchor,
} from '../../scripts/pdp-utils.js';

export default async function decorate(block) {
  const { config, product } = await loadProduct(block);
  const awards = product?.awards || [];
  if (!awards.length) {
    block.replaceChildren();
    return;
  }
  setAnchor(block, config.anchor || 'reviews');

  const slides = awards.map((award) => h(
    'figure',
    { class: 'pdp-award' },
    award.badge ? renderMedia({ src: award.badge, alt: award.publisher }, { sizes: [{ width: '240' }] }) : null,
    h(
      'figcaption',
      {},
      h('strong', { class: 'pdp-award-publisher', text: award.publisher }),
      award.title ? h('span', { class: 'pdp-award-title', text: award.title }) : null,
      award.quote ? h('blockquote', { text: award.quote }) : null,
    ),
  ));

  const { root } = createCarousel(slides, { label: 'Awards and reviews' });
  block.replaceChildren(
    h('div', { class: 'pdp-awards-inner' }, root, product.awardsNote ? h('p', { class: 'pdp-awards-note', text: product.awardsNote }) : null),
  );
}
