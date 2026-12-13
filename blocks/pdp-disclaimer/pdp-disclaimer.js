import { loadProduct, h, setAnchor } from '../../scripts/pdp-utils.js';

export default async function decorate(block) {
  const { config, product } = await loadProduct(block);
  const disclaimer = product?.disclaimer;
  if (!disclaimer?.notes?.length) {
    block.replaceChildren();
    return;
  }
  setAnchor(block, config.anchor);

  block.replaceChildren(h(
    'details',
    { class: 'pdp-disclaimer-details' },
    h('summary', { text: disclaimer.title || 'Disclaimer' }),
    h('ul', {}, disclaimer.notes.map((note) => h('li', { text: note }))),
  ));
}
