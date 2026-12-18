"""Build a compact, single-file, read-only copy of the wishlist."""

from pathlib import Path
import json
import re

ROOT = Path(__file__).resolve().parent


def build_site(skins):
    """Inline the viewer code and data while keeping cover images as online URLs."""
    template = (ROOT / "static-viewer.html").read_text(encoding="utf-8")
    style = (ROOT / "styles.css").read_text(encoding="utf-8")
    grouping = (ROOT / "grouping.js").read_text(encoding="utf-8")
    levels = (ROOT / "levels.js").read_text(encoding="utf-8")
    artwork = (ROOT / "cover-art.js").read_text(encoding="utf-8")
    shortcuts = (ROOT / "group-shortcuts.js").read_text(encoding="utf-8")
    multi_filter = (ROOT / "multi-filter.js").read_text(encoding="utf-8")
    statistics = (ROOT / "statistics.js").read_text(encoding="utf-8")
    statistics = re.sub(r"^import .* from './grouping.js';\n", "", statistics, flags=re.MULTILINE)
    script = re.sub(r"\bexport (?=(?:function|const)\b)", "", grouping + "\n" + levels + "\n" + artwork + "\n" + shortcuts + "\n" + multi_filter + "\n" + statistics)
    script += "\n" + (ROOT / "static-viewer.js").read_text(encoding="utf-8")
    data = json.dumps({"skins": skins}, ensure_ascii=False, separators=(",", ":"))
    # User-entered text must not close the JSON script element.
    data = data.replace("<", "\\u003c").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
    html = template.replace("__INLINE_STYLE__", style).replace("__INLINE_SCRIPT__", script).replace("__INLINE_DATA__", data)
    return html.encode("utf-8")
