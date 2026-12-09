import { parseRow, findProblems } from '../header/header.js';

/**
 * The "Header Menu" block only holds data for the header (see blocks/header/header.js).
 * The DOM is left untouched here so the header can read the original rows and
 * Universal Editor can still select each item when editing the /nav page.
 * Rows that miss a required field get a visible warning for authors.
 */
export default function decorate(block) {
  block.dataset.role = 'header-menu';
  [...block.children].forEach((row) => {
    const problems = findProblems(parseRow(row));
    row.classList.toggle('has-warning', problems.length > 0);
    if (problems.length) row.dataset.warning = `Warning: ${problems.join(', ')}`;
    else delete row.dataset.warning;
  });
}
