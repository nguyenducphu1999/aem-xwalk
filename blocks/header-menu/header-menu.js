/**
 * The "Header Menu" block only holds data for the header (see blocks/header/header.js).
 * The DOM is not transformed here, so the header can read the raw rows and Universal
 * Editor can still select each item while the /nav page is being edited.
 */
export default function decorate(block) {
  block.dataset.role = 'header-menu';
}
