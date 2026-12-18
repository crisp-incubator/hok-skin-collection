import test from 'node:test';
import assert from 'node:assert/strict';
import { extractSkin, validateArtworkUrl, validatePageUrl } from '../src/server/skin-parser.js';

const page = (html, name = 'test') => extractSkin(html, `https://pvp.qq.com/coming/v2/skins/${name}.shtml`);

test('official page validation accepts only the skin detail route', () => {
  assert.equal(validatePageUrl('https://pvp.qq.com/coming/v2/skins/141-5.shtml'), 'https://pvp.qq.com/coming/v2/skins/141-5.shtml');
  for (const url of ['https://example.com/coming/v2/skins/141-5.shtml', 'http://pvp.qq.com/coming/v2/skins/test.shtml',
    'https://pvp.qq.com.evil.test/coming/v2/skins/test.shtml']) assert.throws(() => validatePageUrl(url));
  assert.equal(validateArtworkUrl('https://game.gtimg.cn/cover.jpg'), 'https://game.gtimg.cn/cover.jpg');
  assert.equal(validateArtworkUrl('https://game-1255653016.file.myqcloud.com/icon.png'), 'https://game-1255653016.file.myqcloud.com/icon.png');
  assert.throws(() => validateArtworkUrl('https://example.com/cover.jpg'));
});

test('extracts names and official level icon', () => {
  const result = page(`<title>仲夏夜之梦-貂蝉 - 王者荣耀</title><div id="showSkin"><div>
    <img src="//game.gtimg.cn/images/yxzj/coming/v2/skins/image/cover.jpg">
    <img src="//game.gtimg.cn/images/yxzj/ingame/skin/icon/15.png">
    <span>仲夏夜之梦</span><span>貂蝉</span></div></div>`);
  assert.equal(result.hero, '貂蝉');
  assert.equal(result.skin, '仲夏夜之梦');
  assert.equal(result.level, '传说');
  assert.equal(result.cover, 'https://game.gtimg.cn/images/yxzj/coming/v2/skins/image/cover.jpg');
});

test('prefers the wide banner while retaining portrait artwork', () => {
  const result = page(`<title>琥珀纪元·伽罗 - 王者荣耀爆料站</title>
    <section class="pageBanner"><img src="//game.gtimg.cn/banner.jpg"></section>
    <section id="showSkin"><div class="head-ph"><img src="//game.gtimg.cn/portrait.jpg"></div>
    <span>琥珀纪元</span><span>伽罗</span></section>`);
  assert.equal(result.cover, 'https://game.gtimg.cn/banner.jpg');
  assert.equal(result.coverBackground, 'https://game.gtimg.cn/banner.jpg');
  assert.equal(result.coverPortrait, 'https://game.gtimg.cn/portrait.jpg');
});

test('uses a known level exception without reading story text as quality', () => {
  const html = `<title>乘龙·聚「宝船」-安琪拉 - 王者荣耀</title><section id="showSkin">
    <img src="https://game.gtimg.cn/cover.jpg"><span>乘龙·聚「宝船」</span><span>安琪拉</span>
    <p>龙年限定皮肤「龙祐千载」。传说高天之上有一条龙。</p></section>`;
  const result = page(html, '0209-cljbcaql');
  assert.equal(result.level, '史诗');
  assert.equal(result.package, '龙祐千载');
  assert.equal(page(html).level, '');
});

test('extracts collaboration brands and series with qualifiers', () => {
  const duck = page(`<title>鸭鸭历险记-刘禅 - 王者荣耀</title><div id="showSkin"><img src="https://game.gtimg.cn/cover.jpg">
    <span>鸭鸭历险记</span><span>刘禅</span><p>王者荣耀×B.Duck小黄鸭联动皮肤</p></div>`);
  assert.equal(duck.package, 'B.Duck小黄鸭');
  const chapter = page(`<title>沧流箭-伽罗 - 王者荣耀</title><div id="showSkin"><img src="https://game.gtimg.cn/cover.jpg">
    <span>沧流箭</span><span>伽罗</span><p>墨染江湖「第二回」平行世界系列新皮肤</p></div>`);
  assert.equal(chapter.package, '墨染江湖');
});

test('extracts anniversary and museum as separate collections', () => {
  const result = page(`<title>巫礼祀神-少司缘 - 王者荣耀</title><div id="showSkin"><img src="https://game.gtimg.cn/cover.jpg">
    <span>巫礼祀神</span><span>少司缘</span><p>王者荣耀十周年限定皮肤，王者荣耀x三星堆博物馆。</p></div>`);
  assert.deepEqual(result.collections, [
    { package: '周年限定', subgroup: '十周年限定' },
    { package: '三星堆博物馆', subgroup: '' }
  ]);
});

test('extracts season pass from text or known page URL', () => {
  const markup = description => `<title>繁夏笺-艾琳 - 王者荣耀</title><div id="showSkin"><img src="https://game.gtimg.cn/cover.jpg">
    <span>繁夏笺</span><span>艾琳</span><p>${description}</p></div>`;
  assert.deepEqual(page(markup('S44赛季战令进阶版皮肤')).collections, [{ package: '战令', subgroup: 'S44' }]);
  assert.deepEqual(page(markup('春夏主题皮肤'), '0625-fxjal').collections, [{ package: '战令', subgroup: 'S44' }]);
});
