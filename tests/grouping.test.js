import test from 'node:test';
import assert from 'node:assert/strict';
import { collectionFields, collectionsForSkin, groupSkinsByPackage, groupSkinsByHero, groupSkinsByLane, normalizeLanes } from '../src/client/domain/grouping.js';

test('groups only saved heroes by each assigned lane and nests heroes', () => {
  const skins = [
    { id: 'a', hero: '墨子', lanes: ['中路', '游走'], tier: 1, createdAt: 1 },
    { id: 'b', hero: '墨子', lanes: ['中路', '游走'], tier: 0, createdAt: 2 },
    { id: 'c', hero: '伽罗', lanes: ['发育路'], tier: 2, createdAt: 3 },
    { id: 'd', hero: '未知英雄', lanes: [], tier: 3, createdAt: 4 }
  ];
  const groups = groupSkinsByLane(skins);
  assert.deepEqual(groups.map(group => group.name), ['中路', '发育路', '游走', '未设置分路']);
  assert.deepEqual(groups[0].subgroups[0].skins.map(skin => skin.id), ['b', 'a']);
  assert.deepEqual(groups[2].subgroups[0].skins.map(skin => skin.id), ['b', 'a']);
  assert.deepEqual(normalizeLanes('射手/辅助/射手'), ['发育路', '游走']);
});

test('groups skins by package, orders tiers, and leaves unassigned skins last', () => {
  const groups = groupSkinsByPackage([
    { id: 'a', package: '', tier: 0, createdAt: 1 },
    { id: 'b', package: '狐妖小红娘', tier: 2, createdAt: 2 },
    { id: 'c', package: ' 狐妖小红娘 ', tier: 0, createdAt: 3 },
    { id: 'd', package: '敦煌', tier: 1, createdAt: 4 }
  ]);
  assert.deepEqual(groups.map(group => group.name), ['敦煌', '狐妖小红娘', '未分类']);
  assert.deepEqual(groups[1].skins.map(skin => skin.id), ['c', 'b']);
  assert.equal(groups[2].uncategorized, true);
});

test('groups only saved skins by hero and sorts each hero by tier', () => {
  const groups = groupSkinsByHero([
    { id: 'a', hero: '伽罗', tier: 2, createdAt: 1 },
    { id: 'b', hero: '伽罗', tier: 0, createdAt: 2 },
    { id: 'c', hero: '少司缘', tier: 1, createdAt: 3 }
  ]);
  assert.deepEqual(groups.map(group => group.name), ['伽罗', '少司缘']);
  assert.deepEqual(groups[0].skins.map(skin => skin.id), ['b', 'a']);
});

test('nests season subgroups under a parent collection and reads old season labels', () => {
  const skins = [
    { id: 'a', package: 'S43战令', tier: 2, createdAt: 1 },
    { id: 'b', package: '战令', subgroup: 'S44', tier: 1, createdAt: 2 },
    { id: 'c', package: '战令', subgroup: 'S43', tier: 0, createdAt: 3 },
    { id: 'd', package: '战令', tier: 3, createdAt: 4 }
  ];
  const [group] = groupSkinsByPackage(skins);
  assert.equal(group.name, '战令');
  assert.deepEqual(group.ungrouped.map(skin => skin.id), ['d']);
  assert.deepEqual(group.subgroups.map(subgroup => subgroup.name), ['S43', 'S44']);
  assert.deepEqual(group.subgroups[0].skins.map(skin => skin.id), ['c', 'a']);
  assert.deepEqual(collectionFields(skins[0]), { package: '战令', subgroup: 'S43' });
});

test('lists one skin in two collections without duplicating it inside either group', () => {
  const skin = {
    id: 'dual', tier: 0, createdAt: 1,
    collections: [
      { package: '周年限定', subgroup: '十周年限定' },
      { package: '三星堆博物馆', subgroup: '' },
      { package: '三星堆博物馆', subgroup: '' }
    ]
  };
  const groups = groupSkinsByPackage([skin]);
  assert.deepEqual(groups.map(group => group.name), ['三星堆博物馆', '周年限定']);
  assert.equal(groups[0].skins.length, 1);
  assert.equal(groups[1].subgroups[0].skins[0].id, 'dual');
  assert.equal(collectionsForSkin(skin).length, 2);
});
