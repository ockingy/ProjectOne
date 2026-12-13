import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
for (const mode of ['fresh', 'offline', 'slow', 'error', 'wrong type']) {
  test('app navigation with a stale cached shell and ' + mode + ' network', async () => {
    const handlers = {};
    let saved = 'stale', response, update, release;
    const cache = {
      match: async () => new Response(saved),
      put: async (key, r) => { assert.equal(key, './app/index.html'); saved = await r.text(); }
    };
    const fetch = async (req, options) => {
      assert.equal(options.cache, 'no-cache');
      if (mode === 'offline') throw new Error('offline');
      if (mode === 'slow') await new Promise(resolve => { release = resolve; });
      return new Response('current', {status:mode === 'error' ? 503 : 200,
        headers:{'Content-Type':mode === 'wrong type' ? 'text/plain' : 'text/html; charset=utf-8'}});
    };
    vm.runInNewContext(sw, {
      self:{addEventListener:(name, fn) => { handlers[name] = fn; }},
      location:new URL('https://sailhack.com/'), caches:{open:async () => cache},
      fetch, URL, Response, setTimeout:fn => setTimeout(fn, 5)
    });
    handlers.fetch({request:{mode:'navigate', method:'GET', url:'https://sailhack.com/app/?promo=1'},
      respondWith:p => { response = p; }, waitUntil:p => { update = p; }});
    assert.equal(await (await response).text(), mode === 'fresh' ? 'current' : 'stale');
    if (release) release();
    await update;
    assert.equal(saved, ['fresh','slow'].includes(mode) ? 'current' : 'stale');
  });
}
