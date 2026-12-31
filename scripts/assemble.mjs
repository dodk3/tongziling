#!/usr/bin/env node
/**
 * Fluid Cloud · Nuxt 4 → GitHub Pages 根目录装配脚本
 *
 * `nuxt generate` 产出 .output/public/{index.html,_nuxt/...}
 * 本脚本把入口与 _nuxt 资源写回仓库根目录，让 GitHub Pages 继续从 main 根目录直出：
 *   - 根目录 index.html = Nuxt 4 生成的入口（挂载 legacy/index.html 里的旧引擎）
 *   - 根目录 _nuxt/       = Nuxt 4 客户端构建产物
 *   - 根目录 assets/、sw.js 等旧资源保持原位不动
 *   - 如存在 sw.js，则把 _nuxt 资源写入离线 SHELL 列表并推进缓存名
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outDir = path.join(root, '.output', 'public')
const outIndex = path.join(outDir, 'index.html')
const outNuxt = path.join(outDir, '_nuxt')

if (!fs.existsSync(outIndex)) {
  console.error('[assemble] 缺少 .output/public/index.html，请先执行 nuxt generate')
  process.exit(1)
}
if (!fs.existsSync(outNuxt)) {
  console.error('[assemble] 缺少 .output/public/_nuxt')
  process.exit(1)
}

// 1) 根目录 index.html
fs.copyFileSync(outIndex, path.join(root, 'index.html'))

// 2) 根目录 _nuxt/（先删旧版本，避免哈希文件堆积）
const targetNuxt = path.join(root, '_nuxt')
fs.rmSync(targetNuxt, { recursive: true, force: true })
fs.cpSync(outNuxt, targetNuxt, { recursive: true })

// 3) 200.html（部分静态托管用作 SPA 兜底）
const out200 = path.join(outDir, '200.html')
if (fs.existsSync(out200)) fs.copyFileSync(out200, path.join(root, '200.html'))

// 4) 把 _nuxt 资源登记进 sw.js 的 SHELL（仅标准仓库有 sw.js）
const swPath = path.join(root, 'sw.js')
if (fs.existsSync(swPath)) {
  const files = []
  const walk = (dir, rel = '') => {
    for (const name of fs.readdirSync(dir).sort()) {
      const full = path.join(dir, name)
      const relPath = path.posix.join(rel, name)
      const st = fs.statSync(full)
      if (st.isDirectory()) walk(full, relPath)
      else if (/\.(js|css|woff2?|ttf|otf|svg|png|webp|json)$/i.test(name) && st.size < 1.5 * 1024 * 1024) {
        files.push('./_nuxt/' + relPath)
      }
    }
  }
  walk(targetNuxt)

  let sw = fs.readFileSync(swPath, 'utf8')
  const shellRe = /var SHELL = \[([\s\S]*?)\];/
  const m = sw.match(shellRe)
  if (m) {
    // 用字符串字面量解析旧列表，自动补逗号、去重、并剔除上一轮构建的 _nuxt 哈希文件
    const items = new Set()
    for (const hit of m[1].matchAll(/'([^']+)'/g)) {
      const v = hit[1]
      if (v.startsWith('./_nuxt/')) continue
      items.add(v)
    }
    items.add('./')
    for (const f of files) items.add(f)
    const entries = Array.from(items).map((v) => `  '${v}',`)
    sw = sw.replace(shellRe, 'var SHELL = [\n' + entries.join('\n') + '\n];')
  } else {
    console.warn('[assemble] 未找到 sw.js 的 SHELL 列表，跳过离线登记')
  }
  // 推进缓存版本（liuti-v27-270 -> liuti-v27-271）
  sw = sw.replace(/var CACHE = 'liuti-v(\d+)-(\d+)';/, (_, major, minor) => `var CACHE = 'liuti-v${major}-${Number(minor) + 1}';`)
  fs.writeFileSync(swPath, sw)

  console.log(`[assemble] sw.js SHELL += ${files.length} 个 _nuxt 资源`)
}

const kb = (n) => (n / 1024).toFixed(0) + ' KB'
const size = (dir) => {
  let total = 0
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name)
    const st = fs.statSync(p)
    total += st.isDirectory() ? size(p) : st.size
  }
  return total
}
console.log(`[assemble] index.html ${kb(fs.statSync(path.join(root, 'index.html')).size)} · _nuxt ${kb(size(targetNuxt))} 已写入仓库根目录`)
