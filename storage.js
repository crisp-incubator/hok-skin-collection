import { collectionFields, collectionsForSkin, normalizeLanes } from './grouping.js';

export const STORAGE_KEY = 'hok-skin-wishlist:v1';
export const DRAFT_PREFIX = 'hok-skin-wishlist:draft:';
export const SORT_KEY = 'hok-skin-wishlist:sort';
export const COVER_MODE_KEY = 'hok-skin-wishlist:cover-mode';

export function readCoverMode(storage = localStorage) {
  try { return storage.getItem(COVER_MODE_KEY) === 'portrait' ? 'portrait' : 'background'; }
  catch { return 'background'; }
}

export function writeCoverMode(value, storage = localStorage) {
  if (!['background', 'portrait'].includes(value)) throw new Error('封面模式不正确');
  storage.setItem(COVER_MODE_KEY, value);
}

export function readSortMode(storage = localStorage) {
  try {
    const value = storage.getItem(SORT_KEY);
    return ['tier', 'newest', 'name'].includes(value) ? value : 'tier';
  } catch { return 'tier'; }
}

export function writeSortMode(value, storage = localStorage) {
  if (!['tier', 'newest', 'name'].includes(value)) throw new Error('排序方式不正确');
  storage.setItem(SORT_KEY, value);
}

export function draftKey(id = null) {
  return DRAFT_PREFIX + (id ? encodeURIComponent(id) : 'new');
}

export function readDraft(id = null, storage = localStorage) {
  try {
    const value = JSON.parse(storage.getItem(draftKey(id)) || 'null');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch { return null; }
}

export function writeDraft(id, draft, storage = localStorage) {
  storage.setItem(draftKey(id), JSON.stringify(draft));
}

export function clearDraft(id = null, storage = localStorage) {
  storage.removeItem(draftKey(id));
}

export function normalizeSkin(value) {
  if (!value || typeof value !== 'object') throw new Error('皮肤资料格式不正确');
  const hero = String(value.hero ?? '').trim().slice(0, 40);
  const skin = String(value.skin ?? '').trim().slice(0, 60);
  if (!hero || !skin) throw new Error('英雄和皮肤名称不能为空');
  const tier = Number(value.tier);
  if (!Number.isInteger(tier) || tier < 0 || tier > 5) throw new Error('Tier 必须在 0 到 5 之间');
  const safeUrl = (input) => {
    try {
      const url = new URL(String(input || ''));
      return url.protocol === 'https:' ? url.href : '';
    } catch { return ''; }
  };
  const sourceCollections = Array.isArray(value.collections) && value.collections.length ? value.collections : [value];
  if (sourceCollections.length > 12) throw new Error('最多添加 12 个所属系列');
  for (const entry of sourceCollections) {
    const collection = collectionFields(entry);
    if (collection.subgroup && !collection.package) throw new Error('填写子分组前，请先填写所属系列');
  }
  const collections = collectionsForSkin(value).map(collection => ({ package: collection.package.slice(0, 60), subgroup: collection.subgroup.slice(0, 40) }));
  const primary = collections[0] || { package: '', subgroup: '' };
  return {
    id: typeof value.id === 'string' && value.id ? value.id.slice(0, 100) : crypto.randomUUID(),
    hero, skin, tier,
    lanes: normalizeLanes(value.lanes),
    level: String(value.level ?? '').trim().slice(0, 40),
    package: primary.package,
    subgroup: primary.subgroup,
    collections,
    status: value.status === 'owned' ? 'owned' : 'wishlist',
    notes: String(value.notes ?? '').trim().slice(0, 300),
    url: safeUrl(value.url),
    cover: safeUrl(value.cover),
    coverPortrait: safeUrl(value.coverPortrait),
    coverBackground: safeUrl(value.coverBackground),
    createdAt: Number.isFinite(Number(value.createdAt)) ? Number(value.createdAt) : Date.now()
  };
}

export function readSkins(storage = localStorage) {
  try {
    const parsed = JSON.parse(storage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.map(normalizeSkin) : [];
  } catch { return []; }
}

export function writeSkins(skins, storage = localStorage) {
  storage.setItem(STORAGE_KEY, JSON.stringify(skins.map(normalizeSkin)));
}

export function importSkins(json, existing = []) {
  const parsed = JSON.parse(json);
  const list = Array.isArray(parsed) ? parsed : parsed?.skins;
  if (!Array.isArray(list)) throw new Error('备份文件中没有皮肤列表');
  const merged = new Map(existing.map(skin => [skin.id, skin]));
  for (const item of list) {
    const skin = normalizeSkin(item);
    merged.set(skin.id, skin);
  }
  return [...merged.values()];
}
