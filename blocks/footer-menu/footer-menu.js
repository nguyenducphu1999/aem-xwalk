/**
 * The "Footer Menu" block only holds data for the footer (see blocks/footer/footer.js).
 * The DOM is left untouched here so the footer can read the original rows and
 * Universal Editor can still select each item when editing the /footer page.
 */
export default function decorate(block) {
  block.dataset.role = 'footer-menu';
}
