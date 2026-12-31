#!/usr/bin/env python3
"""把 index.html 生成为 pro.html（同一套功能，只换皮肤）。
用法：python3 scripts/make-pro.py
任何对 index.html 的改动，跑一次这个脚本，Pro 版自动同步，不会漂移。"""
import re, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
src = (root / 'legacy' / 'index.html').read_text(encoding='utf-8')
out = src
out = out.replace('<html lang="zh-CN" data-theme="dark" data-skin="std">',
                  '<html lang="zh-CN" data-theme="dark" data-skin="pro">', 1)
out = re.sub(r'<title>Fluid Cloud[^<]*</title>', '<title>Fluid Cloud Pro · 沉浸</title>', out, count=1)
out = out.replace('<meta name="build" content="', '<meta name="build" content="pro-', 1)
# pro.css 与 PRO 品牌字样由 index.html 内联脚本在 data-skin="pro" 时自举注入，
# 这里不再静态替换，避免版本号/品牌改版后匹配串过期。
# Pro 固定深色：不跟随系统浅色
out = out.replace('<body>', '<body class="skin-pro">', 1)
out = re.sub(r'(<span class="dot"></span>)Fluid Cloud<small>[^<]*</small>', r'\1Fluid Cloud<small>PRO</small>', out, count=1)
(root / 'pro.html').write_text(out, encoding='utf-8')
print('pro.html generated', len(out), 'bytes')
