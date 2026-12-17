const clean = value => String(value || '').trim().replace(/\s+/g, ' ');
const byTier = (a, b) => a.tier - b.tier || b.createdAt - a.createdAt;
const names = new Intl.Collator('zh-CN', { numeric: true });
export const LANE_ORDER = ['对抗路', '打野', '中路', '发育路', '游走'];

export function normalizeLanes(value) {
  const aliases = { 射手: '发育路', 法师: '中路', 辅助: '游走' };
  const entries = Array.isArray(value) ? value : String(value || '').split(/[、,，/]/);
  return [...new Set(entries.map(entry => aliases[clean(entry)] || clean(entry)).filter(lane => LANE_ORDER.includes(lane)))];
}

export function collectionFields(skin) {
  let packageName = clean(skin.package);
  let subgroup = clean(skin.subgroup);
  const legacy = /^(?:S(\d+)\s*战令|战令[\s·/\-]*S(\d+))$/i.exec(packageName);
  if (legacy) {
    packageName = '战令';
    subgroup ||= `S${legacy[1] || legacy[2]}`;
  }
  const anniversary = /^([一二三四五六七八九十\d]+周年限定)$/.exec(packageName);
  if (anniversary && !subgroup) {
    packageName = '周年限定';
    subgroup = anniversary[1];
  }
  return { package: packageName, subgroup };
}

export function collectionsForSkin(skin) {
  const entries = Array.isArray(skin.collections) && skin.collections.length ? skin.collections : [skin];
  const unique = new Map();
  for (const entry of entries) {
    const collection = collectionFields(entry);
    if (!collection.package) continue;
    unique.set(`${collection.package}\u0000${collection.subgroup}`, collection);
  }
  return [...unique.values()];
}

function groupBy(skins, getName, fallback) {
  const groups = new Map();
  for (const skin of skins) {
    const name = clean(getName(skin)) || fallback;
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(skin);
  }
  return [...groups].sort(([a], [b]) => {
    if (a === fallback) return 1;
    if (b === fallback) return -1;
    return names.compare(a, b);
  }).map(([name, items]) => ({
    name,
    uncategorized: name === fallback,
    skins: items.sort(byTier)
  }));
}

export function groupSkinsByPackage(skins) {
  const groups = new Map();
  for (const skin of skins) {
    const memberships = collectionsForSkin(skin);
    for (const collection of memberships.length ? memberships : [{ package: '未分类', subgroup: '' }]) {
      const name = collection.package;
      if (!groups.has(name)) groups.set(name, { all: new Map(), ungrouped: new Map(), subgroups: new Map() });
      const group = groups.get(name);
      group.all.set(skin.id, skin);
      if (collection.subgroup) {
        if (!group.subgroups.has(collection.subgroup)) group.subgroups.set(collection.subgroup, new Map());
        group.subgroups.get(collection.subgroup).set(skin.id, skin);
      } else group.ungrouped.set(skin.id, skin);
    }
  }
  return [...groups].sort(([a], [b]) => {
    if (a === '未分类') return 1;
    if (b === '未分类') return -1;
    return names.compare(a, b);
  }).map(([name, group]) => ({
    name,
    uncategorized: name === '未分类',
    skins: [...group.all.values()].sort(byTier),
    ungrouped: [...group.ungrouped.values()].sort(byTier),
    subgroups: [...group.subgroups].sort(([a], [b]) => names.compare(a, b)).map(([subgroup, items]) => ({ name: subgroup, skins: [...items.values()].sort(byTier) }))
  }));
}

export function groupSkinsByHero(skins) {
  return groupBy(skins, skin => skin.hero, '未命名英雄');
}

export function groupSkinsByLane(skins) {
  const lanes = new Map();
  for (const skin of skins) {
    const assigned = normalizeLanes(skin.lanes);
    for (const lane of assigned.length ? assigned : ['未设置分路']) {
      if (!lanes.has(lane)) lanes.set(lane, new Map());
      const heroes = lanes.get(lane);
      const hero = clean(skin.hero) || '未命名英雄';
      if (!heroes.has(hero)) heroes.set(hero, []);
      heroes.get(hero).push(skin);
    }
  }
  return [...LANE_ORDER, '未设置分路'].filter(lane => lanes.has(lane)).map(lane => {
    const subgroups = [...lanes.get(lane)].sort(([a], [b]) => names.compare(a, b))
      .map(([name, items]) => ({ name, skins: items.sort(byTier) }));
    return { name: lane, uncategorized: lane === '未设置分路',
      skins: subgroups.flatMap(group => group.skins), ungrouped: [], subgroups };
  });
}
