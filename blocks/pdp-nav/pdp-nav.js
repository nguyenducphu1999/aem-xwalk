import {
  showHint, loadProduct, h, setAnchor,
} from '../../scripts/pdp-utils.js';

const cleanups = new WeakMap();

export default async function decorate(block) {
  cleanups.get(block)?.();
  const { config, product } = await loadProduct(block);
  const tabs = product?.nav || [];
  if (!tabs.length) {
    showHint(block, 'PDP Navigation: no "nav" list found in the product data.');
    return;
  }
  setAnchor(block, config.anchor);

  // sticky only works relative to its parent: let the nav "escape" its section
  block.closest('.section')?.classList.add('pdp-nav-section');

  const links = tabs.map((tab) => h('a', {
    href: `#${tab.target}`,
    'data-target': tab.target,
    text: tab.label,
  }));
  block.replaceChildren(h(
    'nav',
    { 'aria-label': 'Product sections' },
    h('ul', { class: 'pdp-nav-list' }, links.map((a) => h('li', {}, a))),
  ));

  block.addEventListener('click', (e) => {
    const link = e.target.closest('a[data-target]');
    if (!link) return;
    e.preventDefault();
    const target = document.getElementById(link.dataset.target);
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    window.history.replaceState(null, '', `#${link.dataset.target}`);
  });

  // scrollspy (targets are resolved lazily because later blocks decorate after this one)
  let raf;
  const spy = () => {
    const line = block.getBoundingClientRect().bottom + 24;
    let active = null;
    links.forEach((a) => {
      const target = document.getElementById(a.dataset.target);
      if (target && target.getBoundingClientRect().top <= line) active = a;
    });
    links.forEach((a) => a.setAttribute('aria-current', a === active ? 'true' : 'false'));
  };
  const onScroll = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(spy);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  cleanups.set(block, () => window.removeEventListener('scroll', onScroll));
  spy();
}
