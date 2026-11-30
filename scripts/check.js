// Static checks: every source file parses, and package.json and Config.js agree on the version.

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
let failed = false;
const fail = (message) => {
  console.error(message);
  failed = true;
};

for (const file of fs.readdirSync(path.join(root, 'src')).filter((f) => f.endsWith('.js'))) {
  try {
    new vm.Script(fs.readFileSync(path.join(root, 'src', file), 'utf8'), { filename: file });
  } catch (e) {
    fail(`${file}: ${e.message}`);
  }
}

const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const config = fs.readFileSync(path.join(root, 'src', 'Config.js'), 'utf8');
const match = config.match(/OXY_VERSION = '([^']+)'/);
if (!match || match[1] !== version) {
  fail(`Config.js OXY_VERSION (${match && match[1]}) must equal package.json version (${version}).`);
}

JSON.parse(fs.readFileSync(path.join(root, 'src', 'appsscript.json'), 'utf8'));

if (failed) process.exit(1);
console.log('ok');
