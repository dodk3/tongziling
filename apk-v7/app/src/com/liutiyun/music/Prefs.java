package com.liutiyun.music;

import android.content.Context;
import android.content.SharedPreferences;

/** 歌名 / 播放状态 / 悬浮窗设置的统一存储。 */
public class Prefs {
    private static final String NAME = "liuti";

    static SharedPreferences sp(Context c) {
        return c.getSharedPreferences(NAME, Context.MODE_PRIVATE);
    }

    public static String title(Context c) {
        return sp(c).getString("title", "Fluid Cloud");
    }

    public static String artist(Context c) {
        return sp(c).getString("artist", "");
    }

    public static boolean playing(Context c) {
        return sp(c).getBoolean("playing", false);
    }

    public static void meta(Context c, String t, String ar, boolean pl) {
        if (t == null || t.length() == 0 || "未播放".equals(t)) t = "Fluid Cloud";
        if (ar == null) ar = "";
        sp(c).edit()
                .putString("title", t.length() > 120 ? t.substring(0, 120) : t)
                .putString("artist", ar.length() > 120 ? ar.substring(0, 120) : ar)
                .putBoolean("playing", pl)
                .apply();
    }

    /** 歌词字号：0 小 / 1 中 / 2 大 */
    public static int lyricSize(Context c) {
        return sp(c).getInt("lyricSize", 1);
    }

    public static void setLyricSize(Context c, int v) {
        sp(c).edit().putInt("lyricSize", v).apply();
    }

    public static boolean locked(Context c) {
        return sp(c).getBoolean("floatLock", false);
    }

    public static void setLocked(Context c, boolean v) {
        sp(c).edit().putBoolean("floatLock", v).apply();
    }

    public static boolean floatWanted(Context c) {
        return sp(c).getBoolean("floatWanted", false);
    }

    public static void setFloatWanted(Context c, boolean v) {
        sp(c).edit().putBoolean("floatWanted", v).apply();
    }
    public static String album(Context c) {
        return sp(c).getString("album", "");
    }

    public static String cover(Context c) {
        return sp(c).getString("cover", "");
    }

    public static long duration(Context c) {
        return sp(c).getLong("duration", 0L);
    }

    public static long position(Context c) {
        return sp(c).getLong("position", 0L);
    }

    public static boolean fav(Context c) {
        return sp(c).getBoolean("fav", false);
    }

    /** 通知栏媒体卡：auto 跟随品牌（vivo 隐藏） / show 始终显示 / hide 始终隐藏。 */
    public static String cardMode(Context c) {
        String v = sp(c).getString("cardMode", "auto");
        if (!"show".equals(v) && !"hide".equals(v)) v = "auto";
        return v;
    }

    public static void setCardMode(Context c, String v) {
        if (!"show".equals(v) && !"hide".equals(v)) v = "auto";
        sp(c).edit().putString("cardMode", v).apply();
    }

    public static String line(Context c) {
        return sp(c).getString("line", "");
    }

    public static void setLine(Context c, String line) {
        if (line == null) line = "";
        if (line.length() > 500) line = line.substring(0, 500);
        sp(c).edit().putString("line", line).apply();
    }

    public static String lrc(Context c) {
        return sp(c).getString("lrc", "");
    }

    public static String lrcId(Context c) {
        return sp(c).getString("lrcId", "");
    }

    public static long lrcSeq(Context c) {
        return sp(c).getLong("lrcSeq", 0L);
    }

    public static void setLrc(Context c, String id, String lrc) {
        if (id == null) id = "";
        if (lrc == null) lrc = "";
        if (id.length() > 300) id = id.substring(0, 300);
        if (lrc.length() > 40000) lrc = lrc.substring(0, 40000);
        long seq = sp(c).getLong("lrcSeq", 0L) + 1L;
        sp(c).edit()
                .putString("lrcId", id)
                .putString("lrc", lrc)
                .putLong("lrcSeq", seq)
                .apply();
    }

    /** 扩展媒体元数据：封面 / 专辑 / 时长 / 进度 / 收藏，供 Android 统一媒体控制读取。 */
    public static void metaEx(Context c, String t, String ar, String al, String cv,
                              boolean pl, boolean fav, long pos, long dur) {
        if (t == null || t.length() == 0 || "未播放".equals(t)) t = "Fluid Cloud";
        if (ar == null) ar = "";
        if (al == null) al = "";
        if (cv == null) cv = "";
        if (dur < 0) dur = 0;
        if (pos < 0) pos = 0;
        if (dur > 0 && pos > dur) pos = dur;
        sp(c).edit()
                .putString("title", t.length() > 120 ? t.substring(0, 120) : t)
                .putString("artist", ar.length() > 120 ? ar.substring(0, 120) : ar)
                .putString("album", al.length() > 160 ? al.substring(0, 160) : al)
                .putString("cover", cv.length() > 1000 ? cv.substring(0, 1000) : cv)
                .putBoolean("playing", pl)
                .putBoolean("fav", fav)
                .putLong("duration", dur)
                .putLong("position", pos)
                .apply();
    }

}
