import sys
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import tempfile
import server
from server import extract_skin, validate_page_url, validate_artwork_url


class SkinParserTests(unittest.TestCase):
    def test_extracts_official_page_fields(self):
        page = '''<html><head><title>仲夏夜之梦-貂蝉 - 王者荣耀</title></head>
        <body><div id="showSkin"><div>
        <img src="//game.gtimg.cn/images/yxzj/coming/v2/skins/image/cover.jpg">
        <img src="//game.gtimg.cn/images/yxzj/ingame/skin/icon/15.png">
        <div><span>仲夏夜之梦</span><span>貂蝉</span></div>
        </div></div></body></html>'''
        result = extract_skin(page, "https://pvp.qq.com/coming/v2/skins/141-5.shtml")
        self.assertEqual(result["hero"], "貂蝉")
        self.assertEqual(result["skin"], "仲夏夜之梦")
        self.assertEqual(result["level"], "传说")
        self.assertEqual(result["cover"], "https://game.gtimg.cn/images/yxzj/coming/v2/skins/image/cover.jpg")

    def test_extracts_skin_from_section_container(self):
        page = '''<html><head><title>乘龙·聚「宝船」·安琪拉 - 王者荣耀爆料站</title></head>
        <body><section id="showSkin" class="head-title skin-head"><div class="wrap">
        <div class="head-ph"><img src="//game.gtimg.cn/images/yxzj/coming/v2/skins/image/cover.jpg"></div>
        <img class="head-grade" src="//game.gtimg.cn/images/yxzj/ingame/skin/icon/129.png">
        <div class="head-name"><span>乘龙·聚「宝船」</span><span class="head-hero-name">安琪拉</span></div>
        </div></section><section><span>其他内容</span></section>
        <section>这就是王者荣耀龙年限定系列皮肤的设计原点。龙年限定皮肤「龙祐千载」。
        角色介绍：传说高天之上，巨龙飞驰千年。</section></body></html>'''
        result = extract_skin(page, "https://pvp.qq.com/coming/v2/skins/0209-cljbcaql.shtml")
        self.assertEqual(result["hero"], "安琪拉")
        self.assertEqual(result["skin"], "乘龙·聚「宝船」")
        self.assertEqual(result["cover"], "https://game.gtimg.cn/images/yxzj/coming/v2/skins/image/cover.jpg")
        self.assertEqual(result["level"], "史诗")
        self.assertEqual(result["package"], "龙祐千载")

    def test_prefers_large_banner_and_keeps_small_portrait(self):
        page = '''<html><head><title>琥珀纪元·伽罗 - 王者荣耀爆料站</title></head><body>
        <section class="pageBanner"><div class="banner"><img src="//game.gtimg.cn/banner.jpg"></div></section>
        <section id="showSkin"><div class="wrap"><div class="head-ph"><img src="//game.gtimg.cn/portrait.jpg"></div>
        <span>琥珀纪元</span><span>伽罗</span></div></section></body></html>'''
        result = extract_skin(page, "https://pvp.qq.com/coming/v2/skins/0126-hpjyjl.shtml")
        self.assertEqual(result["cover"], "https://game.gtimg.cn/banner.jpg")
        self.assertEqual(result["coverBackground"], "https://game.gtimg.cn/banner.jpg")
        self.assertEqual(result["coverPortrait"], "https://game.gtimg.cn/portrait.jpg")

    def test_does_not_use_story_text_as_skin_quality(self):
        page = '''<title>测试皮肤-测试英雄 - 王者荣耀</title><section id="showSkin">
        <img src="https://game.gtimg.cn/cover.jpg"><span>测试皮肤</span><span>测试英雄</span>
        <p>传说高天之上有一条龙。</p></section>'''
        result = extract_skin(page, "https://pvp.qq.com/coming/v2/skins/test.shtml")
        self.assertEqual(result["level"], "")

    def test_rejects_non_official_url(self):
        with self.assertRaises(ValueError):
            validate_page_url("https://example.com/coming/v2/skins/141-5.shtml")

    def test_artwork_proxy_accepts_only_official_image_hosts(self):
        self.assertEqual(validate_artwork_url("https://game.gtimg.cn/cover.jpg"), "https://game.gtimg.cn/cover.jpg")
        self.assertEqual(validate_artwork_url("https://game-1255653016.file.myqcloud.com/icon.png"),
                         "https://game-1255653016.file.myqcloud.com/icon.png")
        for url in ("http://game.gtimg.cn/cover.jpg", "https://example.com/cover.jpg",
                    "https://game.gtimg.cn.evil.test/cover.jpg"):
            with self.assertRaises(ValueError):
                validate_artwork_url(url)

    def test_extracts_package_when_official_page_names_it(self):
        page = '''<html><head><title>涂山容容-公孙离 - 王者荣耀</title>
        <meta name="description" content="王者荣耀×狐妖小红娘联动皮肤"></head>
        <body><div id="showSkin"><div><img src="https://game.gtimg.cn/cover.jpg">
        <div><span>涂山容容</span><span>公孙离</span></div></div></div></body></html>'''
        result = extract_skin(page, "https://pvp.qq.com/coming/v2/skins/test.shtml")
        self.assertEqual(result["package"], "狐妖小红娘")

    def test_extracts_collaboration_name_with_brand_punctuation(self):
        page = '''<html><head><title>鸭鸭历险记-刘禅 - 王者荣耀爆料站</title></head>
        <body><div id="showSkin"><div><img src="https://game.gtimg.cn/cover.jpg">
        <div><span>鸭鸭历险记</span><span>刘禅</span></div>
        <p>王者荣耀×B.Duck小黄鸭联动皮肤</p>
        </div></div></body></html>'''
        result = extract_skin(page, "https://pvp.qq.com/coming/v2/skins/0401-yylxjls.shtml")
        self.assertEqual(result["package"], "B.Duck小黄鸭")

    def test_extracts_series_with_chapter_and_world_qualifiers(self):
        page = '''<html><head><title>沧流箭-伽罗 - 王者荣耀爆料站</title></head>
        <body><div id="showSkin"><div><img src="https://game.gtimg.cn/cover.jpg">
        <div><span>沧流箭</span><span>伽罗</span></div>
        <p>墨染江湖「第二回」平行世界系列新皮肤 、伽罗首款珍品传说皮肤</p>
        </div></div></body></html>'''
        result = extract_skin(page, "https://pvp.qq.com/coming/v2/skins/0215-cljjl.shtml")
        self.assertEqual(result["package"], "墨染江湖")

    def test_extracts_anniversary_package_from_intro(self):
        page = '''<html><head><title>巫礼祀神-少司缘 - 王者荣耀爆料站</title></head>
        <body><div id="showSkin"><div><img src="https://game.gtimg.cn/cover.jpg">
        <div><span>巫礼祀神</span><span>少司缘</span></div>
        <p>王者荣耀十周年限定皮肤，王者荣耀x三星堆博物馆，青铜现王者，一眼见古今。</p>
        </div></div></body></html>'''
        result = extract_skin(page, "https://pvp.qq.com/coming/v2/skins/1025-wlssssy.shtml")
        self.assertEqual(result["collections"], [
            {"package": "周年限定", "subgroup": "十周年限定"},
            {"package": "三星堆博物馆", "subgroup": ""},
        ])

    def test_extracts_season_pass_parent_and_subgroup(self):
        page = '''<html><head><title>繁夏笺-艾琳 - 王者荣耀爆料站</title></head>
        <body><div id="showSkin"><div><img src="https://game.gtimg.cn/cover.jpg">
        <div><span>繁夏笺</span><span>艾琳</span></div><p>S44赛季战令进阶版皮肤</p>
        </div></div></body></html>'''
        result = extract_skin(page, "https://pvp.qq.com/coming/v2/skins/0625-fxjal.shtml")
        self.assertEqual((result["package"], result["subgroup"]), ("战令", "S44"))

    def test_known_season_pass_url_fills_missing_page_label(self):
        page = '''<html><head><title>繁夏笺-艾琳 - 王者荣耀爆料站</title></head>
        <body><div id="showSkin"><div><img src="https://game.gtimg.cn/cover.jpg">
        <div><span>繁夏笺</span><span>艾琳</span></div><p>春夏主题皮肤</p>
        </div></div></body></html>'''
        result = extract_skin(page, "https://pvp.qq.com/coming/v2/skins/0625-fxjal.shtml?ADTAG=pvp.skin.syzxpf")
        self.assertEqual((result["package"], result["subgroup"]), ("战令", "S44"))

    def test_state_is_written_to_file_and_rejects_stale_revision(self):
        with tempfile.TemporaryDirectory() as directory:
            old_dir, old_file = server.DATA_DIR, server.STATE_FILE
            try:
                server.DATA_DIR = Path(directory)
                server.STATE_FILE = Path(directory) / "wishlist.json"
                payload = {"revision": 1, "skins": [{"hero": "测试"}], "drafts": {"new": {"skin": "草稿"}}}
                server.save_state(payload)
                self.assertEqual(server.read_state(), payload)
                with self.assertRaises(ValueError):
                    server.save_state(payload)
            finally:
                server.DATA_DIR, server.STATE_FILE = old_dir, old_file

    def test_old_tab_save_keeps_existing_artwork_fields(self):
        with tempfile.TemporaryDirectory() as directory:
            old_dir, old_file = server.DATA_DIR, server.STATE_FILE
            try:
                server.DATA_DIR = Path(directory)
                server.STATE_FILE = Path(directory) / "wishlist.json"
                skin = {"id": "one", "cover": "https://game.gtimg.cn/banner.jpg",
                        "coverBackground": "https://game.gtimg.cn/banner.jpg",
                        "coverPortrait": "https://game.gtimg.cn/portrait.jpg", "lanes": ["中路"]}
                server.save_state({"revision": 1, "skins": [skin], "drafts": {}})
                server.save_state({"revision": 2, "skins": [{"id": "one", "cover": skin["cover"]}], "drafts": {}})
                saved = server.read_state()["skins"][0]
                self.assertEqual(saved["coverBackground"], skin["coverBackground"])
                self.assertEqual(saved["coverPortrait"], skin["coverPortrait"])
                self.assertEqual(saved["lanes"], skin["lanes"])
            finally:
                server.DATA_DIR, server.STATE_FILE = old_dir, old_file


if __name__ == "__main__":
    unittest.main()
