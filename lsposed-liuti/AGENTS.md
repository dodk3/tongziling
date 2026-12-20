# 流体云原子桥维护说明

这是流体云音乐（`com.liutiyun.music`）的独立 LSPosed / Vector 模块，包名 `com.liutiyun.atomic`，入口 `com.liutiyun.atomic.xposed.LiutiEntry`。保留 `assets/xposed_init`、入口和 `ModuleStatus` 的混淆规则。

## 作用域

| 应用 | 职责 |
| --- | --- |
| `com.vivo.musicwidgetmix` | 加入显示名单、补歌词/收藏能力位、把 `ofm.*` extras 转成原子卡事件、回传爱心点击。 |

流体云音乐本体不需要 hook，APK V8.9.1 已经发送 `ofm.song_id/title/favorite/lrc/seq` 并处理 `FAV_ON/FAV_OFF`。`com.vivo.systemuiplugin:island` 只做原子岛双岛残留波形修复，可选。

系统升级后若失效，优先核对 `x7.v0.d/e`、`utils.MusicListUtils.s`、`controller.z2`、`c3.u/e0/L/m/b0/Z`、`z2$b.onExtrasChanged` 是否改名。
