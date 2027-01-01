package com.liutiyun.music;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.StatusBarManager;
import android.bluetooth.BluetoothAdapter;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.webkit.JavascriptInterface;

import org.json.JSONObject;

import java.lang.ref.WeakReference;

/**
 * 网页 window.LiutiNative 桥。方法均由 WebView  binder 线程调用，
 * 涉及 UI / 悬浮窗的实现内部自行切回主线程。
 */
public class Bridge {

    static final String VERSION = "13.0.0";

    private final WeakReference<MainActivity> act;
    private final Context app;

    Bridge(MainActivity activity) {
        this.act = new WeakReference<>(activity);
        this.app = activity.getApplicationContext();
    }

    @JavascriptInterface
    public String version() { return VERSION; }

    @JavascriptInterface
    public String capabilities() {
        JSONObject o = new JSONObject();
        try {
            o.put("native", true);
            o.put("version", VERSION);
            o.put("mediaSession", true);
            o.put("floatLyric", true);
            o.put("appWidgets", true);
            o.put("systemFilePicker", true);
            o.put("mainFrameRetry", true);
            o.put("resizeable", true);
            o.put("sdk", Build.VERSION.SDK_INT);
            o.put("abi", Build.SUPPORTED_ABIS != null && Build.SUPPORTED_ABIS.length > 0
                    ? Build.SUPPORTED_ABIS[0] : "");
        } catch (Exception ignored) {}
        return o.toString();
    }

    @JavascriptInterface
    public boolean isVivo() { return Oem.isVivo(); }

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
            String title = o.optString("title", "Fluid Cloud");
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

    /* ================= 系统联动：自检 / 设置跳转 / 通知卡策略 ================= */

    @JavascriptInterface
    public String diag() {
        JSONObject o = new JSONObject();
        try {
            o.put("native", true);
            o.put("version", VERSION);
            o.put("brand", Oem.brandLabel());
            o.put("oem", Oem.profile());
            o.put("osName", Oem.osName());
            o.put("osVersion", Oem.osVersion());
            o.put("osLabel", Oem.osLabel());
            o.put("entryHint", Oem.entryHint());
            o.put("harmonyNext", Oem.isHarmonyNext());
            o.put("manufacturer", Build.MANUFACTURER == null ? "" : Build.MANUFACTURER);
            o.put("model", Build.MODEL == null ? "" : Build.MODEL);
            o.put("android", Build.VERSION.RELEASE == null ? "" : Build.VERSION.RELEASE);
            o.put("sdk", Build.VERSION.SDK_INT);
            NotificationManager nm = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
            boolean notif = Build.VERSION.SDK_INT < 24 || nm == null || nm.areNotificationsEnabled();
            o.put("notification", notif);
            int chImp = -1;
            if (Build.VERSION.SDK_INT >= 26 && nm != null) {
                NotificationChannel ch = nm.getNotificationChannel("liuti_play");
                if (ch != null) chImp = ch.getImportance();
            }
            o.put("channelImportance", chImp);
            boolean battery = true;
            if (Build.VERSION.SDK_INT >= 23) {
                PowerManager pm = (PowerManager) app.getSystemService(Context.POWER_SERVICE);
                battery = pm != null && pm.isIgnoringBatteryOptimizations(app.getPackageName());
            }
            o.put("battery", battery);
            boolean overlay = Build.VERSION.SDK_INT < 23 || Settings.canDrawOverlays(app);
            o.put("overlay", overlay);
            o.put("service", PlayService.isActive());
            o.put("session", PlayService.isActive());
            o.put("focus", PlayService.hasFocusNow());
            o.put("playing", Prefs.playing(app));
            o.put("title", Prefs.title(app));
            String mode = Prefs.cardMode(app);
            o.put("cardMode", mode);
            o.put("hideCard", Oem.shouldHideCard(mode));
            String wl = vivoWhitelist();
            o.put("vivoWhitelist", wl);
            o.put("vivoListed", wl.contains("com.liutiyun.music"));
        } catch (Exception ignored) {}
        return o.toString();
    }

    private String vivoWhitelist() {
        try {
            String v = Settings.System.getString(app.getContentResolver(), "musicwidget_list_pkg_type_key");
            return v == null ? "" : v;
        } catch (Exception e) {
            return "";
        }
    }

    /** 打开当前品牌的系统自启动 / 后台启动管理页；全部候选失败时退回应用详情。 */
    @JavascriptInterface
    public boolean openAutoStartSettings() {
        boolean ok = Oem.startFirst(app, Oem.autoStartIntents());
        if (!ok) openAppDetails();
        return ok;
    }

    /** 打开当前品牌的电池 / 耗电管理 / 休眠应用页；全部候选失败时退回系统电池优化弹窗。 */
    @JavascriptInterface
    public boolean openPowerSettings() {
        boolean ok = Oem.startFirst(app, Oem.powerIntents());
        if (!ok) { openBatterySettings(); return false; }
        return true;
    }

    @JavascriptInterface
    public String cardMode() { return Prefs.cardMode(app); }

    @JavascriptInterface
    public void setCardMode(String mode) {
        Prefs.setCardMode(app, mode);
        PlayService.reloadFromPrefs();
    }

    @JavascriptInterface
    public void openNotificationSettings() {
        try {
            Intent i;
            if (Build.VERSION.SDK_INT >= 26) {
                i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                i.putExtra(Settings.EXTRA_APP_PACKAGE, app.getPackageName());
            } else {
                i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.parse("package:" + app.getPackageName()));
            }
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            app.startActivity(i);
        } catch (Exception e) {
            openAppDetails();
        }
    }

    @JavascriptInterface
    public void openBatterySettings() {
        try {
            Intent i;
            if (Build.VERSION.SDK_INT >= 23) {
                i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                        Uri.parse("package:" + app.getPackageName()));
            } else {
                i = new Intent(Settings.ACTION_SETTINGS);
            }
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            app.startActivity(i);
        } catch (Exception e) {
            try {
                Intent i = new Intent(Settings.ACTION_SETTINGS);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                app.startActivity(i);
            } catch (Exception ignored) {}
        }
    }

    @JavascriptInterface
    public void openAppDetails() {
        try {
            Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:" + app.getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            app.startActivity(i);
        } catch (Exception ignored) {}
    }

    @JavascriptInterface
    public void openVivoSourceSettings() {
        try {
            Intent i = app.getPackageManager().getLaunchIntentForPackage("com.vivo.musicwidgetmix");
            if (i == null) {
                i = new Intent().setComponent(new ComponentName(
                        "com.vivo.musicwidgetmix",
                        "com.vivo.musicwidgetmix.ui.settings.SettingsActivity"));
            }
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            app.startActivity(i);
        } catch (Exception e) {
            try {
                Intent i = new Intent(Settings.ACTION_SETTINGS);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                app.startActivity(i);
            } catch (Exception ignored) {}
        }
    }

    @JavascriptInterface
    public boolean addTile() {
        if (Build.VERSION.SDK_INT < 33) return false;
        try {
            StatusBarManager sbm = (StatusBarManager) app.getSystemService(Context.STATUS_BAR_SERVICE);
            if (sbm == null) return false;
            sbm.requestAddTileService(
                    new ComponentName(app, LiutiTileService.class),
                    "Fluid Cloud",
                    Icon.createWithResource(app, R.drawable.ic_lyric),
                    app.getMainExecutor(),
                    new java.util.function.Consumer<Integer>() {
                        @Override public void accept(Integer result) {}
                    });
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public void copyText(String text) {
        try {
            ClipboardManager cm = (ClipboardManager) app.getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("Fluid Cloud", text == null ? "" : text));
        } catch (Exception ignored) {}
    }

    @JavascriptInterface
    public void shareText(String subject, String text) {
        try {
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType("text/plain");
            send.putExtra(Intent.EXTRA_SUBJECT, subject == null ? "Fluid Cloud" : subject);
            send.putExtra(Intent.EXTRA_TEXT, text == null ? "" : text);
            Intent chooser = Intent.createChooser(send, "分享诊断信息");
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            app.startActivity(chooser);
        } catch (Exception ignored) {}
    }
}
