/**
 * The "Header Menu" block only holds data for the header (see blocks/header/header.js).
 * The DOM is left untouched here so the header can read the original rows and
 * Universal Editor can still select each item when editing the /nav page.
 */
export default function decorate(block) {
  block.dataset.role = 'header-menu';
}
