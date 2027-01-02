# Fluid Cloud 工具链与播放能力清单（AI 辅助制作说明）

> 作者负责需求、产品方向、交互验收和最终确认；豆包 AI 辅助生成部分代码、自动化检查脚本、提交说明与文档。第三方服务、开源组件、商标和音视频内容的权利归各自权利人所有。

在线体验：<https://dodk3.github.io/tongziling/>

## 本次开发日志

- 播放器样式新增统一选择面板：**原版 / 黑胶 / 烟花**。
- 「黑胶 V1」展示名称简化为「黑胶」，内部兼容键仍保留为 `vinyl-v14`，避免已有设置失效。
- 无封面时不再显示空白白板，改为跟随封面取色的暖金渐变、歌曲首字和歌名封套。
- B 站输入支持 BV 号、`?p=` 分 P 链接和 `bvid:cid:page` 形式的页码信息；播放优先使用 B 站官方移动端播放器，无法内嵌的短链、会员、充电或地区限制内容跳转官方页面。
- 自托管 `relay` 增加可选的 `/api/bili/search` 公开视频元数据搜索代理；播放不做音视频提取、防盗链绕过、登录/付费绕过或 CDN 转发。

| 黑胶场景 | 全屏歌词 | 样式选择 |
| --- | --- | --- |
| ![黑胶场景](https://raw.githubusercontent.com/dodk3/tongziling/v16-player-styles-bili/docs/screenshots/v17/vinyl-mobile.png) | ![全屏歌词](https://raw.githubusercontent.com/dodk3/tongziling/v16-player-styles-bili/docs/screenshots/v17/lyrics-mobile.png) | ![样式选择](https://raw.githubusercontent.com/dodk3/tongziling/v16-player-styles-bili/docs/screenshots/v17/styles-mobile.png) |

## 用户侧接入的服务与能力

<p>
  <img src="https://img.shields.io/badge/网易云音乐-搜索%20%2F%20歌词%20%2F%20歌单-C20C0C?style=for-the-badge&logo=neteasecloudmusic&logoColor=white" alt="网易云音乐">
  <img src="https://img.shields.io/badge/QQ音乐-搜索%20%2F%20扫码%20%2F%20歌单-31C27C?style=for-the-badge&logo=qqmusic&logoColor=white" alt="QQ音乐">
  <img src="https://img.shields.io/badge/Bilibili-官方播放器%20%2F%20BV解析-FB7299?style=for-the-badge&logo=bilibili&logoColor=white" alt="Bilibili">
  <img src="https://img.shields.io/badge/AMLL-逐字歌词-111111?style=for-the-badge" alt="AMLL">
  <img src="https://img.shields.io/badge/PWA-离线外壳-5A0FC8?style=for-the-badge&logo=pwa&logoColor=white" alt="PWA">
  <img src="https://img.shields.io/badge/Media%20Session-系统媒体控制-222222?style=for-the-badge" alt="Media Session">
  <img src="https://img.shields.io/badge/Android%20WebView-APK%20壳-3DDC84?style=for-the-badge&logo=android&logoColor=white" alt="Android WebView">
  <img src="https://img.shields.io/badge/Canvas%20%2F%20WebAudio-可视化%20%2F%20音游-FA8C16?style=for-the-badge&logo=html5&logoColor=white" alt="Canvas / WebAudio">
  <img src="https://img.shields.io/badge/Gutendex-公版书库-8B5E3C?style=for-the-badge" alt="Gutendex">
  <img src="https://img.shields.io/badge/ClassIsland-课表联动桥接-2F80ED?style=for-the-badge" alt="ClassIsland">
</p>

这些能力对应 Fluid Cloud 内的播放、歌词、收藏、队列、歌单导入、MV、烟花场景、Fluid Beat、离线方舟、声音时间胶囊、Fluid Read 和 ClassIsland 桥接等模块。不同音源的 VIP、付费专辑、试播时长和登录状态均按上游真实返回展示，不伪造可播放权限。

## 开发、构建与发布工具

<p>
  <img src="https://img.shields.io/badge/豆包%20AI-AI%20辅助编程-7C5CFF?style=for-the-badge" alt="豆包 AI">
  <img src="https://img.shields.io/badge/Git-版本管理-F05032?style=for-the-badge&logo=git&logoColor=white" alt="Git">
  <img src="https://img.shields.io/badge/GitHub-代码托管-181717?style=for-the-badge&logo=github&logoColor=white" alt="GitHub">
  <img src="https://img.shields.io/badge/GitHub%20Pages-静态托管-222222?style=for-the-badge&logo=githubpages&logoColor=white" alt="GitHub Pages">
  <img src="https://img.shields.io/badge/Node.js-Relay%20后端-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js">
  <img src="https://img.shields.io/badge/Python-本地服务%20%2F%20检查脚本-3776AB?style=for-the-badge&logo=python&logoColor=white" alt="Python">
  <img src="https://img.shields.io/badge/Chromium-CDP%20自动截图-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Chromium">
  <img src="https://img.shields.io/badge/Docker-部署镜像-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker">
  <img src="https://img.shields.io/badge/Render-可选部署-46E3B7?style=for-the-badge&logo=render&logoColor=111111" alt="Render">
  <img src="https://img.shields.io/badge/Tiana%20Cloud-云端函数%20%2F%20账号服务-6D5CFF?style=for-the-badge" alt="Tiana Cloud">
</p>

## 开源组件与素材

- [Apple Music-like Lyrics](https://github.com/amll-dev/applemusic-like-lyrics)：逐字歌词渲染，浏览器打包产物与许可证保留在 `assets/vendor/`。
- [Phira / TeamFlos](https://github.com/TeamFlos/phira)：Fluid Beat 打击音效参考资源，遵循对应 GPL-3.0 许可；Fluid Beat 为非官方同人学习模块，不搬运 Phigros 官方美术、曲库或付费内容。
- 封面、歌词、音频、用户头像和第三方接口数据均来自对应平台或用户导入内容，不随仓库存储盗版音频。

## B 站相关边界

VoiceHub 的服务端包含搜索、CID 获取、播放链接、客户端 IP 转发和 `platform=html5` 等实现。Fluid Cloud 没有复制这些播放流提取与防盗链处理：

1. 搜索元数据可由你自己部署的 `relay` 代理；
2. 视频播放使用 B 站官方 embed / mobile player；
3. BV、分 P 和官方网页链接可直接跳转；
4. 不实现未授权音频提取、WBI/风控绕过、付费内容解锁、CDN 防盗链绕过或客户端 IP 伪造。

如果后续接入已授权的 B 站开放平台能力、合法音频 SDK 或自有版权音源，可以在适配层中替换搜索与播放实现。

## 反馈

讨论区可用于反馈播放器样式、移动端适配、歌单导入、Fluid Beat、ClassIsland 桥接和部署问题。提交问题时建议附上设备、浏览器/APK 版本、歌曲来源和截图。
