// The web app is index.html + css/*.css + js/*.js (classic scripts, loaded in order, no bundler).
// These checks make sure the pieces are all there and still fit together.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const html = read('index.html');
const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m => m[1]);
const styles = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(m => m[1]);

test('index.html references only files that exist, and has no inline scripts', () => {
  assert.ok(scripts.includes('vault-utils.js') && scripts.includes('js/boot.js'));
  for (const f of [...scripts, ...styles]) assert.ok(fs.existsSync(path.join(root, f)), `missing ${f}`);
  assert.doesNotMatch(html, /<script>/, 'inline <script> found');
  assert.doesNotMatch(html, /\son[a-z]+="/, 'inline event handler found');
  const csp = html.match(/Content-Security-Policy" content="([^"]+)"/)[1];
  assert.match(csp, /script-src 'self';/, 'scripts limited to the app itself');
  assert.doesNotMatch(csp, /https?:/, 'no outside hosts allowed');
});

test('every app script parses, and all of them together parse as one program', () => {
  const app = scripts.filter(f => f.startsWith('js/'));
  for (const f of app) assert.doesNotThrow(() => new vm.Script(read(f), { filename: f }), f);
  // Classic scripts share top-level names: a name declared twice would break loading.
  const joined = app.map(f => read(f)).join('\n;\n');
  assert.doesNotThrow(() => new vm.Script(joined, { filename: 'all-app-scripts.js' }));
});

test('the offline cache and the desktop build include every app file', () => {
  const sw = read('sw.js');
  for (const f of [...scripts, ...styles, 'index.html', 'manifest.json']) {
    assert.ok(sw.includes(`'./${f}'`), `sw.js does not cache ${f}`);
  }
  for (const f of fs.readdirSync(path.join(root, 'fonts')).filter(n => n.endsWith('.woff2'))) {
    assert.ok(sw.includes(`'./fonts/${f}'`), `sw.js does not cache fonts/${f}`);
  }
  const build = JSON.parse(read('package.json')).build.files;
  for (const g of ['index.html', 'vault-utils.js', 'git-sync.js', 'css/**', 'js/**', 'fonts/**']) assert.ok(build.includes(g), `build misses ${g}`);
});

test('launch animation CSS targets real HUD and explorer classes', () => {
  const css = styles.filter(f => f.startsWith('css/')).map(read).join('\n');
  assert.match(css, /body\.intro-chrome \.graph-hud-tr/);
  assert.match(css, /body\.intro-chrome \.explorer/);
  assert.doesNotMatch(css, /body\.intro-chrome \.hud-tr/);
});
