"""Optional maintenance tool. Run after building the blog, with fontTools and brotli installed."""
from collections import Counter
from hashlib import sha256
from html.parser import HTMLParser
import json
from pathlib import Path
from shutil import copyfile
from sys import argv
from fontTools import subset
from fontTools.ttLib import TTFont

root = Path(__file__).resolve().parents[1]
source = Path(argv[1])
dest = root / "source/fonts"
dest.mkdir(exist_ok=True)
latin = {chr(i) for i in range(32, 127)} | set("·–—…")
titles = set("艾声回响近作首页关于标签归档声像搜索分类资源全部第篇文章年月页你已离线已缓存文章开始阅读文章存档声像室切换场景音乐暂停文章目录")
prose = set()
summaries = set("分钟阅读")


class TextCollector(HTMLParser):
    def __init__(self):
        super().__init__()
        self.headings = []
        self.body = 0
        self.summary = []
        self.main = False
        self.text = set()
        self.title_chars = set()
        self.summary_chars = set()

    def handle_starttag(self, tag, attrs):
        if tag == "main":
            self.main = True
        classes = set((dict(attrs).get("class") or "").split())
        if tag in {"h1", "h2", "h3", "h4", "h5", "h6"} or classes & {"menu", "media-mark-title", "category-list-link"}:
            self.headings.append(tag)
        if tag == "div" and (self.body or "post-body" in classes):
            self.body += 1
        if classes & {"post-card-excerpt", "headline-note", "dateline"} or self.summary and tag == self.summary[-1]:
            self.summary.append(tag)

    def handle_endtag(self, tag):
        if tag == "main":
            self.main = False
        if self.headings and tag == self.headings[-1]:
            self.headings.pop()
        if self.body and tag == "div":
            self.body -= 1
        if self.summary and self.summary[-1] == tag:
            self.summary.pop()

    def handle_data(self, data):
        if self.main:
            self.text.update(data)
        if self.headings:
            titles.update(data)
            self.title_chars.update(data)
        if self.body:
            prose.update(data)
        if self.summary:
            summaries.update(data)
            self.summary_chars.update(data)


public = root / "public"
pages = list(public.rglob("*.html"))
if not pages:
    raise SystemExit("Build the blog first.")
routes = json.loads((root / ".content-backups/hexo/routes.json").read_text(encoding="utf8"))
sources = {post["route"]: (post["id"], post["source"]) for post in routes["posts"] if post.get("id")}
sources["about/index.html"] = ("about", "about/index.md")
articles = {}
nav_titles = titles | latin | set("讨论留给上下")
intro = summaries | latin
summary_freq = Counter()
for page in pages:
    collector = TextCollector()
    collector.feed(page.read_text(encoding="utf8"))
    route = page.relative_to(public).as_posix()
    if route in sources:
        key, filename = sources[route]
        raw = (root / "source" / filename).read_text(encoding="utf-8-sig")
        articles[key] = (sha256(raw.encode("utf8")).hexdigest(), collector.text)
    elif route != "media/index.html":
        nav_titles.update(collector.title_chars)
    if route not in sources:
        summary_freq.update(collector.summary_chars)
    if route == "index.html":
        intro.update(collector.summary_chars)
prose.update(titles)


def emit(original, license_file, name, chars):
    font = TTFont(source / original, recalcTimestamp=False)
    options = subset.Options()
    options.hinting = False
    options.name_IDs = ["*"]
    options.layout_features = ["kern", "liga", "locl", "ccmp"]
    chars = {ord(c) for c in chars} & font.getBestCmap().keys()
    sub = subset.Subsetter(options)
    sub.populate(unicodes=chars)
    sub.subset(font)
    # Subset fonts use new family and PostScript names, including for OFL reserved names.
    family = "Aike " + name.capitalize()
    names = {1: family, 2: "Regular", 3: family + " Regular 1.0",
             4: family + " Regular", 6: family.replace(" ", "") + "-Regular"}
    for item in list(font["name"].names):
        if item.nameID in names:
            font["name"].setName(names[item.nameID], item.nameID, item.platformID, item.platEncID, item.langID)
        elif item.nameID in (16, 17, 18, 20, 21, 22, 25):
            font["name"].names.remove(item)
    font.flavor = "woff2"
    target = dest / (name + ".woff2")
    font.save(target)
    print(name, len(chars), "glyphs,", target.stat().st_size, "bytes")
    copyfile(source / license_file, dest / (name + "-license.txt"))


def partition(name, part, chars):
    # Slice the already renamed and licensed font. Keep the original intact
    # as a fallback for new content, or if a page has changed since subsetting.
    font = TTFont(dest / (name + ".woff2"), recalcTimestamp=False)
    options = subset.Options()
    options.name_IDs = ["*"]
    options.layout_features = ["*"]
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=map(ord, chars))
    subsetter.subset(font)
    font.save(dest / (part + ".woff2"))


def reading_fonts():
    # Use a reusable core for frequently shared glyphs. A single post's rare
    # characters travel in one more file, without fragmenting Latin shaping.
    chars = {chr(k) for k in TTFont(dest / "book.woff2").getBestCmap()}
    freq = Counter(c for _, text in articles.values() for c in text)
    common = {c for c in chars if ord(c) < 0x4e00 or freq[c] * 3 >= len(articles)}
    partition("book", "book-common", common)
    manifest = {}
    for key, (digest, text) in sorted(articles.items()):
        extra = (text & chars) - common
        if not extra:
            continue
        name = "book-" + digest[:16]
        partition("book", name, extra)
        manifest[key] = {"hash": digest, "extra": "".join(sorted(extra))}
    (dest / "_reading.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf8")


def ui_fonts():
    # Keep all text on the opening menu in the preloaded files. CSS requests
    # supplementary glyphs only on the few pages which actually display them.
    faces = []
    for name, base in [("sign", nav_titles), ("deck", intro | {c for c, n in summary_freq.items() if n >= 4})]:
        chars = {chr(k) for k in TTFont(dest / (name + ".woff2")).getBestCmap()}
        partition(name, name + "-common", base & chars)
        other = chars - base
        if other:
            partition(name, name + "-extra", other)
            ranges = ",".join(f"U+{ord(c):X}" for c in sorted(other))
            faces.append(f"""@font-face {{
  font-family: "Aike {name.capitalize()}";
  src: url('/fonts/{name}-extra.woff2') format('woff2');
  font-display: swap;
  unicode-range: unquote('{ranges}');
}}""")
    (dest / "_ranges.styl").write_text("// Generated by tools/subset-fonts.py\n" + "\n".join(faces) + "\n", encoding="utf8")


emit("RussoOne-Regular.ttf", "russoone-OFL.txt", "block", latin)
emit("SpecialElite-Regular.ttf", "specialelite-LICENSE.txt", "type", set("0123456789"))
emit("ZCOOLQingKeHuangYou-Regular.ttf", "zcoolqingkehuangyou-OFL.txt", "sign", titles | latin)
emit("IBMPlexSansSC-Regular.ttf", "ibm-LICENSE.txt", "deck", summaries | latin)
emit("IBMPlexSansSC-Regular.ttf", "ibm-LICENSE.txt", "book", prose | latin)
reading_fonts()
ui_fonts()
