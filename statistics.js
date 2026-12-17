import { groupSkinsByHero, groupSkinsByLane, groupSkinsByPackage } from './grouping.js';

const statisticsNames = new Intl.Collator('zh-CN', { numeric: true });
const rank = rows => rows.sort((a, b) => b.count - a.count || statisticsNames.compare(a.name, b.name));

export function buildStatistics(skins) {
  const heroes = groupSkinsByHero(skins);
  const lanes = groupSkinsByLane(skins);
  const packages = groupSkinsByPackage(skins);
  const tierCounts = new Map(Array.from({ length: 6 }, (_, tier) => [tier, 0]));
  const levelCounts = new Map();
  let wishlist = 0;
  let owned = 0;
  for (const skin of skins) {
    tierCounts.set(skin.tier, (tierCounts.get(skin.tier) || 0) + 1);
    const level = String(skin.level || '').trim() || '未填写';
    levelCounts.set(level, (levelCounts.get(level) || 0) + 1);
    if (skin.status === 'owned') owned++;
    else wishlist++;
  }
  return {
    total: skins.length,
    wishlist,
    owned,
    heroCount: heroes.filter(group => !group.uncategorized).length,
    laneCount: lanes.filter(group => !group.uncategorized).length,
    packageCount: packages.filter(group => !group.uncategorized).length,
    tiers: [...tierCounts].sort(([a], [b]) => a - b).map(([tier, count]) => ({ name: `Tier ${tier}`, count })),
    levels: rank([...levelCounts].map(([name, count]) => ({ name, count }))),
    lanes: lanes.map(group => ({ name: group.name, count: group.skins.length, href: `#lanes/${encodeURIComponent(group.name)}` })),
    heroes: rank(heroes.map(group => ({ name: group.name, count: group.skins.length, href: `#heroes/${encodeURIComponent(group.name)}` }))),
    packages: rank(packages.map(group => ({ name: group.name, count: group.skins.length, href: `#packages/${encodeURIComponent(group.name)}` })))
  };
}

function node(tag, className, label) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (label !== undefined) element.textContent = String(label);
  return element;
}

function panel(title, rows, note = '') {
  const section = node('section', 'statistics-panel');
  section.append(node('h2', '', title));
  if (note) section.append(node('p', 'statistics-note', note));
  if (!rows.length) {
    section.append(node('p', 'statistics-empty', '暂无数据'));
    return section;
  }
  const list = node('div', 'statistics-rows');
  const max = Math.max(1, ...rows.map(row => row.count));
  for (const row of rows) {
    const item = node('div', 'statistics-row');
    const label = node(row.href ? 'a' : 'span', 'statistics-label', row.name);
    if (row.href) label.href = row.href;
    const track = node('span', 'statistics-track');
    const bar = node('span', 'statistics-bar');
    bar.style.width = `${row.count / max * 100}%`;
    track.append(bar);
    item.append(label, track, node('strong', 'statistics-value', row.count));
    list.append(item);
  }
  section.append(list);
  return section;
}

export function renderStatistics(container, skins) {
  const data = buildStatistics(skins);
  const summary = node('div', 'statistics-summary');
  for (const [label, value] of [
    ['全部皮肤', data.total], ['想要', data.wishlist], ['已拥有', data.owned],
    ['英雄', data.heroCount], ['分路', data.laneCount], ['系列', data.packageCount]
  ]) {
    const card = node('div', 'statistics-summary-card');
    card.append(node('span', '', label), node('strong', '', value));
    summary.append(card);
  }
  const grid = node('div', 'statistics-grid');
  grid.append(
    panel('按 Tier', data.tiers),
    panel('按品质', data.levels),
    panel('按分路', data.lanes, '多分路英雄会计入每个所属分路。'),
    panel('按英雄', data.heroes),
    panel('按系列', data.packages, '一款皮肤可计入多个所属系列。')
  );
  container.replaceChildren(summary, grid);
}
