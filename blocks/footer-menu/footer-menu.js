import { parseRow, findProblems } from '../footer/footer.js';

/**
 * The "Footer Menu" block only holds data for the footer (see blocks/footer/footer.js).
 * The DOM is left untouched here so the footer can read the original rows and
 * Universal Editor can still select each item when editing the /footer page.
 * Rows that miss a required field get a visible warning for authors.
 */
export default function decorate(block) {
  block.dataset.role = 'footer-menu';
  [...block.children].forEach((row) => {
    const problems = findProblems(parseRow(row));
    row.classList.toggle('has-warning', problems.length > 0);
    if (problems.length) row.dataset.warning = `Warning: ${problems.join(', ')}`;
    else delete row.dataset.warning;
  });
}
