import test from 'node:test';
import assert from 'node:assert/strict';
import { levelCandidates, availableLevels, matchesLevelAndTier } from '../src/client/domain/levels.js';

test('offers common levels and labels already used in the wishlist', () => {
  const candidates = levelCandidates([{ level: '限定' }, { level: '限定' }, { level: '史诗' }, { level: '' }]);
  assert.ok(candidates.includes('珍品传说'));
  assert.ok(candidates.includes('限定'));
  assert.equal(candidates.filter(level => level === '史诗').length, 1);
});

test('level filter offers distinct saved levels only', () => {
  assert.deepEqual(availableLevels([{ level: '史诗' }, { level: '勇者' }, { level: '史诗' }, { level: '' }]), ['史诗', '勇者']);
});

test('level and tier filters combine, including missing levels and Tier 0', () => {
  const skins = [{ level: '史诗', tier: 0 }, { level: '史诗', tier: 2 }, { level: '', tier: 0 }];
  assert.deepEqual(skins.filter(skin => matchesLevelAndTier(skin, '史诗', '0')), [skins[0]]);
  assert.deepEqual(skins.filter(skin => matchesLevelAndTier(skin, '__missing__', '0')), [skins[2]]);
  assert.deepEqual(skins.filter(skin => matchesLevelAndTier(skin, '', '2')), [skins[1]]);
  assert.deepEqual(skins.filter(skin => matchesLevelAndTier(skin, ['史诗', '__missing__'], ['0'])), [skins[0], skins[2]]);
  assert.deepEqual(skins.filter(skin => matchesLevelAndTier(skin, ['史诗'], ['0', '2'])), [skins[0], skins[1]]);
  assert.deepEqual(skins.filter(skin => matchesLevelAndTier(skin, [], [])), skins);
});
