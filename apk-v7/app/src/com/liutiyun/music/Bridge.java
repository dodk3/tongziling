package com.liutiyun.music;

import android.bluetooth.BluetoothAdapter;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.webkit.JavascriptInterface;

import org.json.JSONObject;

import java.lang.ref.WeakReference;

/**
 * 网页 window.LiutiNative 桥。方法均由 WebView  binder 线程调用，
 * 涉及 UI / 悬浮窗的实现内部自行切回主线程。
 */
public class Bridge {

    private final WeakReference<MainActivity> act;
    private final Context app;

    Bridge(MainActivity activity) {
        this.act = new WeakReference<>(activity);
        this.app = activity.getApplicationContext();
    }

    @JavascriptInterface
    public String version() { return "8.0.4"; }

    @JavascriptInterface
    public boolean isVivo() {
        String m = Build.MANUFACTURER;
        return m != null && m.toLowerCase().contains("vivo");
    }

    @JavascriptInterface
    public String btName() {
        try {
            BluetoothAdapter b = BluetoothAdapter.getDefaultAdapter();
            return b == null ? "" : b.getName();
        } catch (SecurityException e) {
            return "";
        } catch (Exception e) {
            return "";
        }
    }

    /** 播放状态 / 歌名歌手 → 通知、媒体会话、小组件。 */
    @JavascriptInterface
    public void media(final String title, final String artist, final boolean playing) {
        Prefs.meta(app, title, artist, playing);
        PlayService.start(app);
        Widget.updateAll(app);
    }

    /** 完整媒体信息：{title,artist,album,cover,playing,position,duration}，锁屏/控制中心/各 OEM 媒体卡片共用。 */
    @JavascriptInterface
    public void mediaEx(final String json) {
        try {
            JSONObject o = new JSONObject(json);
            String title = o.optString("title", "流体云音乐");
            String artist = o.optString("artist", "");
            String album = o.optString("album", "");
            String cover = o.optString("cover", "");
            boolean playing = o.optBoolean("playing", false);
            boolean fav = o.optBoolean("fav", false);
            long position = o.optLong("position", 0L);
            long duration = o.optLong("duration", 0L);
            String oldTitle = Prefs.title(app);
            Prefs.metaEx(app, title, artist, album, cover, playing, fav, position, duration);
            if (!title.equals(oldTitle)) Prefs.setLine(app, "");
            if (o.has("line")) Prefs.setLine(app, o.optString("line", ""));
            PlayService.push(app);
            Widget.updateAll(app);
        } catch (Exception ignored) {}
    }

    /** 完整 LRC：供支持会话扩展歌词的 ROM / 后续系统适配读取；普通 vivo 私有歌词区不保证识别。 */
    @JavascriptInterface
    public void mediaLrc(String id, String lrc) {
        try {
            Prefs.setLrc(app, id, lrc);
            PlayService.push(app);
        } catch (Exception ignored) {}
    }

    /** 旧版三参歌词接口，保持兼容。 */
    @JavascriptInterface
    public void lyric(String line, String info, boolean playing) {
        FloatLyric.updateEx(app, line, "", info, playing, 0, 0);
    }

    /** 新版歌词：{line,next,info,playing,pos,dur}，支持双行与进度条。 */
    @JavascriptInterface
    public void lyricEx(String json) {
        try {
            JSONObject o = new JSONObject(json);
            FloatLyric.updateEx(
                    app,
                    o.optString("line", ""),
                    o.optString("next", ""),
                    o.optString("info", ""),
                    o.optBoolean("playing", false),
                    o.optDouble("pos", 0),
                    o.optDouble("dur", 0));
        } catch (Exception ignored) {}
    }

    @JavascriptInterface
    public void lyricFloat(boolean on) {
        FloatLyric.enable(app, on);
    }

    @JavascriptInterface
    public boolean hasOverlay() {
        return Settings.canDrawOverlays(app);
    }

    @JavascriptInterface
    public void requestOverlay() {
        try {
            Intent i = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:" + app.getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            app.startActivity(i);
        } catch (Exception ignored) {}
    }
}
