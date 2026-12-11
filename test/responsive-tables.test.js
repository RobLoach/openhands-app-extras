import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activateExtension, fakeHost, flush, setupPage, start } from './helpers.js';

// A Markdown table as Canvas renders it, in its scroller, 300 pixels wide.
// jsdom has no layout, so the table's width is given, and the scroller's is
// its style's.
const markdownTable = (id) => `
  <div class="relative max-w-full">
    <div data-testid="markdown-table-scroll" style="width: 300px; border: 0; padding: 0">
      <table id="${id}" class="my-4 w-max min-w-full">
        <thead><tr><th>Name</th><th>Status</th></tr></thead>
        <tbody>
          <tr><td>Wide canvas</td><td><strong>On</strong></td></tr>
          <tr><td>Tab status</td><td>Off</td></tr>
        </tbody>
      </table>
    </div>
  </div>`;

// A Canvas page with ResizeObservers to drive by hand, whose callbacks run on
// the next "frame", and tables of the given widths: a number, or
// [width, wrapped] for one that's narrower once its cells wrap.
function openChat(t, widths, settings = { responsiveTables: true }) {
  const page = setupPage(t, {
    url: 'https://canvas.test/conversations/x',
    body: `<div id="chat">${Object.keys(widths).map(markdownTable).join('')}</div>`,
    settings,
  });
  const { window } = page;
  page.observers = [];
  window.ResizeObserver = class {
    constructor(callback) {
      this.callback = callback;
      this.targets = new Set();
      page.observers.push(this);
    }
    observe(target) {
      this.targets.add(target);
    }
    unobserve(target) {
      this.targets.delete(target);
    }
    disconnect() {
      this.targets.clear();
    }
  };
  page.table = (id) => page.document.getElementById(id);
  page.setWidth = (id, width) => {
    const [normal, wrapped = normal] = [width].flat();
    const table = page.table(id);
    table.getBoundingClientRect = () => ({
      width: table.classList.contains('extras-wrapped') ? wrapped : normal,
    });
  };
  for (const [id, width] of Object.entries(widths)) page.setWidth(id, width);
  // Canvas's chat or a table changed size.
  page.resize = async (id) => {
    for (const observer of page.observers) {
      const entries = [...observer.targets]
        .filter((target) => target === page.table(id) || target.contains(page.table(id)))
        .map((target) => ({ target }));
      if (entries.length) observer.callback(entries, observer);
    }
    await flush();
  };
  return page;
}

const stacked = (page, id) => page.table(id).classList.contains('extras-stacked');
const wrapped = (page, id) => page.table(id).classList.contains('extras-wrapped');
const labels = (page, id) =>
  [...page.table(id).querySelectorAll('tbody td')].map((td) => td.getAttribute('data-th'));
const style = (page) => page.document.getElementById('openhands-extras-responsive-tables');

test('Responsive tables is off by default', async (t) => {
  const page = openChat(t, { wide: 500 }, {});
  await activateExtension(page, fakeHost());

  assert.equal(stacked(page, 'wide'), false);
  assert.deepEqual(labels(page, 'wide'), [null, null, null, null]);
  assert.equal(style(page), null);
});

test('stacks a table too wide for the chat, under its headings', async (t) => {
  const page = openChat(t, { wide: 500, narrow: 200 });
  await activateExtension(page, fakeHost());

  assert.equal(stacked(page, 'wide'), true);
  assert.deepEqual(labels(page, 'wide'), ['Name', 'Status', 'Name', 'Status']);
  assert.equal(stacked(page, 'narrow'), false);
  assert.ok(style(page));
  // The cells' content stays as React rendered it.
  assert.equal(page.table('wide').querySelector('tbody td strong').textContent, 'On');
});

test('puts a table back once it fits, and stacks it again when it does not', async (t) => {
  const page = openChat(t, { wide: 500 });
  await activateExtension(page, fakeHost());
  assert.equal(stacked(page, 'wide'), true);

  page.table('wide').parentElement.style.width = '600px';
  await page.resize('wide');
  assert.equal(stacked(page, 'wide'), false);

  page.setWidth('wide', 700);
  await page.resize('wide');
  assert.equal(stacked(page, 'wide'), true);
});

test('leaves a table that fits to within a pixel, as widths are rounded', async (t) => {
  const page = openChat(t, { fits: 300.6, over: 301.5 });
  await activateExtension(page, fakeHost());

  assert.equal(wrapped(page, 'fits'), false);
  assert.equal(stacked(page, 'fits'), false);
  assert.equal(stacked(page, 'over'), true);
});

test("wraps a too-wide table's cells, and stacks it only if it's still too wide", async (t) => {
  const page = openChat(t, { prose: [900, 300], code: [1400, 800] });
  await activateExtension(page, fakeHost());

  assert.equal(wrapped(page, 'prose'), true);
  assert.equal(stacked(page, 'prose'), false);
  assert.equal(wrapped(page, 'code'), false);
  assert.equal(stacked(page, 'code'), true);
});

test('puts wrapped and stacked tables back when the chat widens', async (t) => {
  const page = openChat(t, { prose: [900, 300], code: [1400, 800] });
  await activateExtension(page, fakeHost());

  for (const id of ['prose', 'code']) {
    page.table(id).parentElement.style.width = '1500px';
    await page.resize(id);
    assert.equal(wrapped(page, id), false);
    assert.equal(stacked(page, id), false);
  }
});

test('labels rows and tables Canvas adds later', async (t) => {
  const page = openChat(t, {});
  await activateExtension(page, fakeHost());

  page.document.getElementById('chat').innerHTML = markdownTable('later');
  page.setWidth('later', 500);
  await flush();
  assert.equal(stacked(page, 'later'), true);

  const row = page.document.createElement('tr');
  row.innerHTML = '<td>Unread markers</td><td>On</td>';
  page.table('later').tBodies[0].append(row);
  await page.resize('later');
  assert.deepEqual(labels(page, 'later').slice(-2), ['Name', 'Status']);
});

test('only looks for tables when a change could bring one', async (t) => {
  const page = openChat(t, { first: 500 });
  await activateExtension(page, fakeHost());
  const searches = t.mock.method(page.document, 'querySelectorAll');

  // A reply streams in, word by word.
  const reply = page.document.createElement('p');
  page.document.getElementById('chat').append(reply);
  await flush();
  const before = searches.mock.callCount();
  for (const word of ['All', 'tests', 'pass']) {
    reply.append(` ${word}`);
    await flush();
  }
  const tableSearches = searches.mock.calls.slice(before).filter(({ arguments: [selector] }) =>
    selector.includes('markdown-table-scroll'),
  );
  assert.equal(tableSearches.length, 0);
});

test('leaves tables outside Markdown alone', async (t) => {
  const page = openChat(t, {});
  page.document.body.insertAdjacentHTML(
    'beforeend',
    '<div style="width: 100px; border: 0"><table id="other"><tr><th>A</th></tr><tr><td>1</td></tr></table></div>',
  );
  page.setWidth('other', 500);
  await activateExtension(page, fakeHost());

  assert.equal(stacked(page, 'other'), false);
  assert.equal(page.table('other').hasAttribute('data-extras-table'), false);
});

test('puts every table back when switched off or disabled', async (t) => {
  const page = openChat(t, { wide: 500, prose: [900, 300] });
  const dispose = await activateExtension(page, fakeHost());
  const clean = () => {
    assert.equal(stacked(page, 'wide'), false);
    assert.equal(wrapped(page, 'prose'), false);
    assert.deepEqual(labels(page, 'wide'), [null, null, null, null]);
    assert.equal(page.table('wide').hasAttribute('data-extras-table'), false);
    assert.equal(style(page), null);
    assert.ok(page.observers.every((observer) => observer.targets.size === 0));
  };

  await page.changeSettings({ responsiveTables: false });
  clean();

  await page.changeSettings({ responsiveTables: true });
  assert.equal(stacked(page, 'wide'), true);
  assert.equal(wrapped(page, 'prose'), true);

  dispose();
  clean();
});

test("lets a stacked cell's text, bold, code and links flow as one paragraph", async (t) => {
  const page = openChat(t, { wide: 500 });
  await activateExtension(page, fakeHost());

  const cell = page.table('wide').querySelector('tbody td');
  const rules = [...style(page).sheet.cssRules].filter((rule) => cell.matches(rule.selectorText));
  // Flex or grid would make each piece of inline content its own column.
  assert.ok(rules.some((rule) => rule.style.display === 'flow-root'));
  assert.ok(rules.every((rule) => !/flex|grid/.test(rule.style.display)));
});

test('gives a cell without a heading no label, and its full width', async (t) => {
  const page = openChat(t, { wide: 500 });
  const table = page.table('wide');
  table.tHead.rows[0].cells[0].textContent = ' ';
  table.tBodies[0].rows[0].insertAdjacentHTML('beforeend', '<td>Extra</td>');
  await activateExtension(page, fakeHost());

  assert.deepEqual(labels(page, 'wide'), ['', 'Status', null, '', 'Status']);
  const padded = (cell) =>
    [...style(page).sheet.cssRules].some((rule) => rule.style.paddingLeft && cell.matches(rule.selectorText));
  const [blank, status, extra] = table.tBodies[0].rows[0].cells;
  assert.equal(padded(status), true);
  assert.equal(padded(blank), false);
  assert.equal(padded(extra), false);
});

test("doesn't look for tables in the page's changes while off", async (t) => {
  const { page } = await start(t);
  let looked = 0;
  const added = () => {
    const node = page.document.createElement('div');
    node.querySelector = () => {
      looked += 1;
      return null;
    };
    page.document.body.append(node);
    return flush();
  };
  await added();
  assert.equal(looked, 0);

  await page.changeSettings({ responsiveTables: true });
  await added();
  assert.ok(looked > 0);
});
