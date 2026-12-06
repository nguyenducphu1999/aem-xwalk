/**
 * The "Footer Menu" block only holds data for the footer (see blocks/footer/footer.js).
 * The DOM is not transformed here, so the footer can read the raw rows and Universal
 * Editor can still select each item while the /footer page is being edited.
 */
export default function decorate(block) {
  block.dataset.role = 'footer-menu';
}
