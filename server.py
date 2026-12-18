"""Local static server and constrained metadata fetcher for official skin pages."""

from html.parser import HTMLParser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, unquote, urljoin, urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener
import json
import os
import re
import sys
import tempfile
from site_export import build_site

ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"
STATE_FILE = DATA_DIR / "wishlist.json"
STATE_LOCK = Lock()
LEVEL_ICONS = {
    "1": "勇者", "5": "限定", "12": "史诗", "15": "传说", "19": "KPL限定",
    "24": "情人节限定", "26": "荣耀典藏", "38": "FMVP", "40": "战令限定",
}
KNOWN_COLLECTIONS = {
    # The season is stated in the official launch announcement, but may be absent from this skin page.
    "/coming/v2/skins/0625-fxjal.shtml": ("战令", "S44"),
}
KNOWN_LEVELS = {
    # The page's 129.png badge says "龙年限定" but does not encode its quality.
    "/coming/v2/skins/0209-cljbcaql.shtml": "史诗",
}
ARTWORK_HOSTS = {"game.gtimg.cn", "game-1255653016.file.myqcloud.com"}
MAX_ARTWORK_BYTES = 8_000_000


def validate_page_url(value):
    parsed = urlparse(value)
    if (parsed.scheme != "https" or parsed.hostname != "pvp.qq.com"
            or parsed.port not in (None, 443)
            or not re.fullmatch(r"/coming/v2/skins/[a-zA-Z0-9_-]+\.shtml", parsed.path)):
        raise ValueError("请使用王者荣耀官网 pvp.qq.com 的皮肤详情页链接")
    return value


def validate_artwork_url(value):
    parsed = urlparse(value)
    if (parsed.scheme != "https" or parsed.hostname not in ARTWORK_HOSTS
            or parsed.port not in (None, 443) or parsed.username or parsed.password
            or not parsed.path.startswith("/") or parsed.fragment):
        raise ValueError("封面图片地址不受支持")
    return value


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, msg, headers, newurl):
        raise ValueError("皮肤页面发生跳转，请使用最终的官网链接")


class SkinParser(HTMLParser):
    def __init__(self, page_url):
        super().__init__(convert_charrefs=True)
        self.page_url = page_url
        self.meta = {}
        self.title = ""
        self.in_title = False
        self.in_show_skin = False
        self.show_tag = None
        self.show_depth = 0
        self.show_spans = []
        self.span_depth = 0
        self.current_span = ""
        self.images = []
        self.all_images = []
        self.banner_images = []
        self.portrait_images = []
        self.banner_tag = None
        self.banner_depth = 0
        self.portrait_tag = None
        self.portrait_depth = 0
        self.text_parts = []
        self.show_text_parts = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        classes = set(attrs.get("class", "").split())
        if tag == "meta":
            key = attrs.get("property") or attrs.get("name")
            if key: self.meta[key.lower()] = attrs.get("content", "").strip()
        if tag == "title": self.in_title = True
        if attrs.get("id") == "showSkin":
            self.in_show_skin = True
            self.show_tag = tag
            self.show_depth = 1
        elif tag == self.show_tag and self.in_show_skin:
            self.show_depth += 1
        if "pageBanner" in classes:
            self.banner_tag, self.banner_depth = tag, 1
        elif self.banner_depth and tag == self.banner_tag:
            self.banner_depth += 1
        if "head-ph" in classes:
            self.portrait_tag, self.portrait_depth = tag, 1
        elif self.portrait_depth and tag == self.portrait_tag:
            self.portrait_depth += 1
        if tag == "span" and self.in_show_skin:
            self.span_depth += 1
            if self.span_depth == 1: self.current_span = ""
        if tag == "img":
            source = attrs.get("src") or attrs.get("data-src")
            if source:
                source = urljoin(self.page_url, source)
                self.all_images.append(source)
                if self.in_show_skin: self.images.append(source)
                if self.banner_depth: self.banner_images.append(source)
                if self.portrait_depth: self.portrait_images.append(source)

    def handle_endtag(self, tag):
        if tag == "title": self.in_title = False
        if tag == self.banner_tag and self.banner_depth:
            self.banner_depth -= 1
            if not self.banner_depth: self.banner_tag = None
        if tag == self.portrait_tag and self.portrait_depth:
            self.portrait_depth -= 1
            if not self.portrait_depth: self.portrait_tag = None
        if tag == "span" and self.in_show_skin and self.span_depth:
            self.span_depth -= 1
            if self.span_depth == 0:
                self.show_spans.append(self.current_span.strip())
        if tag == self.show_tag and self.in_show_skin:
            self.show_depth -= 1
            if self.show_depth == 0:
                self.in_show_skin = False
                self.show_tag = None

    def handle_data(self, data):
        if self.in_title: self.title += data
        if self.in_show_skin and self.span_depth: self.current_span += data
        if self.in_show_skin and data.strip(): self.show_text_parts.append(data.strip())
        if data.strip(): self.text_parts.append(data.strip())


def extract_skin(html, page_url):
    parser = SkinParser(page_url)
    parser.feed(html)
    title = parser.title.split(" - ")[0].strip()
    match = re.match(r"(.+?)[-—–](.+)", title)
    skin = parser.show_spans[0] if parser.show_spans else (match.group(1).strip() if match else "")
    hero = parser.show_spans[1] if len(parser.show_spans) > 1 else (match.group(2).strip() if match else "")
    if not skin or not hero:
        raise ValueError("未能识别英雄和皮肤名称，请手动填写")

    icon = next((url for url in parser.images if "/skin/icon/" in url), "")
    level_match = re.search(r"/skin/icon/(\d+)\.png", icon)
    level = LEVEL_ICONS.get(level_match.group(1), "") if level_match else ""
    if not level:
        text = " ".join(parser.text_parts[:50])
        explicit_level = re.search(r"(?:品质|品级)[：:]?\s*(荣耀典藏|珍品传说|传说|史诗|勇者|限定)", text)
        level = explicit_level.group(1) if explicit_level else KNOWN_LEVELS.get(urlparse(page_url).path, "")

    def first_art(candidates):
        return next((url for url in candidates if url.startswith("https://") and "/skin/icon/" not in url and re.search(r"\.(jpg|jpeg|png|webp)(?:\?|$)", url, re.I)), "")
    portrait = first_art([*parser.portrait_images, *parser.images])
    background = first_art([*parser.banner_images, parser.meta.get("og:image", "")])
    cover = background or portrait or first_art(parser.all_images)
    if not cover: raise ValueError("未能找到皮肤封面，请手动填写资料")
    package_patterns = (
        r"(?:所属系列|皮肤系列|系列名称|皮肤标签|联动IP)[：:]\s*[《「]?([^\s，。,；;《」》]{2,30})",
        r"(?:限定|系列)皮肤[「『]([^」』]{2,30})[」』]",
        r"王者荣耀\s*((?:\d+|[一二三四五六七八九十]+)周年限定)(?:系列)?皮肤",
        r"[《「]([^《「》」]{2,30})[》」]\s*(?:联动|系列)",
        r"王者荣耀\s*[×xX]\s*([\u4e00-\u9fffA-Za-z0-9·.]{2,30})\s*(?:联动|系列)",
        r"([\u4e00-\u9fffA-Za-z0-9·]{2,30})\s*[「『][^」』]{1,20}[」』]\s*(?:平行世界)?\s*系列(?:新)?皮肤",
        r"([\u4e00-\u9fffA-Za-z0-9·]{2,30})系列皮肤",
    )
    package = ""
    package_sources = (
        " ".join(parser.show_text_parts[:30]),
        parser.meta.get("description", ""),
        parser.meta.get("keywords", ""),
        " ".join(parser.text_parts[:120]),
    )
    for source in package_sources:
        for pattern in package_patterns:
            found = re.search(pattern, source)
            if found:
                package = found.group(1).strip()
                break
        if package: break
    season = next((match for source in package_sources[:3] if (match := re.search(r"(?i)(?<![A-Za-z0-9])S\s*([1-9]\d{0,2})\s*(?:赛季)?\s*战令", source))), None)
    if season:
        package, subgroup = "战令", f"S{int(season.group(1))}"
    else:
        package, subgroup = KNOWN_COLLECTIONS.get(urlparse(page_url).path, (package, ""))
    anniversary = re.fullmatch(r"[一二三四五六七八九十\d]+周年限定", package)
    if anniversary:
        package, subgroup = "周年限定", anniversary.group()
    collections = []
    if package: collections.append({"package": package, "subgroup": subgroup})
    for source in package_sources[:3]:
        for match in re.finditer(r"王者荣耀\s*[×xX]\s*([A-Za-z0-9.·\u4e00-\u9fff]{2,40})", source):
            partner = re.sub(r"(?:联动)?(?:限定)?皮肤$|联动$", "", match.group(1)).strip()
            if partner and partner != "王者荣耀":
                collection = {"package": partner, "subgroup": ""}
                if collection not in collections: collections.append(collection)
    if collections:
        package, subgroup = collections[0]["package"], collections[0]["subgroup"]
    return {"hero": hero, "skin": skin, "level": level, "package": package, "subgroup": subgroup, "collections": collections, "cover": cover, "coverPortrait": portrait, "coverBackground": background, "url": page_url}


def read_state():
    if not STATE_FILE.exists():
        return {"revision": 0, "skins": [], "drafts": {}}
    with STATE_FILE.open("r", encoding="utf-8") as source:
        return json.load(source)


def save_state(payload):
    if (not isinstance(payload, dict) or not isinstance(payload.get("skins"), list)
            or not isinstance(payload.get("drafts"), dict)
            or len(payload["skins"]) > 5000 or len(payload["drafts"]) > 5000
            or not isinstance(payload.get("revision"), int)):
        raise ValueError("保存的数据格式不正确")
    with STATE_LOCK:
        current = read_state()
        if payload["revision"] <= current["revision"]:
            raise ValueError("数据版本已更新，请刷新页面后再试")
        # Older open tabs may omit the newer artwork fields when saving an edit.
        previous_skins = {skin["id"]: skin for skin in current["skins"] if isinstance(skin, dict) and isinstance(skin.get("id"), str)}
        for skin in payload["skins"]:
            if not isinstance(skin, dict):
                continue
            previous = previous_skins.get(skin.get("id"), {}) if isinstance(skin.get("id"), str) else {}
            for field in ("coverPortrait", "coverBackground", "lanes"):
                if field not in skin and field in previous:
                    skin[field] = previous[field]
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        temporary = None
        try:
            with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=DATA_DIR, delete=False) as output:
                temporary = Path(output.name)
                json.dump(payload, output, ensure_ascii=False, indent=2)
                output.flush()
                os.fsync(output.fileno())
            os.replace(temporary, STATE_FILE)
        finally:
            if temporary and temporary.exists(): temporary.unlink()
    return {"revision": payload["revision"]}


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_GET(self):
        path = unquote(urlparse(self.path).path)
        if path.startswith("/data/"):
            return self.send_error(404)
        if path == "/api/state":
            return self.send_json(read_state())
        if path == "/api/export-site":
            try:
                html = build_site(read_state()["skins"])
            except (OSError, ValueError) as error:
                return self.send_json({"error": f"导出失败：{error}"}, 500)
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Disposition", 'attachment; filename="hok-skin-wishlist.html"')
            self.send_header("Content-Length", str(len(html)))
            self.end_headers()
            self.wfile.write(html)
            return
        if path == "/api/artwork":
            try:
                query = parse_qs(urlparse(self.path).query)
                artwork_url = validate_artwork_url(query.get("url", [""])[0])
                request = Request(artwork_url, headers={"User-Agent": "Mozilla/5.0", "Referer": "https://pvp.qq.com/"})
                with build_opener(NoRedirect()).open(request, timeout=15) as response:
                    content_type = response.headers.get_content_type()
                    if content_type not in ("image/jpeg", "image/png", "image/webp", "image/gif"):
                        raise ValueError("封面地址没有返回图片")
                    data = response.read(MAX_ARTWORK_BYTES + 1)
                    if len(data) > MAX_ARTWORK_BYTES:
                        raise ValueError("封面图片过大")
                self.send_response(200)
                self.send_header("Content-Type", content_type)
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", "private, max-age=3600")
                self.send_header("X-Content-Type-Options", "nosniff")
                self.end_headers()
                self.wfile.write(data)
            except (ValueError, HTTPError, URLError, TimeoutError) as error:
                self.send_json({"error": str(error)}, 400)
            return
        if path != "/api/skin":
            return super().do_GET()
        try:
            query = parse_qs(urlparse(self.path).query)
            page_url = validate_page_url(query.get("url", [""])[0])
            request = Request(page_url, headers={"User-Agent": "Mozilla/5.0 (compatible; SkinWishlist/1.0)", "Accept": "text/html"})
            with build_opener(NoRedirect()).open(request, timeout=12) as response:
                data = response.read(2_000_001)
                if len(data) > 2_000_000: raise ValueError("页面太大，无法读取")
                declared = re.search(rb"charset\s*=\s*['\"]?([a-zA-Z0-9_-]+)", data[:4096], re.I)
                charset = response.headers.get_content_charset() or (declared.group(1).decode("ascii") if declared else None)
                if charset:
                    html = data.decode(charset, errors="replace")
                else:
                    try: html = data.decode("utf-8")
                    except UnicodeDecodeError: html = data.decode("gb18030", errors="replace")
            payload = extract_skin(html, page_url)
            status = 200
        except (ValueError, HTTPError, URLError, TimeoutError, LookupError) as error:
            payload, status = {"error": str(error)}, 400
        self.send_json(payload, status)

    def do_PUT(self):
        if urlparse(self.path).path != "/api/state":
            return self.send_json({"error": "未知的 API 路径"}, 404)
        origin = self.headers.get("Origin")
        if origin and urlparse(origin).hostname not in ("127.0.0.1", "localhost"):
            return self.send_json({"error": "只接受本机页面的保存请求"}, 403)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if size <= 0 or size > 5_000_000:
                raise ValueError("数据大小超出限制")
            payload = json.loads(self.rfile.read(size))
            result = save_state(payload)
            self.send_json(result)
        except (ValueError, json.JSONDecodeError) as error:
            self.send_json({"error": str(error)}, 400)

    def do_POST(self):
        self.do_PUT()

    def send_json(self, payload, status=200):
        encoded = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 5173
    print(f"心愿皮肤册运行在 http://localhost:{port}")
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
