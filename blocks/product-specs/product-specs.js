import { moveInstrumentation } from '../../scripts/scripts.js';

const normalize = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');

/**
 * "Product Specs" block: each row is [type, name, value]. Type "group" opens a group
 * (Image, Audio...), and the "spec" rows after it are that group's specifications.
 * @param {Element} block
 */
export default function decorate(block) {
  const rows = [...block.children];
  const root = document.createElement('div');
  root.className = 'ps';
  let details = null;
  let list = null;

  rows.forEach((row) => {
    const cells = [...row.children];
    const type = normalize(cells[0]?.textContent.trim() || '');
    const name = cells[1]?.textContent.trim() || '';
    const value = cells[2]?.textContent.trim() || '';

    if (type === 'group') {
      details = document.createElement('details');
      details.className = 'ps-group';
      const summary = document.createElement('summary');
      summary.textContent = name;
      details.append(summary);
      list = document.createElement('dl');
      details.append(list);
      moveInstrumentation(row, details);
      root.append(details);
      return;
    }
    if (!name) return;
    if (!list) {
      details = document.createElement('details');
      details.className = 'ps-group';
      list = document.createElement('dl');
      details.append(list);
      root.append(details);
    }
    const wrap = document.createElement('div');
    wrap.className = 'ps-row';
    const dt = document.createElement('dt');
    dt.textContent = name;
    const dd = document.createElement('dd');
    dd.textContent = value;
    wrap.append(dt, dd);
    moveInstrumentation(row, wrap);
    list.append(wrap);
  });

  root.querySelector('details')?.setAttribute('open', '');
  block.replaceChildren(root);
}
