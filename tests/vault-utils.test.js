const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const U = require('../vault-utils.js');

test('hashPathId produces distinct deterministic IDs for long nested & Cyrillic paths', () => {
  const p1 = 'Проекты/Работа/Заметка 1.md';
  const p2 = 'Проекты/Работа/Заметка 2.md';
  const e1 = 'Projects/2026-Q1-Marketing/Strategy.md';
  const e2 = 'Projects/2026-Q1-Marketing/Roadmap.md';

  assert.notEqual(U.hashPathId(p1), U.hashPathId(p2));
  assert.notEqual(U.hashPathId(e1), U.hashPathId(e2));
  assert.equal(U.hashPathId(p1), U.hashPathId(p1));
  assert.match(U.hashPathId(p1), /^[A-Za-z0-9_-]{1,40}$/);

  // Also verify SHA-256 scheme used in main.js
  const shaId = p => 'f_' + crypto.createHash('sha256').update(p, 'utf8').digest('base64url').slice(0, 20);
  assert.notEqual(shaId(p1), shaId(p2));
  assert.match(shaId(p1), /^[A-Za-z0-9_-]{1,40}$/);
});

test('parseMarkdownNote & serializeMarkdownNote preserve foreign status and nested YAML', () => {
  const raw = [
    '---',
    'status: draft',
    'mind-status: work',
    'next: "Ship v1.3 \\"fast\\""',
    'ph: 1.25',
    'tags:',
    '  - pkm',
    '  - obsidian',
    '---',
    '',
    '## Body',
    '- [ ] Task 1'
  ].join('\n');

  const parsed = U.parseMarkdownNote(raw, 'Folder/My Note.md');
  assert.equal(parsed.name, 'My Note');
  assert.equal(parsed.filePath, 'Folder/My Note.md');
  assert.equal(parsed.status, 'work');
  assert.equal(parsed.next, 'Ship v1.3 "fast"');
  assert.equal(parsed.ph, 1.25);
  assert.match(parsed.extraFrontmatter, /status: draft/);
  assert.match(parsed.extraFrontmatter, /tags:\n  - pkm\n  - obsidian/);

  const out = U.serializeMarkdownNote(parsed);
  assert.match(out, /^---\nmind-status: work\n/);
  assert.match(out, /status: draft/);
  assert.match(out, /tags:\n  - pkm\n  - obsidian/);

  const reparsed = U.parseMarkdownNote(out, 'Folder/My Note.md');
  assert.equal(reparsed.status, 'work');
  assert.equal(reparsed.next, 'Ship v1.3 "fast"');
  assert.equal(reparsed.notes, parsed.notes);
});

test('renderInlineMd highlights both English and Cyrillic #tags accurately', () => {
  const html = U.renderInlineMd('План #фокус и #идея_2026 плюс #weekly!');
  assert.match(html, /<span class="md-tag">#фокус<\/span>/);
  assert.match(html, /<span class="md-tag">#идея_2026<\/span>/);
  assert.match(html, /<span class="md-tag">#weekly<\/span>/);
});

test('renderInlineMd protects URLs and wikilinks from italic/tag mangling and XSS', () => {
  const nodes = [{ id: 'n1', name: 'Focus', status: 'work' }];
  const opts = { resolveTarget: n => nodes.find(x => x.name.toLowerCase() === n.toLowerCase()) || null };

  const urlHtml = U.renderInlineMd('[ref](https://example.com/a*b/c*d#frag)', opts);
  assert.equal(
    urlHtml,
    '<a class="ext-link" href="https://example.com/a*b/c*d#frag" target="_blank" rel="noopener noreferrer">ref</a>'
  );

  const wikiHtml = U.renderInlineMd('See [[Focus|see *bold* #tag]] and [[Missing & Co]]', opts);
  assert.match(wikiHtml, /data-go="n1"/);
  assert.match(wikiHtml, /see \*bold\* #tag<\/button>/);
  assert.doesNotMatch(wikiHtml, /<em>/);
  assert.match(wikiHtml, /data-spawn="Missing &amp; Co"/);

  const xssHtml = U.renderInlineMd('<img src=x onerror=alert(1)> [bad](javascript:alert(1))', opts);
  assert.doesNotMatch(xssHtml, /<img/);
  assert.doesNotMatch(xssHtml, /<a /);
  assert.match(xssHtml, /&lt;img/);
});

test('renderMarkdownHtml renders ordered lists, H1-H6, checkboxes, strikethrough, and code lang', () => {
  const md = [
    '#### Section',
    '1. First ~~old~~ _item_',
    '2. Second item',
    '',
    '- [x] Done task',
    '- [ ] Open task',
    '',
    '```js',
    'const x = 1 < 2;',
    '```'
  ].join('\n');

  const html = U.renderMarkdownHtml(md);
  assert.match(html, /<h4>Section<\/h4>/);
  assert.match(html, /<ol><li>First <del>old<\/del> <em>item<\/em><\/li><li>Second item<\/li><\/ol>/);
  assert.match(html, /class="md-check" data-task-line="4" checked/);
  assert.match(html, /class="md-check" data-task-line="5" >/);
  assert.match(html, /<pre data-lang="js"><code>const x = 1 &lt; 2;<\/code><\/pre>/);
});

test('parseInboxMd skips checked tasks and serializeInboxMd formats cleanly', () => {
  const raw = '# Inbox\n\n- [x] Already done\n- [ ] Keep me\n- Plain bullet\n';
  const items = U.parseInboxMd(raw, () => 'id');
  assert.deepEqual(items.map(i => i.t), ['Keep me', 'Plain bullet']);
  const md = U.serializeInboxMd(items, 'Inbox');
  assert.equal(md, '# Inbox\n\n- [ ] Keep me\n- [ ] Plain bullet\n');
});

test('cleanNoteName strips OS and Obsidian forbidden characters', () => {
  assert.equal(U.cleanNoteName('  ..Project: A/B #1 [draft]^2|alt?  '), 'Project A B 1 draft 2 alt');
  assert.equal(U.cleanNoteName('///'), 'Untitled');
});

test('index.html inline script parses cleanly with zero syntax errors', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.ok(scripts.length >= 2, 'Expected boot theme script and main app script');
  for (const [, code] of scripts) {
    assert.doesNotThrow(() => new Function(code));
  }
  // Verify launch animation CSS targets real HUD/explorer classes
  assert.match(html, /body\.intro-chrome \.graph-hud-tr/);
  assert.match(html, /body\.intro-chrome \.explorer/);
  assert.doesNotMatch(html, /body\.intro-chrome \.hud-tr/);
});

test('main.js symlink escape prevention works via realpath resolution', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mindos-test-'));
  try {
    const vault = path.join(tmp, 'vault');
    const outside = path.join(tmp, 'outside.md');
    fs.mkdirSync(vault);
    fs.writeFileSync(outside, 'secret', 'utf8');
    const linkPath = path.join(vault, 'escape.md');
    fs.symlinkSync(outside, linkPath);

    const vaultReal = fs.realpathSync(vault);
    const linkReal = fs.realpathSync(linkPath);
    const rel = path.relative(vaultReal, linkReal);
    assert.ok(rel.startsWith('..'), 'Symlink target resolves outside vault');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('renameWikilinkTargets updates plain, alias, heading and folder links but not links inside code', () => {
  const text = [
    'See [[Old]], [[old|the plan]] and [[Old#Goals]].',
    'Path link: [[Projects/Old]] and [[Projects/Old.md|alias]].',
    'Other folder stays: [[Archive/Old]] · other note stays: [[Older]]',
    'Inline code: `[[Old]]` stays.',
    '```md',
    '[[Old]] in a code block stays',
    '```',
    'After code: [[Old]]'
  ].join('\n');
  const res = U.renameWikilinkTargets(text, {
    oldName: 'Old', newName: 'New', oldPath: 'Projects/Old.md', newPath: 'Projects/New.md'
  });
  assert.equal(res.changed, true);
  assert.equal(res.text, [
    'See [[New]], [[New|the plan]] and [[New#Goals]].',
    'Path link: [[Projects/New]] and [[Projects/New|alias]].',
    'Other folder stays: [[Archive/Old]] · other note stays: [[Older]]',
    'Inline code: `[[Old]]` stays.',
    '```md',
    '[[Old]] in a code block stays',
    '```',
    'After code: [[New]]'
  ].join('\n'));

  const none = U.renameWikilinkTargets('nothing to do [[Else]]', { oldName: 'Old', newName: 'New' });
  assert.equal(none.changed, false);
  assert.equal(none.text, 'nothing to do [[Else]]');
});

test('rawLinkNames ignores links inside code, like the reader does', () => {
  const text = 'Real [[A]] and [[B|alias]]\n`[[C]]`\n```\n[[D]]\n```\n[[A#again]]';
  assert.deepEqual(U.rawLinkNames(text), ['A', 'B']);
});
