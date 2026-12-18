const COMMON_LEVELS = ['勇者', '史诗', '传说', '珍品传说', '无双', '珍品无双', '荣耀典藏'];

export function levelCandidates(skins) {
  const counts = new Map();
  for (const skin of skins) {
    const level = String(skin.level || '').trim();
    if (level) counts.set(level, (counts.get(level) || 0) + 1);
  }
  const saved = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN')).map(([level]) => level);
  return [...new Set([...COMMON_LEVELS, ...saved])];
}

export function availableLevels(skins) {
  return [...new Set(skins.map(skin => String(skin.level || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
}

export function matchesLevelAndTier(skin, level, tier) {
  const levels = Array.isArray(level) ? level : level === '' ? [] : [level];
  const tiers = Array.isArray(tier) ? tier : tier === '' ? [] : [tier];
  const skinLevel = String(skin.level || '').trim();
  const matchesLevel = !levels.length || levels.some(value => value === '__missing__' ? !skinLevel : skinLevel === value);
  return matchesLevel && (!tiers.length || tiers.some(value => skin.tier === Number(value)));
}
