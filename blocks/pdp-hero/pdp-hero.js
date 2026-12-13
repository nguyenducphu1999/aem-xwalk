import {
  showHint, loadProduct, h, renderMedia, renderCta, createCarousel, setAnchor,
} from '../../scripts/pdp-utils.js';

function openLightbox(media) {
  const dialog = h(
    'dialog',
    { class: 'pdp-lightbox', 'aria-label': media.alt || 'Gallery' },
    h('button', {
      class: 'pdp-lightbox-close', type: 'button', 'aria-label': 'Close', text: '×', onclick: () => dialog.close(),
    }),
    renderMedia(media, { eager: true, sizes: [{ width: '2000' }] }),
  );
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

function buildGallery(product) {
  const items = product.gallery || [];
  const thumbs = [];
  const slides = items.map((media, i) => {
    const slide = h('div', { class: 'pdp-hero-slide' }, renderMedia(media, { eager: i === 0 }));
    if (media.type !== 'video') {
      slide.append(h('button', {
        class: 'pdp-hero-zoom', type: 'button', 'aria-label': 'Open gallery popup', onclick: () => openLightbox(media),
      }));
    }
    return slide;
  });

  const carousel = createCarousel(slides, {
    label: 'Product gallery',
    dots: false,
    onChange: (index) => thumbs.forEach((t, i) => t.setAttribute('aria-current', i === index ? 'true' : 'false')),
  });

  items.forEach((media, i) => {
    thumbs.push(h(
      'button',
      {
        class: 'pdp-hero-thumb', type: 'button', 'aria-label': `Show image ${i + 1}`, onclick: () => carousel.go(i),
      },
      renderMedia({ src: media.thumb || media.poster || media.src, alt: '' }, { sizes: [{ width: '160' }] }),
    ));
  });
  thumbs[0]?.setAttribute('aria-current', 'true');

  return h('div', { class: 'pdp-hero-gallery' }, carousel.root, h('div', { class: 'pdp-hero-thumbs' }, thumbs));
}

function buildInfo(product) {
  const info = h('div', { class: 'pdp-hero-info' });

  if (product.energy) {
    info.append(h(
      'div',
      { class: 'pdp-hero-energy' },
      h('span', { class: 'pdp-energy-grade', text: `${product.energy.label || 'Energy Grade'} : ${product.energy.grade}` }),
      (product.energy.links || []).map((l) => h('a', {
        href: l.href, target: '_blank', rel: 'noopener', text: l.label,
      })),
    ));
  }

  info.append(h('h1', { text: product.title }));

  if (product.modelName) {
    const copy = h('button', { class: 'pdp-hero-copy', type: 'button', text: 'Copy model name' });
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(product.modelName);
        copy.textContent = 'Copied';
        setTimeout(() => { copy.textContent = 'Copy model name'; }, 1500);
      } catch (e) { /* clipboard blocked */ }
    });
    info.append(h('p', { class: 'pdp-hero-model' }, h('span', { text: product.modelName }), copy));
  }

  if (product.sizes?.length) {
    info.append(h(
      'ul',
      { class: 'pdp-hero-sizes', 'aria-label': 'Screen size' },
      product.sizes.map((s) => h('li', {}, h('a', {
        href: s.href || '#',
        'aria-current': s.current ? 'true' : undefined,
        text: s.label,
      }))),
    ));
  }

  if (product.keyFeatures?.length) {
    info.append(
      h('h2', { class: 'pdp-hero-subtitle', text: 'Key Features' }),
      h('ul', { class: 'pdp-hero-features' }, product.keyFeatures.map((f) => h('li', { text: f.title || f }))),
    );
  }

  if (product.ctas?.length) {
    info.append(h('div', { class: 'pdp-hero-ctas' }, product.ctas.map((c) => renderCta(c))));
  }
  if (product.deal) info.append(h('p', { class: 'pdp-hero-deal', text: product.deal }));
  return info;
}

export default async function decorate(block) {
  const { config, product } = await loadProduct(block);
  if (!product) {
    showHint(block, 'PDP Hero: no product data. Set "Product data (JSON)" on the block or in the page properties.');
    return;
  }
  setAnchor(block, config.anchor);
  block.replaceChildren(h('div', { class: 'pdp-hero-inner' }, buildGallery(product), buildInfo(product)));
}
