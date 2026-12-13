import {
  showHint, loadProduct, h, setAnchor,
} from '../../scripts/pdp-utils.js';

function renderList(items = []) {
  return h(
    'dl',
    { class: 'pdp-specs-list' },
    items.map((item) => h('div', { class: 'pdp-specs-row' }, h('dt', { text: item.label }), h('dd', { text: item.value }))),
  );
}

export default async function decorate(block) {
  const { config, product } = await loadProduct(block);
  const specs = product?.specs;
  if (!specs) {
    showHint(block, 'PDP Specs: no "specs" found in the product data.');
    return;
  }
  setAnchor(block, config.anchor || 'specs');

  const groups = (specs.groups || []).map((group, i) => h(
    'details',
    { class: 'pdp-specs-group', open: i === 0 },
    h('summary', { text: group.title }),
    renderList(group.items),
  ));

  const full = h('div', { class: 'pdp-specs-full', id: 'pdp-specs-full', hidden: true }, groups);
  const toggle = h('button', {
    class: 'button secondary',
    type: 'button',
    'aria-expanded': 'false',
    'aria-controls': 'pdp-specs-full',
    text: specs.toggleLabel || 'See All Specs',
  });
  toggle.addEventListener('click', () => {
    const open = full.hidden;
    full.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? (specs.toggleLabelOpen || 'Close All Specs') : (specs.toggleLabel || 'See All Specs');
  });

  const docs = specs.documents?.length ? h(
    'div',
    { class: 'pdp-specs-docs' },
    h('h3', { text: 'Compliance information' }),
    h('ul', {}, specs.documents.map((d) => h('li', {}, h('a', {
      href: d.href, target: '_blank', rel: 'noopener', text: d.label,
    })))),
  ) : null;

  block.replaceChildren(h(
    'div',
    { class: 'pdp-specs-inner' },
    h('div', { class: 'pdp-section-head' }, h('h2', { text: specs.title || 'Specs' })),
    renderList(specs.highlights),
    h('div', { class: 'pdp-specs-actions' }, toggle),
    full,
    docs,
  ));
}
