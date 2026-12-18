import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStatistics } from '../src/client/domain/statistics.js';

test('statistics count each skin once overall and in each assigned lane and collection', () => {
  const stats = buildStatistics([
    { id: 'a', hero: '墨子', skin: '甲', tier: 0, level: '史诗', status: 'wishlist', lanes: ['中路', '游走'], collections: [{ package: '战令' }, { package: '周年限定' }], createdAt: 1 },
    { id: 'b', hero: '墨子', skin: '乙', tier: 1, level: '', status: 'owned', lanes: ['中路'], collections: [{ package: '战令' }], createdAt: 2 },
    { id: 'c', hero: '伽罗', skin: '丙', tier: 0, level: '史诗', status: 'wishlist', lanes: [], collections: [], createdAt: 3 }
  ]);
  assert.equal(stats.total, 3);
  assert.equal(stats.wishlist, 2);
  assert.equal(stats.owned, 1);
  assert.equal(stats.heroCount, 2);
  assert.equal(stats.laneCount, 2);
  assert.equal(stats.packageCount, 2);
  assert.equal(stats.tiers[0].count, 2);
  assert.equal(stats.levels.find(row => row.name === '未填写').count, 1);
  assert.equal(stats.lanes.find(row => row.name === '中路').count, 2);
  assert.equal(stats.lanes.find(row => row.name === '游走').count, 1);
  assert.equal(stats.lanes.find(row => row.name === '未设置分路').count, 1);
  assert.equal(stats.heroes.find(row => row.name === '墨子').count, 2);
  assert.equal(stats.packages.find(row => row.name === '战令').count, 2);
  assert.equal(stats.packages.find(row => row.name === '周年限定').count, 1);
  assert.equal(stats.packages.find(row => row.name === '未分类').count, 1);
  assert.equal(stats.heroes.find(row => row.name === '墨子').href, '#heroes/%E5%A2%A8%E5%AD%90');
});
