import {
  parseRow, findProblems, FIELDS, COLUMNS,
} from '../footer/footer.js';

/**
 * The "Footer Menu" block only holds data for the footer (see blocks/footer/footer.js).
 * The DOM is left untouched here so the footer can read the original rows and
 * Universal Editor can still select each item when editing the /footer page.
 * Rows that miss a required field get a visible warning for authors.
 * Universal Editor writes a cell for every field, so the cells of fields the item type
 * does not use (and an unticked "Open in new tab") are hidden instead of showing "false".
 */
export default function decorate(block) {
  block.dataset.role = 'footer-menu';
  [...block.children].forEach((row) => {
    const item = parseRow(row);
    [...row.children].forEach((cell, i) => {
      const field = COLUMNS[i];
      if (!field || field === 'type') return;
      const used = FIELDS[item.type].includes(field);
      const isFlag = field === 'newTab';
      cell.classList.toggle('is-unused', !used || (isFlag && !item.newTab));
      cell.classList.toggle('is-flag', used && isFlag && item.newTab);
    });
    const problems = findProblems(item);
    row.classList.toggle('has-warning', problems.length > 0);
    if (problems.length) row.dataset.warning = `Warning: ${problems.join(', ')}`;
    else delete row.dataset.warning;
  });
}
