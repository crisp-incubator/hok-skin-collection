const LEVEL_ICONS = {
  '1': '勇者', '5': '限定', '12': '史诗', '15': '传说', '19': 'KPL限定',
  '24': '情人节限定', '26': '荣耀典藏', '38': 'FMVP', '40': '战令限定'
};

const KNOWN_COLLECTIONS = new Map([
  ['/coming/v2/skins/0625-fxjal.shtml', ['战令', 'S44']]
]);
const KNOWN_LEVELS = new Map([
  ['/coming/v2/skins/0209-cljbcaql.shtml', '史诗']
]);
const ARTWORK_HOSTS = new Set(['game.gtimg.cn', 'game-1255653016.file.myqcloud.com']);

export function validatePageUrl(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error('请使用王者荣耀官网 pvp.qq.com 的皮肤详情页链接'); }
  if (url.protocol !== 'https:' || url.hostname !== 'pvp.qq.com' || url.port || url.username || url.password
      || !/^\/coming\/v2\/skins\/[a-zA-Z0-9_-]+\.shtml$/.test(url.pathname)) {
    throw new Error('请使用王者荣耀官网 pvp.qq.com 的皮肤详情页链接');
  }
  return url.href;
}

export function validateArtworkUrl(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error('封面图片地址不受支持'); }
  if (url.protocol !== 'https:' || !ARTWORK_HOSTS.has(url.hostname) || url.port || url.username || url.password || url.hash) {
    throw new Error('封面图片地址不受支持');
  }
  return url.href;
}

function decodeEntities(value) {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return value.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);?/gi, (whole, entity) => {
    if (entity[0] === '#') {
      const code = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return named[entity.toLowerCase()] ?? whole;
  });
}

function* htmlTokens(html) {
  let position = 0;
  while (position < html.length) {
    if (html[position] !== '<') {
      const next = html.indexOf('<', position);
      const end = next < 0 ? html.length : next;
      yield { text: html.slice(position, end) };
      position = end;
      continue;
    }
    if (html.startsWith('<!--', position)) {
      const end = html.indexOf('-->', position + 4);
      position = end < 0 ? html.length : end + 3;
      continue;
    }
    let end = position + 1;
    let quote = '';
    for (; end < html.length; end++) {
      const character = html[end];
      if (quote) { if (character === quote) quote = ''; }
      else if (character === '"' || character === "'") quote = character;
      else if (character === '>') break;
    }
    if (end >= html.length) break;
    yield { tag: html.slice(position + 1, end) };
    position = end + 1;
  }
}

function attributes(raw) {
  const result = {};
  for (const match of raw.matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
    result[match[1].toLowerCase()] = decodeEntities(match[2] ?? match[3] ?? match[4] ?? '');
  }
  return result;
}

function parsePage(html, pageUrl) {
  const page = {
    meta: {}, title: '', spans: [], images: [], allImages: [], bannerImages: [], portraitImages: [],
    textParts: [], showTextParts: []
  };
  const stack = [];
  const has = predicate => stack.some(predicate);
  let spanDepth = 0;
  let spanText = '';
  for (const token of htmlTokens(html)) {
    if (token.text !== undefined) {
      if (has(entry => entry.tag === 'script' || entry.tag === 'style')) continue;
      const value = decodeEntities(token.text);
      const trimmed = value.trim();
      if (has(entry => entry.tag === 'title')) page.title += value;
      if (has(entry => entry.id === 'showSkin') && spanDepth) spanText += value;
      if (trimmed) {
        page.textParts.push(trimmed);
        if (has(entry => entry.id === 'showSkin')) page.showTextParts.push(trimmed);
      }
      continue;
    }
    const raw = token.tag.trim();
    if (!raw || /^[!?]/.test(raw)) continue;
    const closing = raw.startsWith('/');
    const match = /^\/?([a-zA-Z][\w:-]*)/.exec(raw);
    if (!match) continue;
    const tag = match[1].toLowerCase();
    if (has(entry => entry.tag === 'script' || entry.tag === 'style') && !(closing && (tag === 'script' || tag === 'style'))) continue;
    if (closing) {
      if (tag === 'span' && has(entry => entry.id === 'showSkin') && spanDepth) {
        spanDepth--;
        if (!spanDepth) page.spans.push(spanText.trim());
      }
      const index = stack.findLastIndex(entry => entry.tag === tag);
      if (index >= 0) stack.length = index;
      continue;
    }
    const attrs = attributes(raw.slice(match[0].length));
    const classes = new Set((attrs.class || '').split(/\s+/));
    if (tag === 'meta') {
      const key = attrs.property || attrs.name;
      if (key) page.meta[key.toLowerCase()] = (attrs.content || '').trim();
    }
    if (tag === 'img') {
      const source = attrs.src || attrs['data-src'];
      if (source) {
        let resolved = '';
        try { resolved = new URL(source, pageUrl).href; } catch { /* Ignore malformed image URLs. */ }
        if (resolved) {
          page.allImages.push(resolved);
          if (has(entry => entry.id === 'showSkin')) page.images.push(resolved);
          if (has(entry => entry.classes.has('pageBanner'))) page.bannerImages.push(resolved);
          if (has(entry => entry.classes.has('head-ph'))) page.portraitImages.push(resolved);
        }
      }
    }
    if (tag === 'span' && has(entry => entry.id === 'showSkin')) {
      spanDepth++;
      if (spanDepth === 1) spanText = '';
    }
    if (!/^(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/.test(tag) && !raw.endsWith('/')) {
      stack.push({ tag, id: attrs.id || '', classes });
    }
  }
  return page;
}

export function extractSkin(html, pageUrl) {
  const page = parsePage(html, pageUrl);
  const title = page.title.split(' - ')[0].trim();
  const titleMatch = /^(.+?)[-—–](.+)$/.exec(title);
  const skin = (page.spans[0] || titleMatch?.[1] || '').trim();
  const hero = (page.spans[1] || titleMatch?.[2] || '').trim();
  if (!skin || !hero) throw new Error('未能识别英雄和皮肤名称，请手动填写');

  const levelIcon = page.images.find(url => url.includes('/skin/icon/')) || '';
  const iconCode = /\/skin\/icon\/(\d+)\.png/.exec(levelIcon)?.[1];
  let level = LEVEL_ICONS[iconCode] || '';
  if (!level) {
    const text = page.textParts.slice(0, 50).join(' ');
    level = /(?:品质|品级)[：:]?\s*(荣耀典藏|珍品传说|传说|史诗|勇者|限定)/.exec(text)?.[1]
      || KNOWN_LEVELS.get(new URL(pageUrl).pathname) || '';
  }

  const firstArt = candidates => candidates.find(url => url.startsWith('https://') && !url.includes('/skin/icon/')
    && /\.(?:jpg|jpeg|png|webp)(?:\?|$)/i.test(url)) || '';
  const portrait = firstArt([...page.portraitImages, ...page.images]);
  const background = firstArt([...page.bannerImages, page.meta['og:image'] || '']);
  const cover = background || portrait || firstArt(page.allImages);
  if (!cover) throw new Error('未能找到皮肤封面，请手动填写资料');

  const packagePatterns = [
    /(?:所属系列|皮肤系列|系列名称|皮肤标签|联动IP)[：:]\s*[《「]?([^\s，。,；;《」》]{2,30})/,
    /(?:限定|系列)皮肤[「『]([^」』]{2,30})[」』]/,
    /王者荣耀\s*((?:\d+|[一二三四五六七八九十]+)周年限定)(?:系列)?皮肤/,
    /[《「]([^《「》」]{2,30})[》」]\s*(?:联动|系列)/,
    /王者荣耀\s*[×xX]\s*([\u4e00-\u9fffA-Za-z0-9·.]{2,30})\s*(?:联动|系列)/,
    /([\u4e00-\u9fffA-Za-z0-9·]{2,30})\s*[「『][^」』]{1,20}[」』]\s*(?:平行世界)?\s*系列(?:新)?皮肤/,
    /([\u4e00-\u9fffA-Za-z0-9·]{2,30})系列皮肤/
  ];
  const sources = [page.showTextParts.slice(0, 30).join(' '), page.meta.description || '', page.meta.keywords || '', page.textParts.slice(0, 120).join(' ')];
  let packageName = '';
  for (const source of sources) {
    for (const pattern of packagePatterns) {
      const found = pattern.exec(source);
      if (found) { packageName = found[1].trim(); break; }
    }
    if (packageName) break;
  }
  let subgroup = '';
  const season = sources.slice(0, 3).map(source => /(?<![A-Za-z0-9])S\s*([1-9]\d{0,2})\s*(?:赛季)?\s*战令/i.exec(source)).find(Boolean);
  if (season) { packageName = '战令'; subgroup = `S${Number(season[1])}`; }
  else if (KNOWN_COLLECTIONS.has(new URL(pageUrl).pathname)) [packageName, subgroup] = KNOWN_COLLECTIONS.get(new URL(pageUrl).pathname);
  if (/^[一二三四五六七八九十\d]+周年限定$/.test(packageName)) {
    subgroup = packageName;
    packageName = '周年限定';
  }
  const collections = [];
  if (packageName) collections.push({ package: packageName, subgroup });
  for (const source of sources.slice(0, 3)) {
    for (const match of source.matchAll(/王者荣耀\s*[×xX]\s*([A-Za-z0-9.·\u4e00-\u9fff]{2,40})/g)) {
      const partner = match[1].replace(/(?:联动)?(?:限定)?皮肤$|联动$/, '').trim();
      if (partner && partner !== '王者荣耀' && !collections.some(entry => entry.package === partner && !entry.subgroup)) {
        collections.push({ package: partner, subgroup: '' });
      }
    }
  }
  if (collections.length) ({ package: packageName, subgroup } = collections[0]);
  return { hero, skin, level, package: packageName, subgroup, collections, cover,
    coverPortrait: portrait, coverBackground: background, url: pageUrl };
}
