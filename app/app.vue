<template>
  <!-- Nuxt 4 只负责外壳、构建与首屏挂载；内部仍是原来的 Fluid Cloud 引擎（播放器/登录/搜索未改） -->
  <div id="legacy-root" ref="mount" style="height:100%" v-pre></div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import legacyHtml from '../legacy/index.html?raw'

const mount = ref<HTMLElement | null>(null)

// 轻量诊断：把旧引擎里未捕获的脚本错误留到 window.__FC27_ERRORS__，便于线上排查
if (typeof window !== 'undefined') {
  const errs: any[] = ((window as any).__FC27_ERRORS__ = (window as any).__FC27_ERRORS__ || [])
  window.addEventListener('error', (e: any) => {
    errs.push({ message: e.message, file: e.filename, line: e.lineno, col: e.colno, stack: e.error && e.error.stack ? String(e.error.stack) : '' })
    if (errs.length > 20) errs.shift()
  })
  window.addEventListener('unhandledrejection', (e: any) => {
    errs.push({ message: 'unhandledrejection: ' + String(e.reason && e.reason.message || e.reason), stack: e.reason && e.reason.stack ? String(e.reason.stack) : '' })
    if (errs.length > 20) errs.shift()
  })
}

type LegacyScript = { src: string | null; code: string; type: string }

function logNuxt(phase: string, extra?: Record<string, unknown>) {
  const w = window as any
  w.__FC27_NUXT__ = Object.assign(w.__FC27_NUXT__ || { framework: 'nuxt4', version: '27.0' }, { phase }, extra || {})
}

function runInline(code: string, type = 'text/javascript', where = 'head') {
  const s = document.createElement('script')
  if (type && type !== 'text/javascript' && type !== 'module') s.type = type
  if (type === 'module') s.type = 'module'
  s.textContent = code
  s.setAttribute('data-legacy-inline', where)
  document.head.appendChild(s)
}

function loadStyleLink(href: string): Promise<void> {
  return new Promise((resolve) => {
    const l = document.createElement('link')
    l.rel = 'stylesheet'
    l.href = href
    l.setAttribute('data-legacy-css', '')
    let done = false
    const finish = () => {
      if (done) return
      done = true
      resolve()
    }
    l.onload = finish
    l.onerror = finish
    setTimeout(finish, 15000)
    document.head.appendChild(l)
  })
}

function loadLegacyScript(src: string): Promise<void> {
  return new Promise((resolve) => {
    const s = document.createElement('script')
    s.src = src
    s.async = false
    s.setAttribute('data-legacy-js', '')
    let done = false
    const finish = () => {
      if (done) return
      done = true
      resolve()
    }
    s.onload = finish
    s.onerror = () => {
      console.warn('[fc27/nuxt] legacy script failed:', src)
      finish()
    }
    document.body.appendChild(s)
    // 不设提前超时：弱网下脚本可能 >9s 才到，若提前解锁并派发 DOMContentLoaded，
    // 迟到脚本会在 readyState 已恢复后立即执行 boot，导致 v6.js 读到尚未赋值的模块报错。
    // 只有真正 onload / onerror 才继续，保证全部脚本按原时序执行完再解锁。
  })
}

async function mountLegacy() {
  const host = mount.value
  if (!host) return
  if ((window as any).__FC27_NUXT_MOUNTING__) return
  ;(window as any).__FC27_NUXT_MOUNTING__ = true
  logNuxt('parsing-template')

  const doc = new DOMParser().parseFromString(legacyHtml as unknown as string, 'text/html')
  if (!doc || !doc.body || !doc.body.children.length) throw new Error('legacy template is empty')

  // 1) 按原顺序恢复 <head> 里的样式与内联脚本（外链 CSS、首屏兜底样式、Pro 皮肤探测）
  const styleWaits: Promise<void>[] = []
  Array.from(doc.head.children).forEach((node) => {
    const tag = node.tagName.toLowerCase()
    if (tag === 'style') {
      const st = document.createElement('style')
      st.setAttribute('data-legacy-style', '')
      st.textContent = node.textContent || ''
      document.head.appendChild(st)
    } else if (tag === 'link' && (node.getAttribute('rel') || '').toLowerCase() === 'stylesheet') {
      const href = node.getAttribute('href')
      if (href) styleWaits.push(loadStyleLink(href))
    } else if (tag === 'script') {
      const src = node.getAttribute('src')
      if (!src && node.textContent && node.textContent.trim()) {
        runInline(node.textContent, node.getAttribute('type') || 'text/javascript', 'head')
      }
    }
  })

  // 2) 恢复 body 的 class / data 属性（Pro 的 skin-pro 在这里生效）
  const legacyBodyClass = doc.body.getAttribute('class')
  if (legacyBodyClass) {
    legacyBodyClass.split(/\s+/).filter(Boolean).forEach((c) => document.body.classList.add(c))
  }
  Array.from(doc.body.attributes).forEach((a) => {
    if (a.name.startsWith('data-') && a.name !== 'data-v-inspector') document.body.setAttribute(a.name, a.value)
  })

  // 3) 收集原来的脚本顺序，挂载旧 DOM（innerHTML 里的 script 不会执行，随后按顺序重新执行）
  const scripts: LegacyScript[] = Array.from(doc.body.querySelectorAll('script')).map((s) => ({
    src: s.getAttribute('src'),
    code: s.textContent || '',
    type: s.getAttribute('type') || 'text/javascript'
  }))

  host.style.visibility = 'hidden' // 样式就绪前不显示未排版正文；Nuxt 壳会显示极简加载字
  host.innerHTML = doc.body.innerHTML
  host.querySelectorAll('script').forEach((s) => s.remove())
  logNuxt('mounting-scripts', { scripts: scripts.length })

  // 4) 关键兼容：旧脚本都按「文档仍在解析」编写（readyState=loading 时先挂 DOMContentLoaded，
  // 并在脚本末尾的 boot 中依赖同一文件后段才赋值的模块）。执行期间把 readyState 锁为 loading，
  // 等脚本与样式都完成后再恢复并派发 DOMContentLoaded / load，等价于原来的解析时序。
  let readyLocked = false
  try {
    Object.defineProperty(document, 'readyState', { configurable: true, get: () => 'loading' })
    readyLocked = true
  } catch (e) {
    console.warn('[fc27/nuxt] readyState lock unavailable', e)
  }

  // 5) 样式与脚本并行下载（旧站原来就靠浏览器预加载并行，串行等待会让弱网多等一倍）
  logNuxt('running-scripts', { scripts: scripts.length, loaded: 0 })
  const hasInlineBody = scripts.some((it) => !it.src && it.code.trim())
  const scriptsDone = (async () => {
    if (!hasInlineBody) {
      let loaded = 0
      const total = scripts.length
      await Promise.all(scripts.map((it) => loadLegacyScript(it.src as string).then(() => {
        loaded++
        logNuxt('running-scripts', { scripts: total, loaded })
      })))
    } else {
      for (const item of scripts) {
        if (item.src) await loadLegacyScript(item.src)
        else if (item.code.trim()) runInline(item.code, item.type, 'body')
      }
    }
  })().catch((e) => console.warn('[fc27/nuxt] legacy script batch error', e))

  try {
    await Promise.all(styleWaits)
    // 样式就绪：显示旧页面，背景交给旧 body / #app（否则 Pro 浅色主题会被 Nuxt 壳深色底压暗）
    document.documentElement.classList.add('fc27-legacy-on')
    host.style.visibility = ''
    await scriptsDone
  } finally {
    if (readyLocked) {
      try { delete (document as any).readyState } catch (e) {}
    }
  }

  // 5) 触发一次初始化事件：旧脚本里监听 DOMContentLoaded / load 的模块全靠它启动
  logNuxt('dispatching-events')
  try {
    document.dispatchEvent(new Event('DOMContentLoaded', { bubbles: true }))
  } catch (e) {
    console.warn('[fc27/nuxt] DOMContentLoaded dispatch failed', e)
  }
  try {
    window.dispatchEvent(new Event('load'))
  } catch (e) {
    console.warn('[fc27/nuxt] load dispatch failed', e)
  }
  logNuxt('ready', { scripts: scripts.length, at: Date.now() })
}

onMounted(() => {
  mountLegacy().catch((err) => {
    console.error('[fc27/nuxt] mount failed', err)
    logNuxt('failed', { error: String(err) })
    const host = mount.value
    if (host) {
      host.innerHTML =
        '<div class="fc27-nuxt-fallback"><div><b>Fluid Cloud 加载失败</b><br>请刷新重试，或检查 assets/ 与 _nuxt/ 是否完整。</div></div>'
    }
  })
})
</script>
