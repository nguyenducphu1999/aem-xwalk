import { createOptimizedPicture } from '../../scripts/aem.js';
import { moveInstrumentation } from '../../scripts/scripts.js';

/**
 * Promo banners. Each row = 1 banner: [background image | content]
 * 1 row = a wide banner; 2-3 rows = a banner grid. Add the `dark` class (section/block
 * variant) if the background image is dark and the text needs to be white.
 * @param {Element} block
 */
export default function decorate(block) {
  const rows = [...block.children];
  block.classList.add(`promo-banner-${rows.length}`);

  rows.forEach((row) => {
    const [imageCell, contentCell] = row.children;
    row.className = 'promo-item';

    if (imageCell) {
      imageCell.className = 'promo-image';
      const img = imageCell.querySelector('img');
      if (img) {
        const picture = createOptimizedPicture(img.src, img.alt, false, [
          { media: '(width >= 900px)', width: '1200' },
          { width: '800' },
        ]);
        moveInstrumentation(img, picture.querySelector('img'));
        img.closest('picture').replaceWith(picture);
      }
    }
    if (contentCell) contentCell.className = 'promo-content';
  });
}
