# Fluid Cloud（原流体云音乐 Liuti Cloud Music）

一个手机、平板和桌面端自适应的网页音乐播放器：AMLL 风格逐字歌词、动态取色、边缘频谱、循环次数、邮箱验证码账号和流体丝绸开机动画；**V12.0「2027 开篇」** 已上线网页版（Android V8 APK 直接加载线上站点，同步获得新功能）。

[![在线体验](https://img.shields.io/badge/在线体验-GitHub%20Pages-2ea44f?style=for-the-badge)](https://dodk3.github.io/tongziling/)
[![版本](https://img.shields.io/badge/version-13.2.0-6d7cff?style=for-the-badge)]()
[![PWA](https://img.shields.io/badge/PWA-可安装-7c5cff?style=for-the-badge)]()

> 项目仅用于前端交互、音频可视化和 Web 技术学习。仓库不存储、不上传任何受版权保护的音频文件；音乐接口与播放内容均来自第三方服务，版权归原平台和权利人所有。

## 截图

| 桌面播放器 | 移动端播放器 | 邮箱账号 |
| --- | --- | --- |
| ![桌面播放器](docs/screenshots/pc-player.png) | ![移动端播放器](docs/screenshots/mobile-player.png) | ![邮箱注册](docs/screenshots/email-auth.png) |

## 功能亮点

- **响应式播放页**：桌面端左封面、右歌词与底部控制条；移动端支持封面/歌词分页滑动。
- **逐字歌词**：接入 Apple Music-like Lyrics（AMLL）渲染层，使用 700 字重与官方混合模式，支持翻译、罗马音、歌词偏移、字号调节和点击跳转；播放页带大半径专辑模糊流体漂移底图与 PC 左缘频谱，无歌词或纯音乐时自动回退到内置简洁提示。
- **动态氛围**：封面主色提取、流动背景、播放状态动效和 PC 左缘实时频谱。
- **播放控制**：顺序/随机/单曲循环、单曲循环指定次数、进度拖拽、音量和播放队列。
- **邮箱账号体系**：QQ/邮箱验证码、密码登录、验证码登录、实时密码强度提示。
- **分层入场**：播放器打开时顶部、封面、歌词与控制区分层滑入淡入，尊重系统“减少动态效果”。
- **PWA 离线外壳**：静态资源缓存、可添加到主屏幕，适配手机安全区。

## V11.5 更新亮点

- **锁屏 / 通知栏控制**：网页版补齐 Media Session（播放、暂停、上一首、下一首、拖动进度、实时进度同步），Android 版接入系统媒体卡片。
- **歌词体验**：歌词页头部新增「译 / 音」快捷开关；长按任意歌词复制当前行；长间奏自动留白并显示 AMLL 呼吸点。
- **歌单与收藏**：搜索历史支持单条删除；播放页顶栏新增收藏 ♥；「歌单 → 本机歌单」提供完整的「我的收藏」歌单并支持拖动排序；支持粘贴网易云 / QQ 音乐歌单链接导入本机。
- **队列升级**：当前播放固定在顶部；待播列表可拖动排序、可单删；「清空待播」只清待播并保留当前播放；支持打乱待播。
- **全安卓系统媒体联动（APK + 网页）**：APK 通过 Android MediaBrowserService / MediaSession + MediaStyle 交给系统媒体入口展示，网页端通过 Media Session 同步「歌名 - 歌手」、当前歌词行、进度与播放控制；通知卡片支持收藏与桌面歌词快捷动作。V8.7 新增系统联动自检、控制中心磁贴、音频焦点防冲突、多品牌通知卡开关、系统分享导入和深度联动诊断；V8.8 修复高频进度同步导致的系统媒体卡刷新闪烁，并减少网页歌词层、徽章和缓冲指示的无效重绘；V8.9 取消原生服务与 WebView 的重复音频焦点申请，降低媒体桥、桌面组件和隐藏歌词引擎的唤醒频率，修复部分机型播放刚启动就暂停/进度卡住；V8.9.1 将系统媒体会话、通知栏、OEM 自定义收藏动作、网页 Media Session 与桌面小组件爱心统一为明确收藏/取消指令，并新增桌面小组件收藏键；V8.10.0 补齐 ColorOS（OPPO / 一加 / realme）、三星 One UI、华为 HarmonyOS 安卓兼容版 / 荣耀 MagicOS、小米 HyperOS 的多品牌联动自检与自启动 / 省电设置跳转。网页 V11.7.0 新增海上弱网播放策略：结合网络信息与真实缓冲卡顿识别弱网，自动优先 128k 取流；断流指数退避重试并放宽弱网重试 / 跳歌阈值；系统断网时不跳歌，恢复后按原进度续播；当前曲目最后 90 秒预解析下一首地址；「我的 → 移动网络流畅度」支持自动 / 省流 / 高音质三档切换。V11.8.0 将应用更名为 **Fluid Cloud**（网页标题、启动屏、图标名与 APK 启动器 / 通知 / 小组件标题同步；包名 `com.liutiyun.music` 不变，可直接覆盖安装）；歌曲列表行尾「⋯」或长按歌曲行可把当前网易云歌曲加入你自己账号的歌单（仅列自建歌单与红心歌单，红心歌单走喜欢接口；QQ 歌曲这次不做），不占用播放页控件。
- **开机动画重做**：V11.5 改为墨色底 + 流体丝绸光带 + 极简品牌字标；APK 原生启动图同步更换为流体光环。

### Android APK V13.0.0
- 下载：[FluidCloud-v13.0.0.apk](https://dodk3.github.io/tongziling/download/FluidCloud-v13.0.0.apk)（沿用原签名，可覆盖安装；最低 Android 5.0）
- 版本号与网页标准版 V13 对齐，UA 为 `LiutiMusic/13.0.0`。
- 新增弱网主框架加载失败页与手动重试；系统文件选择器支持多选、音频类型和 SAF 授权；支持平板 / 折叠屏可变尺寸；外部 `intent://` 链接增加回退处理。
- 从桌面启动仍固定进入首页，不恢复上次子页面；媒体会话、通知、桌面组件、悬浮歌词和原有播放内核不变。

### Android APK V9.0.1
- 下载：[liutiyun-v9.0.1.apk](https://dodk3.github.io/tongziling/download/liutiyun-v9.0.1.apk)（沿用 V9.0.0 签名，可直接覆盖安装）
- 修复：从桌面重新打开 App 时不再恢复上次停留的页面（例如音游），一律回到 Fluid Cloud 首页；音游只是首页里的一个功能卡片，从卡片进入后才打开音游。

### Android APK V9.0.0
- 下载：[liutiyun-v9.0.0.apk](https://dodk3.github.io/tongziling/download/liutiyun-v9.0.0.apk)（旧版 [V8.11.0](https://dodk3.github.io/tongziling/download/liutiyun-v8.11.0.apk) 保留）
- 桌面组件三件套：**2×2 流体云胶囊**（实时时钟 TextClock + 歌名 / 歌手 + 播放暂停）、**4×2 播放卡**（原卡片，含收藏 / 上一首 / 下一首）、**4×1 歌词条**（单行歌名·歌手 + 播放 + 下一首）；三种组件共用同一播放状态，Android 5.0+ 可安装，签名与 V8.x 相同可直接覆盖安装。
- 更新：
### Android APK V8.11.0

- 下载：[liutiyun-v8.11.0.apk](https://dodk3.github.io/tongziling/download/liutiyun-v8.11.0.apk)（旧版 [V8.10.0](https://dodk3.github.io/tongziling/download/liutiyun-v8.10.0.apk) 保留）
- 覆盖安装：沿用原签名证书（SHA-256 `a05b2b27…d2098e`），可直接覆盖旧版；首次启动请允许通知权限，锁屏 / 控制中心媒体卡由系统接管。
- V13.2.0「QQ 音乐歌单导入」：QQ 歌曲的「⋯ / 长按 / 右键」菜单新增「加入 QQ 音乐歌单」，弹层列出你 QQ 音乐账号的自建歌单，点一下即把当前歌曲写入（后端 4.2.1 新增 `/api/qq/playlist/add`，使用扫码登录的 cookie + g_tk 调用 music.musicasset.PlaylistDetailWrite/AddSonglist）；未登录 QQ 或登录过期会直接弹出 QQ 扫码登录；网易云歌曲继续走原来的「加入网易云歌单」。
- V13.1.0「社区 2.0 + 社交」：社区页全面重做（动态流 / 歌手 / 关注 / 粉丝 / 通知 / 好友 / 宠物七个页签，卡片式动态、关注按钮、通知未读红点与全部已读、歌手认证后可直接被关注和私聊）；后端 `liutiyun-relay` 升级 4.2.0，新增 `/api/v4/social/*`、`/api/v4/artists`、`/api/v4/artist/apply`、`/api/v4/notifications*`、`/api/v4/classisland/*`（关注、私信、点赞均写通知）；新增 ClassIsland 课表联动上报脚本 `tools/classisland/fc-classisland.ps1`。
- V13.0.0「Aurora UI 2.0」全新界面：新极光流体背景与配色 token、浮动胶囊底栏（选中态渐变高亮）、磨砂玻璃卡片与底部抽屉、胶囊按钮 / 输入框 / 分段选择、页面切换弹簧过渡；纯样式层 `assets/v13-ui.css`，不改动任何业务逻辑与后端播放器。
- V12.0.1：网页端接入 APK V9.0.0 下载入口；Android 端新增 2×2 流体云胶囊与 4×1 歌词条桌面组件（共三件套），版本 9.0.0（versionCode 99）。
- V12.0.0「2027 开篇」更新（网页端）：
  - 开机动画重做为「2027 开篇」：极光云带 + 巨型 2027 年份 + 开篇落字 + 进度条，可点击跳过（V12 将旧 Fluid Silk 揭幕替换为 2027 开篇）。
  - 音质选择上线：播放页点音质标签（HQ极高 / 无损 FLAC）呼出底部面板，标准 128k / 较高 192k / 极高 320k / 无损 FLAC / Hi-Res 五档；Wi-Fi 自动最高、弱网/移动数据自动降到「较高」、下载跟随当前三枚开关；选择结果本地记忆并对网易云取流按档位请求（失败自动降级 128k），支持曲目实测档位显示。
  - AMML 歌词多风格：歌词区快捷栏新增「样」按钮（歌词设置弹层同步加入口），流光 / 心象 / 浮名 / 群唱 / 云阶 / 极简 六套样式即时切换并记忆；可开「按设备自动选样式」（手机流光、电脑宽屏浮名）；不改动播放器原有布局与按钮。
- V8.11.0 更新：启动器名称、通知标题、快捷磁贴、悬浮歌词与桌面小组件品牌统一改为 Fluid Cloud；内置网页同步 V11.8.0（播放页「导入网易云」按钮）。包名与签名不变，可直接覆盖 V8.10.0。
- V8.10.0 新增：ColorOS、三星 One UI、HarmonyOS 安卓兼容版（含荣耀 MagicOS）、HyperOS 的 ROM 识别与版本读取；系统联动页按品牌展示系统媒体入口说明，并支持一键跳转各家自启动 / 耗电管理 / 休眠应用设置页（vivo、小米同样可用）。
- V8.10.0 边界：锁屏 / 通知栏 / 控制中心的标准媒体卡自动生效；ColorOS 媒体流体云胶囊走 OPPO 泛在服务媒体模板，需要 OPPO 白名单或合作接入；One UI 7+ 的 Now Bar 媒体位由系统读取媒体会话，非媒体实时通知需要三星白名单，One UI 8 第三方实时通知还需在开发者选项放行；纯血 HarmonyOS NEXT 不能安装 APK。
- V8.9.1 修复：系统媒体卡爱心、通知收藏动作、桌面小组件爱心和网页收藏状态统一；未评分回调不再误触发收藏。
- V8.9 修复：避免与 WebView 播放内核重复申请音频焦点；进度同步降频，桌面小组件内容不变时不刷新；歌词页不可见时暂停 AMLL 空转。
- V8.8 修复：系统通知与 MediaSession 按内容签名去重，缓冲 loading 延迟显示，歌词位置和音质徽章避免重复 DOM/样式写入。
- 系统联动：设置「我的 → 系统联动」可做通知 / 保活 / 媒体会话 / 音频焦点 / 悬浮窗 / 磁贴自检，并切换通知栏音乐卡策略（跟随品牌 / 始终显示 / 始终隐藏）；支持从网易云 / QQ 音乐系统分享歌单或单曲到 Fluid Cloud。
- 边界说明：iPhone 无法安装 APK，只能通过 Safari 网页版使用系统「正在播放」；纯血 HarmonyOS NEXT 不能直接安装 APK；原子岛 / 流体云内的滚动歌词与自定义皮肤、ColorOS 流体云媒体胶囊、One UI 非媒体实时通知属于厂商私有接口或白名单能力，APK 不做假注入。

## 快速预览

直接打开在线版本：

<https://dodk3.github.io/tongziling/>

本地静态运行：

```bash
python3 -m http.server 8080
# 浏览器访问 http://localhost:8080
```

账号、云同步、评论和部分音乐代理能力需要兼容的服务端接口；纯静态模式可以浏览界面和使用本地播放能力。

## 目录结构

```text
index.html               # 主入口
assets/app-core.js       # 数据层、账号 API、播放器状态与工具函数
assets/app-ui.js         # 页面渲染、事件和交互
assets/v11-*.css/js      # V11 播放器、歌词、浏览页和视频动效
assets/v115.css          # V11.5 歌词快捷开关 / 本机歌单 / 队列样式
apk-v7/                  # Android V8 APK 源码与构建脚本
download/liutiyun-v8.11.0.apk # Android V8.11.0 安装包
assets/amll-bridge.*     # AMLL 歌词数据适配与样式覆盖
assets/vendor/amll-*     # AMLL Core 浏览器打包产物及许可证
assets/v12-cinema.*      # V11.2 播放器入场动效
assets/auth.css          # 邮箱账号弹层样式
sw.js                    # Service Worker 离线缓存
manifest.webmanifest     # PWA 安装配置
```

## 账号接口约定

当前前端使用邮箱体系：

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/v4/auth/email/code` | 发送注册/登录验证码 |
| POST | `/api/v4/auth/email/register` | 邮箱验证码注册并设置密码 |
| POST | `/api/v4/auth/email/login` | 邮箱密码登录 |
| POST | `/api/v4/auth/email/code-login` | 邮箱验证码登录 |

密码策略为 8–64 位、必须包含字母和数字，并拦截常见弱密码及包含邮箱用户名的密码。服务端建议使用 PBKDF2、scrypt 或 Argon2 存储密码哈希。

## 第三方组件

- [Apple Music-like Lyrics Core](https://github.com/amll-dev/applemusic-like-lyrics) `@applemusic-like-lyrics/core@0.7.2`，许可证为 `AGPL-3.0-only`；浏览器打包产物与许可证见 `assets/vendor/`。

## Fluid Beat v13（音游实验室）

- 按 Phigros 公开规则重做：官方九屏结构、白色斜切 UI、多判定线动态游玩、Tap / Drag / Flick / Hold 四键型与方形命中特效；判定为 Perfect ±80ms、Good ±160ms、Bad ±180ms，Drag 自动 ±100ms、Flick ±140ms；`ACC=(P+0.65G)/N`、`Score=900000×ACC+100000×MaxCombo/N`，Bad/Miss 0 分；结算含 φ / 蓝 V Full Combo / 白 V / S / A / B / C / F 与 RKS。
- 双源搜歌：网易云与 QQ 音乐；AI 按真实拍点现场生成 EZ / HD / IN / AT 四难度谱面并标注「AI 生成 · 非官方」；支持本地 `.pec` 导入替换当前难度；未登录/试听曲目标记 TRIAL，不计定数、不记 RKS、不保存最佳成绩。
- 打击音效：使用开源项目 [TeamFlos/Phira](https://github.com/TeamFlos/phira) 仓库默认资源 `assets/click.ogg`、`drag.ogg`、`flick.ogg`（GPL-3.0），更名为 `assets/beat-hit-tap.ogg`、`beat-hit-drag.ogg`、`beat-hit-flick.ogg`，经 WebAudio 解码低延迟播放，附音量、开关与谱面延时校准；仅作非官方同人本地试玩。
- 手机竖屏进入游玩会先显示「请先把手机横过来」横屏引导；横屏后自动开始，切后台自动暂停，暂停键需连续点击两次防误触。
- Fluid Studio 修复：按任意歌曲读取带上时间轴的原曲歌词（`App.fetchLyric`），歌词、画面与录制音频按同一播放时间轴对齐；换歌会同步切换播放器；导出时若浏览器无法直接捕获跨域音频，则解码音源经 WebAudio 混入导出视频，减少无声或错位。

## AI 生成说明

本项目的自有代码、自动化测试脚本、提交说明和文档均由豆包 AI 编程助手生成；作者负责提出需求、产品方向、交互设计、效果验收、问题反馈和最终确认。项目中使用的第三方库、接口和素材仍遵循其各自的开源协议与服务条款。

主要辅助工具与技术包括：豆包 AI 编程助手、Git/GitHub、GitHub Pages、Playwright/Chromium 自动化截图与回归、Python 本地静态服务；账号服务端使用 Go 开发并部署在 Tiana Cloud。

<p>
  <img src="https://img.shields.io/badge/Doubao%20AI-Assisted-7C5CFF?style=for-the-badge" alt="Doubao AI">
  <img src="https://img.shields.io/badge/Git-F05032?style=for-the-badge&logo=git&logoColor=white" alt="Git">
  <img src="https://img.shields.io/badge/GitHub-181717?style=for-the-badge&logo=github&logoColor=white" alt="GitHub">
  <img src="https://img.shields.io/badge/GitHub%20Pages-222222?style=for-the-badge&logo=githubpages&logoColor=white" alt="GitHub Pages">
  <img src="https://img.shields.io/badge/Playwright-2EAD33?style=for-the-badge&logo=playwright&logoColor=white" alt="Playwright">
  <img src="https://img.shields.io/badge/Chromium-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Chromium">
  <img src="https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=python&logoColor=white" alt="Python">
  <img src="https://img.shields.io/badge/Go-00ADD8?style=for-the-badge&logo=go&logoColor=white" alt="Go">
  <img src="https://img.shields.io/badge/SQLite-003B57?style=for-the-badge&logo=sqlite&logoColor=white" alt="SQLite">
  <img src="https://img.shields.io/badge/Tiana%20Cloud-6D5CFF?style=for-the-badge" alt="Tiana Cloud">
  <img src="https://img.shields.io/badge/Node.js-Relay-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js">
  <img src="https://img.shields.io/badge/Docker-Deploy-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker">
  <img src="https://img.shields.io/badge/Android-WebView%20APK-3DDC84?style=for-the-badge&logo=android&logoColor=white" alt="Android">
  <img src="https://img.shields.io/badge/NetEase%20Cloud-Music%20API-C20C0C?style=for-the-badge&logo=neteasecloudmusic&logoColor=white" alt="NetEase Cloud Music">
  <img src="https://img.shields.io/badge/QQ%20Music-Search%20%2F%20QR-31C27C?style=for-the-badge&logo=qqmusic&logoColor=white" alt="QQ Music">
  <img src="https://img.shields.io/badge/Bilibili-Official%20Player-FB7299?style=for-the-badge&logo=bilibili&logoColor=white" alt="Bilibili">
</p>

## 说明

- Discussions 作为更新展示、开发日志和反馈区；Issues、Wiki 和 Projects 仍按作品展示策略关闭。
- 不接受刷 Star、机器人 Star 或任何诱导性 Star 行为。
- 如果第三方接口、歌词或音频资源失效，需要替换为你自己有权使用的服务。
