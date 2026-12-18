import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import { Readable } from 'node:stream';
import { EventEmitter } from 'node:events';
import os from 'node:os';
import path from 'node:path';
import { createRequestHandler } from '../src/server/server.js';

test('Node handler serves the app and preserves the existing API contract', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'hok-server-'));
  const stateFile = path.join(directory, 'wishlist.json');
  const skinHtml = `<title>测试皮肤-测试英雄 - 王者荣耀</title><div id="showSkin">
    <img src="https://game.gtimg.cn/cover.jpg"><span>测试皮肤</span><span>测试英雄</span></div>`;
  const requested = [];
  const logs = [];
  const fetcher = async (url, options) => {
    requested.push([url, options]);
    if (url.includes('/coming/v2/skins/')) return new Response(skinHtml, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    return new Response(Buffer.from('image'), { headers: { 'Content-Type': 'image/jpeg' } });
  };
  const handle = createRequestHandler({ stateFile, fetcher, logger: line => logs.push(line) });
  async function request(method, url, body = '', headers = {}) {
    const req = Readable.from(body ? [Buffer.from(body)] : []);
    Object.assign(req, { method, url, headers });
    const res = Object.assign(new EventEmitter(), {
      headersSent: false,
      writeHead(status, responseHeaders) { this.status = this.statusCode = status; this.headers = responseHeaders; this.headersSent = true; },
      end(value) { this.body = Buffer.from(value || ''); this.emit('finish'); },
      destroy(error) { throw error; }
    });
    await handle(req, res);
    return { status: res.status, headers: res.headers, text: () => res.body.toString('utf8'), json: () => JSON.parse(res.body.toString('utf8')) };
  }
  try {
    assert.match((await request('GET', '/')).text(), /心愿皮肤册/);
    assert.match((await request('GET', '/app.js')).text(), /\.\/domain\/storage\.js/);
    assert.match((await request('GET', '/domain/storage.js')).text(), /normalizeSkin/);
    assert.match((await request('GET', '/export/image-export.js')).text(), /createWishlistImage/);
    assert.equal((await request('GET', '/data/wishlist.json')).status, 404);
    assert.deepEqual((await request('GET', '/api/state')).json(), { revision: 0, skins: [], drafts: {} });
    const state = { revision: 1, skins: [{ id: 'one', hero: '测试英雄' }], drafts: {} };
    assert.deepEqual((await request('PUT', '/api/state', JSON.stringify(state))).json(), { revision: 1 });
    assert.deepEqual((await request('GET', '/api/state')).json(), state);
    assert.equal((await request('POST', '/api/state', JSON.stringify(state))).status, 400);
    assert.equal((await request('PUT', '/api/state', JSON.stringify(state), { origin: 'https://example.com' })).status, 403);
    const pageUrl = 'https://pvp.qq.com/coming/v2/skins/test.shtml';
    const metadata = (await request('GET', `/api/skin?url=${encodeURIComponent(pageUrl)}`)).json();
    assert.equal(metadata.hero, '测试英雄');
    assert.equal(metadata.cover, 'https://game.gtimg.cn/cover.jpg');
    const art = await request('GET', `/api/artwork?url=${encodeURIComponent('https://game.gtimg.cn/cover.jpg')}`);
    assert.equal(art.status, 200);
    assert.equal(art.headers['Content-Type'], 'image/jpeg');
    assert.equal(art.text(), 'image');
    assert.equal((await request('GET', `/api/skin?url=${encodeURIComponent('https://example.com/a')}`)).status, 400);
    assert.ok((await request('GET', '/api/export-site')).text().includes('id="wishlist-data"'));
    assert.equal(requested.length, 2);
    assert.ok(requested.every(([, options]) => options.redirect === 'manual'));
    assert.ok(logs.some(line => /GET \/api\/skin 200 \d+ms$/.test(line)));
    assert.ok(logs.some(line => /GET \/data\/wishlist\.json 404 \d+ms$/.test(line)));
    assert.ok(logs.every(line => !line.includes('pvp.qq.com')));
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});
