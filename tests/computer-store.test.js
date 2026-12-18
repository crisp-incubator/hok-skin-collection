import test from 'node:test';
import assert from 'node:assert/strict';
import { ComputerStore } from '../src/client/computer-store.js';
import { DRAFT_PREFIX, STORAGE_KEY } from '../src/client/domain/storage.js';

test('migrates browser entries and drafts into the computer file', async () => {
  const browser = new Map([
    [STORAGE_KEY, JSON.stringify([{ id: 'skin-1', hero: '测试英雄', skin: '测试皮肤', tier: 0 }])],
    [`${DRAFT_PREFIX}new`, JSON.stringify({ hero: '草稿英雄', skin: '草稿皮肤' })]
  ]);
  const legacyStorage = {
    get length() { return browser.size; },
    key: index => [...browser.keys()][index],
    getItem: key => browser.get(key),
    removeItem: key => browser.delete(key)
  };
  let file = { revision: 0, skins: [], drafts: {} };
  const fetcher = async (_url, options) => {
    if (!options) return new Response(JSON.stringify(file), { status: 200 });
    file = JSON.parse(options.body);
    return new Response(JSON.stringify({ revision: file.revision }), { status: 200 });
  };
  const store = new ComputerStore(fetcher, legacyStorage);
  await store.load();
  assert.equal(file.skins[0].skin, '测试皮肤');
  assert.equal(file.drafts[`${DRAFT_PREFIX}new`].skin, '草稿皮肤');
  assert.equal(browser.size, 0);
});

test('calls browser fetch with its global receiver', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = function () {
    assert.equal(this, globalThis);
    return Promise.resolve(new Response(JSON.stringify({ revision: 0, skins: [], drafts: {} }), { status: 200 }));
  };
  try {
    const store = new ComputerStore(undefined, { length: 0, getItem: () => null });
    await store.load();
  } finally {
    globalThis.fetch = original;
  }
});
