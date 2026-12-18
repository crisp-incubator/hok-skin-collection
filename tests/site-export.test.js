import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { buildSite } from '../src/server/site-export.js';

test('standalone export is read-only, self-contained, and safe for user notes', async () => {
  const skin = { id: '1', hero: '安琪拉', skin: '乘龙·聚「宝船」', tier: 0, level: '史诗',
    status: 'wishlist', notes: '</script><img src=x>', lanes: ['中路'],
    collections: [{ package: '龙祐千载', subgroup: '' }],
    coverBackground: 'https://game.gtimg.cn/banner.jpg', coverPortrait: 'https://game.gtimg.cn/portrait.jpg' };
  const html = (await buildSite([skin])).toString('utf8');
  assert.ok(!html.includes('id="skin-form"'));
  assert.ok(!/<(?:script|link)\b[^>]+(?:src|href)=/i.test(html));
  assert.ok(!html.includes('data:image/'));
  assert.ok(html.includes('id="statistics-content"'));
  const json = /<script type="application\/json" id="wishlist-data">([\s\S]*?)<\/script>/.exec(html)?.[1];
  assert.deepEqual(JSON.parse(json).skins[0], skin);
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1];
  assert.doesNotThrow(() => new vm.Script(script));
});

test('online artwork keeps a large standalone export compact', async () => {
  const skins = Array.from({ length: 300 }, (_, index) => ({ id: String(index), cover: `https://game.gtimg.cn/images/${index}.jpg` }));
  assert.ok((await buildSite(skins)).length < 500_000);
});
