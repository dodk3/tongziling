// Fluid Cloud · 2027 — Nuxt 4 配置（标准版）
// 静态生成后由 scripts/assemble.mjs 把 index.html + _nuxt/ 写回仓库根目录，
// 这样 GitHub Pages 继续直接从 main 根目录提供服务，不需要改 Pages 设置。
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  ssr: false,
  devtools: { enabled: false },
  telemetry: false,
  app: {
    baseURL: process.env.NUXT_APP_BASE_URL || '/tongziling/',
    head: {
      title: 'Fluid Cloud',
      htmlAttrs: {
        lang: 'zh-CN',
        'data-theme': 'dark',
        'data-skin': 'std'
      },
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width,initial-scale=1,viewport-fit=cover' },
        { name: 'theme-color', content: '#06070b' },
        { name: 'apple-mobile-web-app-capable', content: 'yes' },
        { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' },
        { name: 'apple-mobile-web-app-title', content: 'Fluid Cloud' },
        { name: 'mobile-web-app-capable', content: 'yes' },
        { name: 'build', content: '27.0-20270101' }
      ],
      link: [
        { rel: 'manifest', href: 'manifest.webmanifest' },
        { rel: 'apple-touch-icon', href: 'assets/icon-192.png' },
        { rel: 'preconnect', href: 'https://zm.wwoyun.cn', crossorigin: '' },
        { rel: 'preconnect', href: 'https://api.vkeys.cn', crossorigin: '' },
        { rel: 'preconnect', href: 'https://p1.music.126.net', crossorigin: '' },
        {
          rel: 'icon',
          href: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0' stop-color='%237280ff'/%3E%3Cstop offset='1' stop-color='%23b7a8ff'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='64' height='64' rx='16' fill='%2307080d'/%3E%3Cellipse cx='32' cy='32' rx='15' ry='15' fill='url(%23g)'/%3E%3C/svg%3E"
        }
      ],
      style: [
        {
          key: 'fc27-shell',
          children: 'html,body,#__nuxt{height:100%;margin:0}html:not(.fc27-legacy-on) #__nuxt{background:#080a12}.fc27-nuxt-fallback{position:fixed;inset:0;display:grid;place-items:center;color:#f4f6fb;font:600 14px/1.6 system-ui,sans-serif;text-align:center;padding:24px}#__nuxt:empty::after{content:"Fluid Cloud";position:fixed;inset:0;display:grid;place-items:center;color:#7f89a3;font:800 20px/1 system-ui,sans-serif;letter-spacing:.08em;animation:fc27pulse 1.4s ease infinite}@keyframes fc27pulse{50%{opacity:.4}}'
        }
      ]
    }
  }
})
