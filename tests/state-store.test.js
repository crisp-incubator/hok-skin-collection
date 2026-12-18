import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readState, saveState } from '../src/server/state-store.js';

test('state is written atomically and stale revisions are rejected', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'hok-state-'));
  const file = path.join(directory, 'wishlist.json');
  try {
    assert.deepEqual(await readState(file), { revision: 0, skins: [], drafts: {} });
    const state = { revision: 1, skins: [{ id: 'one', hero: '测试' }], drafts: { new: { skin: '草稿' } } };
    assert.deepEqual(await saveState(state, file), { revision: 1 });
    assert.deepEqual(await readState(file), state);
    await assert.rejects(saveState(state, file), /数据版本已更新/);
    assert.deepEqual(await fs.readdir(directory), ['wishlist.json']);
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});

test('an older editor cannot erase newer artwork and lane fields', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'hok-state-'));
  const file = path.join(directory, 'wishlist.json');
  try {
    const skin = { id: 'one', cover: 'https://game.gtimg.cn/banner.jpg',
      coverBackground: 'https://game.gtimg.cn/banner.jpg', coverPortrait: 'https://game.gtimg.cn/portrait.jpg', lanes: ['中路'] };
    await saveState({ revision: 1, skins: [skin], drafts: {} }, file);
    await saveState({ revision: 2, skins: [{ id: 'one', cover: skin.cover }], drafts: {} }, file);
    assert.deepEqual((await readState(file)).skins[0], skin);
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});
