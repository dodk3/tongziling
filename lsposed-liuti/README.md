# 流体云原子桥（LSPosed / Vector 模块）

让 **流体云音乐**（`com.liutiyun.music`）显示在 vivo / iQOO OriginOS 的**原子随身听**和**原子岛**展开卡片里，读取 `ofm.lrc` 滚动歌词并双向同步收藏。

本模块基于 [VTMUSIC](https://github.com/xkkabishou/VTMUSIC) 1.0.2 的协议与 hook 点改写，把目标应用从 QQ 音乐简洁版换成流体云音乐。只改 vivo 原子卡读取逻辑，不改系统 APK，也不修改流体云音乐本体。

## 前提

- 手机已安装并激活 **LSPosed** 或 **Vector**（需要 Root 或对应框架）。
- 已安装流体云音乐 APK **V8.9.1 或更新版本**。
- 在 LSPosed / Vector 里勾选本模块的两个作用域：
  - 原子随身听 `com.vivo.musicwidgetmix`
  - 系统界面插件 `com.vivo.systemuiplugin`
- 在系统「原子随身听 → 设置 → 更多设置 → 音源应用管理 → 全部应用」里添加「流体云音乐」。
- 添加后强停 `com.vivo.musicwidgetmix`，或重启手机，让 hook 重新加载。

## 工作方式

流体云音乐 APK 已经通过 MediaSession extras 发送 `ofm.song_id` / `ofm.title` / `ofm.favorite` / `ofm.lrc` / `ofm.seq`。模块在 `com.vivo.musicwidgetmix` 中：

1. 把 `com.liutiyun.music` 加入原子随身听显示名单，但不加入合作播放器专用表。
2. 给媒体控制器补上歌词（8）和收藏（64）能力位。
3. 监听 `onExtrasChanged` / 元数据更新，把 LRC 与收藏状态转成 `LrcUpdateEvent` / `FavoriteStateChangeEvent`。
4. 拦截原子卡爱心点击，向流体云音乐发送 `FAV_ON` / `FAV_OFF` 自定义动作。

## 兼容性说明

hook 点（`x7.v0`、`com.vivo.musicwidgetmix.controller.z2`、`c3`、`utils.MusicListUtils` 等）来自 VTMUSIC 对较新 OriginOS 版本的适配。你的 OriginOS / 原子随身听版本不同，类名可能变化。

## 构建

使用 JDK 17、Android SDK 34、Build Tools 34.0.0：

```sh
./gradlew testReleaseUnitTest assembleRelease
```
