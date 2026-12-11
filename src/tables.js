// Responsive tables.

import { removeElement, setAttribute, setStyle } from './dom.js';
import { settings } from './settings.js';

const TABLES_STYLE_ID = 'openhands-extras-responsive-tables';
const TABLE_ATTR = 'data-extras-table';

// Canvas's Markdown tables, each in a scroller that lets it run wider than
// the chat, and as wide as its cells' text on one line. A table too wide is
// first marked with TABLE_WRAPPED, sized to the chat so its cells wrap, and
// only if it's still too wide with TABLE_STACKED instead. Each stacked cell
// carries its column's heading in data-th, floated into the cell's padding
// so the cell's own text, bold, code and links flow as one paragraph beside
// it. The label column is at most 8em, or 30% of a narrow table, measured in
// the table's cqi as the float's percentages would be the cell's; headings
// wrap between words, and a cell without one keeps its full width. These
// undo Canvas's widths, borders and nowrap, and rule a line between rows.
export const MARKDOWN_TABLE = '[data-testid="markdown-table-scroll"] > table';
const TABLE_WRAPPED = 'extras-wrapped';
const TABLE_STACKED = 'extras-stacked';
const WRAPPED = `[${TABLE_ATTR}].${TABLE_WRAPPED}`;
const STACKED = `[${TABLE_ATTR}].${TABLE_STACKED}`;
const RESPONSIVE_TABLES_CSS = `
${WRAPPED} { width: auto; }
${STACKED}, ${STACKED} tbody, ${STACKED} tr { display: block; }
${STACKED} { width: 100%; min-width: 0; container-type: inline-size; }
${STACKED} thead, ${STACKED} tbody th { display: none; }
${STACKED} tbody td {
  display: flow-root; max-width: none; white-space: normal; border: none;
  --extras-label: min(8em, 30cqi);
}
${STACKED} tbody td[data-th]:not([data-th=""]) { padding-left: calc(var(--extras-label) + 1.5rem); }
${STACKED} tbody td[data-th]:not([data-th=""])::before {
  content: attr(data-th); float: left; width: var(--extras-label);
  margin-left: calc(-1 * var(--extras-label) - 0.75rem);
  font-weight: 600; overflow-wrap: break-word;
}
${STACKED} tbody tr + tr td:first-child {
  border-top: 1px solid color-mix(in srgb, currentColor 20%, transparent);
}`;

// An element's content width, as Canvas sizes boxes by their border box.
function contentWidth(element) {
  const style = window.getComputedStyle(element);
  const edges = ['Left', 'Right'].reduce(
    (sum, side) =>
      sum + (parseFloat(style[`border${side}Width`]) || 0) + (parseFloat(style[`padding${side}`]) || 0),
    0,
  );
  return parseFloat(style.width) - edges;
}

// A table that fits is as wide as its scroller, but widths are rounded to
// device pixels, so it may measure a fraction of a pixel wider.
const FIT_TOLERANCE = 1;

function tooWide(table) {
  return table.getBoundingClientRect().width > contentWidth(table.parentElement) + FIT_TOLERANCE;
}

function labelCells(table) {
  const headings = [...(table.tHead?.rows[0]?.cells ?? [])].map((cell) => cell.textContent.trim());
  for (const body of table.tBodies) {
    for (const row of body.rows) {
      [...row.cells].forEach((cell, index) => {
        if (index < headings.length) setAttribute(cell, 'data-th', headings[index]);
      });
    }
  }
}

// Fit tables together: label them and put them all back, then measure them
// all and wrap the ones too wide, then measure those and stack the ones
// still too wide, so the browser lays the page out twice rather than once
// or twice per table.
function fitTables(tables) {
  for (const table of tables) {
    labelCells(table);
    table.classList.remove(TABLE_WRAPPED, TABLE_STACKED);
  }
  const wide = tables.filter(tooWide);
  for (const table of wide) table.classList.add(TABLE_WRAPPED);
  const wider = wide.filter(tooWide);
  for (const table of wider) table.classList.replace(TABLE_WRAPPED, TABLE_STACKED);
}

// Wrap a Markdown table's cells while it's wider than its scroller, or stack
// it if that's not enough, and put it back once it fits, checked as the
// chat's width or the table changes, e.g. as rows stream in, which also
// labels the new cells. Only attributes and a
// class are added, leaving the nodes React owns where they are.
export function watchResponsiveTables() {
  // Each table's scroller, which it's measured against.
  const tables = new Map();
  // Tables to check again on the next frame: ResizeObserver reports an error
  // when its callback resizes what it watches.
  const pending = new Set();
  let observer = null;
  let frame = 0;

  function track(table) {
    table.setAttribute(TABLE_ATTR, '');
    const scroller = table.parentElement;
    tables.set(table, scroller);
    observer?.observe(table);
    observer?.observe(scroller);
  }

  function untrack(table) {
    const scroller = tables.get(table);
    tables.delete(table);
    table.classList.remove(TABLE_WRAPPED, TABLE_STACKED);
    table.removeAttribute(TABLE_ATTR);
    for (const cell of table.querySelectorAll('[data-th]')) cell.removeAttribute('data-th');
    observer?.unobserve(table);
    observer?.unobserve(scroller);
  }

  function recheck() {
    frame = 0;
    fitTables([...pending].filter((table) => tables.has(table)));
    pending.clear();
  }

  function onResize(entries) {
    for (const { target } of entries) {
      const table = tables.has(target)
        ? target
        : [...target.children].find((child) => tables.has(child));
      if (table) pending.add(table);
    }
    if (pending.size && !frame) frame = window.requestAnimationFrame(recheck);
  }

  function stop() {
    for (const table of [...tables.keys()]) untrack(table);
    observer?.disconnect();
    observer = null;
    window.cancelAnimationFrame?.(frame);
    frame = 0;
    pending.clear();
    removeElement(TABLES_STYLE_ID);
  }

  function apply() {
    if (!settings.responsiveTables) {
      if (tables.size || observer) stop();
      return;
    }
    setStyle(TABLES_STYLE_ID, RESPONSIVE_TABLES_CSS);
    if (!observer && window.ResizeObserver) {
      observer = new window.ResizeObserver(onResize);
    }
    for (const table of [...tables.keys()]) {
      if (!table.isConnected) untrack(table);
    }
    const added = [...document.querySelectorAll(`${MARKDOWN_TABLE}:not([${TABLE_ATTR}])`)];
    added.forEach(track);
    if (added.length) fitTables(added);
  }

  // Canvas changes the chat for every word a reply streams in, so the page is
  // only searched again when a table may have come or gone.
  const tableNode = (node) =>
    node.nodeType === Node.ELEMENT_NODE && (node.matches('table') || !!node.querySelector('table'));
  const touchesTables = (records) =>
    records.some(({ addedNodes, removedNodes }) => [...addedNodes, ...removedNodes].some(tableNode));

  return {
    refresh: apply,
    // Switching off goes through refresh, so changes are ignored while off.
    onDomChange: (records) => {
      if (settings.responsiveTables && (!records || touchesTables(records))) apply();
    },
    dispose: stop,
  };
}
