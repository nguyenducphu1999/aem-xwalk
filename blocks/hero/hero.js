import { createOptimizedPicture } from '../../scripts/aem.js';
import { moveInstrumentation } from '../../scripts/scripts.js';

const AUTOPLAY_MS = 6000;

const SVG = 'viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"';
const ICONS = {
  prev: `<svg ${SVG} fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>`,
  next: `<svg ${SVG} fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>`,
  pause: `<svg ${SVG} fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1.2"/><rect x="14" y="5" width="4" height="14" rx="1.2"/></svg>`,
  play: `<svg ${SVG} fill="currentColor"><path d="M8 5.500v13a1 1 0 0 0 1.500.9l10-6.500a1 1 0 0 0 0-1.700l-10-6.500A1 1 0 0 0 8 5.500z"/></svg>`,
};

function button(className, label, html) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = className;
  el.setAttribute('aria-label', label);
  el.innerHTML = html;
  return el;
}

/**
 * LG-style hero: large rounded banner image with a frosted-glass text card.
 * Each row (Hero Slide item) = 1 slide: [image | content | mobile image]
 *  - 1 slide: a static banner. 2+ slides: a carousel with a progress bar + control buttons.
 *  - Image cell: the desktop image (also used on mobile when there is no mobile image).
 *  - Content cell: title, description and buttons, shown over the image in a frosted-glass
 *    card. The first link is also the click target of the whole slide.
 *  - Mobile image cell (optional): the image used below 900px.
 * Variants: image-only (hide the text card when the banner image already contains text;
 * the text stays available to screen readers), centered, compact.
 * @param {Element} block
 */
export default function decorate(block) {
  const rows = [...block.children];
  const total = rows.length;
  const multi = total > 1;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // in Universal Editor: no autoplay and no slide locking, so authors can select each slide
  const editing = block.hasAttribute('data-aue-resource') || !!block.querySelector('[data-aue-resource]');

  const track = document.createElement('ul');
  track.className = 'hero-track';

  rows.forEach((row, i) => {
    const slide = document.createElement('li');
    slide.className = 'hero-slide';
    moveInstrumentation(row, slide);
    if (multi) {
      slide.setAttribute('role', 'group');
      slide.setAttribute('aria-roledescription', 'slide');
      slide.setAttribute('aria-label', `${i + 1} / ${total}`);
    }

    const [imageCell, contentCell, mobileCell] = row.children;

    if (imageCell) {
      // first image = desktop, second image = mobile
      // (the second image is the row's third cell, or a second image in the image cell)
      const pictures = [
        ...imageCell.querySelectorAll('picture'),
        ...(mobileCell ? mobileCell.querySelectorAll('picture') : []),
      ];
      const media = document.createElement('div');
      media.className = 'hero-image';
      pictures.forEach((picture, p) => {
        const img = picture.querySelector('img');
        if (!img) return;
        const hasMobile = pictures.length > 1;
        const breakpoints = hasMobile && p === 1
          ? [{ width: '900' }]
          : [{ media: '(width >= 900px)', width: '2000' }, { width: '1200' }];
        const optimized = createOptimizedPicture(img.src, img.alt, i === 0, breakpoints);
        moveInstrumentation(img, optimized.querySelector('img'));
        if (hasMobile) optimized.classList.add(p === 0 ? 'is-desktop' : 'is-mobile');
        media.append(optimized);
        if (hasMobile) block.classList.add('has-mobile-image');
      });
      slide.append(media);
    }

    if (contentCell && contentCell.textContent.trim()) {
      contentCell.className = 'hero-content';
      const link = contentCell.querySelector('a');
      if (link) {
        // whole slide is clickable; the real link stays in the content for keyboards/screen readers
        const overlay = document.createElement('a');
        overlay.className = 'hero-slide-link';
        overlay.href = link.href;
        overlay.tabIndex = -1;
        overlay.setAttribute('aria-hidden', 'true');
        slide.append(overlay);
      }
      slide.append(contentCell);
    } else if (contentCell) {
      // keep the empty cell in the editor so authors can still select and fill it
      contentCell.className = 'hero-content is-empty';
      if (editing) slide.append(contentCell);
    }
    track.append(slide);
  });

  block.textContent = '';
  block.append(track);

  if (!multi) {
    block.classList.add('is-single');
    return;
  }

  block.setAttribute('role', 'region');
  block.setAttribute('aria-roledescription', 'carousel');
  block.setAttribute('aria-label', 'Featured banners');
  block.style.setProperty('--hero-autoplay', `${AUTOPLAY_MS}ms`);

  const slides = [...track.children];
  let current = -1;
  let paused = reduceMotion || editing;

  // progress bar (one segment per slide; the active segment fills up over AUTOPLAY_MS)
  const progress = document.createElement('div');
  progress.className = 'hero-progress';
  const segments = slides.map((_, i) => {
    const seg = document.createElement('button');
    seg.type = 'button';
    seg.className = 'hero-seg';
    seg.setAttribute('aria-label', `Go to slide ${i + 1}`);
    const fill = document.createElement('span');
    fill.className = 'hero-seg-fill';
    seg.append(fill);
    seg.addEventListener('click', () => goTo(i)); // eslint-disable-line no-use-before-define
    progress.append(seg);
    return seg;
  });

  // control buttons: previous / pause / next
  const controls = document.createElement('div');
  controls.className = 'hero-controls';
  const prev = button('hero-prev', 'Previous slide', ICONS.prev);
  const toggle = button('hero-toggle', 'Pause', ICONS.pause);
  const next = button('hero-next', 'Next slide', ICONS.next);
  controls.append(prev, toggle, next);

  block.append(progress, controls);

  function setActive(index) {
    if (index === current) return;
    current = index;
    slides.forEach((slide, i) => { slide.inert = !editing && i !== index; });
    segments.forEach((seg, i) => {
      if (i === index) seg.setAttribute('aria-current', 'true');
      else seg.removeAttribute('aria-current');
    });
  }

  function goTo(index) {
    const target = (index + total) % total;
    track.scrollTo({ left: target * track.clientWidth, behavior: reduceMotion ? 'auto' : 'smooth' });
    setActive(target);
  }

  function setPaused(value) {
    paused = value;
    block.classList.toggle('is-paused', paused);
    toggle.innerHTML = paused ? ICONS.play : ICONS.pause;
    toggle.setAttribute('aria-label', paused ? 'Play' : 'Pause');
  }

  prev.addEventListener('click', () => goTo(current - 1));
  next.addEventListener('click', () => goTo(current + 1));
  toggle.addEventListener('click', () => setPaused(!paused));

  // when the active segment's time runs out, go to the next slide
  progress.addEventListener('animationend', (e) => {
    if (e.target.classList.contains('hero-seg-fill') && !paused) goTo(current + 1);
  });

  // pause on hover or while the hero has focus
  block.addEventListener('mouseenter', () => block.classList.add('is-hover'));
  block.addEventListener('mouseleave', () => block.classList.remove('is-hover'));
  block.addEventListener('focusin', () => block.classList.add('is-hover'));
  block.addEventListener('focusout', () => block.classList.remove('is-hover'));

  // update state when the user swipes/scrolls
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) setActive(slides.indexOf(entry.target));
    });
  }, { root: track, threshold: 0.6 });
  slides.forEach((slide) => observer.observe(slide));

  setPaused(paused);
  setActive(0);
}
