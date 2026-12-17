from html.parser import HTMLParser
from pathlib import Path
import json
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from site_export import build_site


class ExportParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.data = ""
        self.in_data = False
        self.external_assets = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "script" and attrs.get("id") == "wishlist-data":
            self.in_data = True
        if tag in ("script", "link", "img") and (attrs.get("src") or attrs.get("href")):
            self.external_assets.append(tag)

    def handle_endtag(self, tag):
        if tag == "script":
            self.in_data = False

    def handle_data(self, data):
        if self.in_data:
            self.data += data


class SiteExportTests(unittest.TestCase):
    def test_exports_read_only_single_file_with_online_artwork_and_safe_notes(self):
        skin = {
            "id": "1", "hero": "安琪拉", "skin": "乘龙·聚「宝船」", "tier": 0,
            "level": "史诗", "status": "wishlist", "notes": "</script><img src=x>",
            "package": "龙祐千载", "subgroup": "", "collections": [{"package": "龙祐千载", "subgroup": ""}],
            "lanes": ["中路"], "cover": "https://game.gtimg.cn/banner.jpg",
            "coverBackground": "https://game.gtimg.cn/banner.jpg",
            "coverPortrait": "https://game.gtimg.cn/portrait.jpg",
            "url": "https://pvp.qq.com/coming/v2/skins/test.shtml", "createdAt": 1,
        }
        html = build_site([skin])
        parser = ExportParser()
        parser.feed(html.decode("utf-8"))
        exported = json.loads(parser.data)["skins"][0]
        self.assertEqual(exported, skin)
        self.assertEqual(parser.external_assets, [])
        self.assertNotIn(b"data:image/", html)
        self.assertNotIn(b'id="skin-form"', html)
        for element_id in ("package-list", "hero-list", "package-shortcuts", "hero-shortcuts", "lane-shortcuts", "statistics-content"):
            self.assertIn(f'id="{element_id}"'.encode(), html)
        self.assertNotIn(b'id="lanes-view"', html)
        self.assertIn(b"function buildStatistics(skins)", html)

    def test_large_wishlist_export_stays_small(self):
        skins = [{"id": str(i), "hero": "伽罗", "skin": f"皮肤{i}",
                  "cover": f"https://game.gtimg.cn/images/{i}.jpg",
                  "coverBackground": f"https://game.gtimg.cn/images/{i}.jpg",
                  "coverPortrait": f"https://game.gtimg.cn/icons/{i}.jpg"}
                 for i in range(300)]
        self.assertLess(len(build_site(skins)), 500_000)


if __name__ == "__main__":
    unittest.main()
