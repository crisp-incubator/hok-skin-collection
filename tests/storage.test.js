import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSkin, importSkins, readSkins, writeSkins, readDraft, writeDraft, clearDraft, readSortMode, writeSortMode, readCoverMode, writeCoverMode, SORT_KEY, COVER_MODE_KEY, STORAGE_KEY } from '../src/client/domain/storage.js';
import { artworkForSkin } from '../src/client/domain/cover-art.js';

test('stores a skin with separate official level, package and personal tier', () => {
  const skin = normalizeSkin({ hero: '貂蝉', skin: '仲夏夜之梦', tier: 0, level: '传说', package: '测试系列', cover: 'https://game.gtimg.cn/cover.jpg' });
  const memory = new Map();
  const storage = { getItem: key => memory.get(key), setItem: (key, value) => memory.set(key, value) };
  writeSkins([skin], storage);
  assert.equal(readSkins(storage)[0].level, '传说');
  assert.equal(readSkins(storage)[0].package, '测试系列');
  assert.equal(readSkins(storage)[0].tier, 0);
  assert.ok(memory.has(STORAGE_KEY));
});

test('import merges by id and rejects invalid tiers', () => {
  const original = normalizeSkin({ id: 'one', hero: '貂蝉', skin: '仲夏夜之梦', tier: 1 });
  const merged = importSkins(JSON.stringify({ skins: [{ ...original, tier: 0 }] }), [original]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].tier, 0);
  assert.throws(() => importSkins(JSON.stringify([{ hero: 'A', skin: 'B', tier: 7 }])), /Tier/);
});

test('keeps separate unfinished drafts for new and edited skins', () => {
  const memory = new Map();
  const storage = {
    getItem: key => memory.get(key),
    setItem: (key, value) => memory.set(key, value),
    removeItem: key => memory.delete(key)
  };
  writeDraft(null, { url: 'https://pvp.qq.com/example', tier: '0' }, storage);
  writeDraft('skin-1', { notes: 'edited' }, storage);
  assert.equal(readDraft(null, storage).tier, '0');
  assert.equal(readDraft('skin-1', storage).notes, 'edited');
  clearDraft(null, storage);
  assert.equal(readDraft(null, storage), null);
  assert.equal(readDraft('skin-1', storage).notes, 'edited');
});

test('remembers the chosen list sort in browser storage', () => {
  const memory = new Map();
  const storage = { getItem: key => memory.get(key), setItem: (key, value) => memory.set(key, value) };
  assert.equal(readSortMode(storage), 'tier');
  writeSortMode('newest', storage);
  assert.equal(memory.get(SORT_KEY), 'newest');
  assert.equal(readSortMode(storage), 'newest');
  memory.set(SORT_KEY, 'invalid');
  assert.equal(readSortMode(storage), 'tier');
});

test('stores both cover images and switches between them', () => {
  const skin = normalizeSkin({ hero: '伽罗', skin: '琥珀纪元', tier: 1,
    cover: 'https://game.gtimg.cn/background.jpg',
    coverPortrait: 'https://game.gtimg.cn/portrait.jpg',
    coverBackground: 'https://game.gtimg.cn/background.jpg' });
  assert.equal(artworkForSkin(skin, 'background').src, skin.coverBackground);
  assert.equal(artworkForSkin(skin, 'portrait').src, skin.coverPortrait);
  assert.equal(artworkForSkin(skin, 'portrait').portraitStyle, true);
  const storage = new Map();
  const browser = { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) };
  assert.equal(readCoverMode(browser), 'background');
  writeCoverMode('portrait', browser);
  assert.equal(storage.get(COVER_MODE_KEY), 'portrait');
  assert.equal(readCoverMode(browser), 'portrait');
});

test('stores a nested collection and converts the old season label', () => {
  const skin = normalizeSkin({ hero: '测试英雄', skin: '测试皮肤', tier: 1, package: 'S43战令' });
  assert.equal(skin.package, '战令');
  assert.equal(skin.subgroup, 'S43');
  assert.throws(() => normalizeSkin({ hero: '测试英雄', skin: '测试皮肤', tier: 1, subgroup: 'S44' }), /所属系列/);
});

test('persists multiple collection memberships through normalization', () => {
  const skin = normalizeSkin({
    hero: '少司缘', skin: '巫礼祀神', tier: 0,
    collections: [{ package: '周年限定', subgroup: '十周年限定' }, { package: '三星堆博物馆', subgroup: '' }]
  });
  assert.equal(skin.collections.length, 2);
  assert.equal(skin.package, '周年限定');
  assert.equal(skin.collections[1].package, '三星堆博物馆');
});
