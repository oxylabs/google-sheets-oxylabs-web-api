// Writes the Marketplace add-on version of the script to build/addon/src: the same code with
// OXY_ADDON on, without the template's example-tab builder. Push it with `npm run push:addon`,
// which uses build/addon/.clasp.json (the add-on's own script, never the template's).

const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const SRC = path.join(root, 'src');
const OUT = path.join(root, 'build', 'addon', 'src');
// Only the template needs these.
const SKIP = new Set(['Template.js']);
const SWITCH = 'const OXY_ADDON = false;';

function build(out = OUT) {
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  for (const file of fs.readdirSync(SRC)) {
    if (SKIP.has(file)) continue;
    let text = fs.readFileSync(path.join(SRC, file), 'utf8');
    if (file === 'Config.js') {
      if (text.split(SWITCH).length !== 2) throw new Error(`Config.js must contain "${SWITCH}" once.`);
      text = text.replace(SWITCH, 'const OXY_ADDON = true;');
    }
    fs.writeFileSync(path.join(out, file), text);
  }
  return out;
}

if (require.main === module) console.log(`Built ${path.relative(root, build())}`);

module.exports = { build };
