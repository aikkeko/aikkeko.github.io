"""Optional maintenance tool. Run after building the blog, with fontTools and brotli installed."""
from html.parser import HTMLParser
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
titles = set("艾声回响近作首页关于标签归档声像搜索分类资源全部第篇文章年月页你已离线已缓存文章")
prose = set()


class TextCollector(HTMLParser):
    def __init__(self):
        super().__init__()
        self.headings = []
        self.body = 0

    def handle_starttag(self, tag, attrs):
        classes = set((dict(attrs).get("class") or "").split())
        if tag in {"h1", "h2", "h3", "h4", "h5", "h6"} or "menu" in classes:
            self.headings.append(tag)
        if tag == "div" and (self.body or "post-body" in classes):
            self.body += 1

    def handle_endtag(self, tag):
        if self.headings and tag == self.headings[-1]:
            self.headings.pop()
        if self.body and tag == "div":
            self.body -= 1

    def handle_data(self, data):
        if self.headings:
            titles.update(data)
        if self.body:
            prose.update(data)


pages = list((root / "public").rglob("*.html"))
if not pages:
    raise SystemExit("Build the blog first.")
for page in pages:
    TextCollector().feed(page.read_text(encoding="utf8"))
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


emit("RussoOne-Regular.ttf", "russoone-OFL.txt", "block", latin)
emit("SpecialElite-Regular.ttf", "specialelite-LICENSE.txt", "type", latin)
emit("ZCOOLQingKeHuangYou-Regular.ttf", "zcoolqingkehuangyou-OFL.txt", "sign", titles - latin)
emit("IBMPlexSansSC-Regular.ttf", "ibm-LICENSE.txt", "book", prose | latin)
