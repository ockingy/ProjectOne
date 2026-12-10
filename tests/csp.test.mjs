// The Content-Security-Policy in index.html must list the hash of every inline script, or phones won't run the app.
import {test} from 'node:test';
import assert from 'node:assert';
import {readFileSync} from 'node:fs';
import {tagFor} from '../tools/csp.mjs';

test('index.html CSP matches its inline scripts (fix: node tools/csp.mjs)', () => {
  const html = readFileSync(new URL('../app/index.html', import.meta.url), 'utf8');
  assert.ok(html.includes(tagFor(html)));
});
