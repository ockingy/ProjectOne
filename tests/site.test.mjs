// The landing page (index.html) and the web app (app/index.html) share one service worker. Checks that the move to /app/ holds.
import {test} from 'node:test';
import assert from 'node:assert';
import {readFileSync, existsSync} from 'node:fs';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('landing page has no inline scripts (its CSP allows only site/site.js)', () => {
  const html = read('index.html');
  assert.ok(html.includes(`script-src 'self';`));
  assert.deepStrictEqual([...html.matchAll(/<script>[\s\S]*?<\/script>/g)], []);
});

test('every file the service worker precaches exists', () => {
  const assets = JSON.parse(read('sw.js').match(/const ASSETS = (\[[^\]]*\])/)[1].replace(/'/g, '"'));
  for (const a of assets) {
    const p = a.replace(/^\.\//, '');
    assert.ok(p === '' || existsSync(new URL('../' + (p.endsWith('/') ? p + 'index.html' : p), import.meta.url)), a);
  }
});

test('installed apps, share links and the checkout return still reach the app', () => {
  const js = read('site/site.js');
  for (const s of ["display-mode: standalone", "#(cl|dm)=", "'promo'", "'checkout'", "'paywall'"]) assert.ok(js.includes(s), s);
  assert.strictEqual(JSON.parse(read('manifest.json')).start_url, 'app/');
  assert.ok(read('checkout.html').includes("'./app/?checkout=done'"));
  assert.ok(read('app/index.html').includes("register('../sw.js')"));
});
