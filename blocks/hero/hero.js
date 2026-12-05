/**
 * Hero: row 1 = background image, every other row = text content.
 * The content cells are kept as they are (moved, never cloned) so
 * the Universal Editor keeps its data-aue-* attributes on them.
 */
export default function decorate(block) {
  const [imageRow, ...contentRows] = [...block.children];
  if (!imageRow) return;

  const content = document.createElement('div');
  content.className = 'hero-content';
  contentRows.forEach((row) => {
    [...row.children].forEach((cell) => content.append(cell));
    row.remove();
  });
  block.append(content);
}
