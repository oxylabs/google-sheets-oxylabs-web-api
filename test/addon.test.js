const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { load } = require('./harness');
const { build } = require('../scripts/build-addon');

/** A fake SpreadsheetApp.getUi() that records which kind of menu was built and its items. */
function fakeUi() {
  const made = { kind: null, items: [] };
  const menu = {
    addItem: (label, fn) => (made.items.push([label, fn]), menu),
    addSeparator: () => menu,
    addToUi: () => undefined,
  };
  return {
    made,
    createMenu: (name) => ((made.kind = `menu:${name}`), menu),
    createAddonMenu: () => ((made.kind = 'addon'), menu),
  };
}

function thrown(fn) {
  try {
    fn();
  } catch (e) {
    return e.message;
  }
  assert.fail('expected an error');
}

const addonDir = build(fs.mkdtempSync(path.join(os.tmpdir(), 'oxy-addon-')));

test('the add-on build leaves out the template tabs and turns the add-on switch on', () => {
  assert.ok(!fs.existsSync(path.join(addonDir, 'Template.js')));
  assert.ok(fs.existsSync(path.join(addonDir, 'appsscript.json')));
  assert.ok(fs.existsSync(path.join(addonDir, 'Sidebar.html')));
  const { get } = load({ srcDir: addonDir });
  assert.equal(get('OXY_ADDON'), true);
});

test('the template builds its own Oxylabs menu; the add-on a submenu of Extensions', () => {
  const template = fakeUi();
  load({ ui: template }).get('onOpen')();
  assert.equal(template.made.kind, 'menu:Oxylabs');

  const addon = fakeUi();
  load({ ui: addon, srcDir: addonDir }).get('onOpen')();
  assert.equal(addon.made.kind, 'addon');
  assert.deepEqual(addon.made.items, template.made.items);
});

test('messages name the menu where the user finds it', () => {
  const unauthorized = () => ({ status: 401, body: {} });
  assert.match(
    thrown(() => load({ handler: unauthorized }).get('OXY_SEARCH')('q')),
    /Check it in Oxylabs > Set API key/,
  );
  assert.match(
    thrown(() => load({ handler: unauthorized, srcDir: addonDir }).get('OXY_SEARCH')('q')),
    /Check it in Extensions > Oxylabs Web API > Set API key/,
  );
  assert.match(thrown(() => load({ key: '', srcDir: addonDir }).get('OXY_SEARCH')('q')), /Extensions > Oxylabs Web API/);
});

test('the add-on says so in the SDK header, under the same integration name', () => {
  const { get, requests } = load({ srcDir: addonDir, handler: () => ({ body: { results: [] } }) });
  get('OXY_SEARCH')('q');
  assert.match(requests[0].headers['x-oxylabs-sdk'], /^oxylabs-web-api-google-sheets\/\d+\.\d+\.\d+ \(apps-script; add-on\)$/);
});
