#!/usr/bin/env python3
"""把像素字体（Fusion Pixel 12px，OFL-1.1）按 index.html 实际用到的字符做子集，写成 assets/font.css（base64 内嵌，双击打开也能用）。
用法：python3 tools/subset-font.py"""
import base64, io, pathlib
from fontTools import subset

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'tools' / 'font' / 'fusion-pixel-12px-proportional-zh_hans.ttf'
html = (ROOT / 'index.html').read_text(encoding='utf-8')
chars = set(chr(c) for c in range(0x20, 0x7F)) | {ch for ch in html if ord(ch) > 0x7F and not ch.isspace()}
opts = subset.Options()
opts.flavor = 'woff'; opts.layout_features = ['*']; opts.hinting = False; opts.notdef_outline = True
font = subset.load_font(str(SRC), opts)
sub = subset.Subsetter(opts)
sub.populate(text=''.join(sorted(chars)))
sub.subset(font)
buf = io.BytesIO()
subset.save_font(font, buf, opts)
css = '@font-face{font-family:"FPIX";src:url(data:font/woff;base64,' + base64.b64encode(buf.getvalue()).decode() + ') format("woff");font-display:block}\n'
(ROOT / 'assets' / 'font.css').write_text(css, encoding='utf-8')
missing = [ch for ch in sorted(chars) if ord(ch) not in font.getBestCmap()]
print('font.css', len(css), 'bytes; glyphs', len(font.getBestCmap()), '; missing:', ''.join(missing) or '无')
