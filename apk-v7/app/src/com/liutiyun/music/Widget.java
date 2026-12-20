package com.liutiyun.music;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

/** 4×2 桌面小组件：歌名 / 歌手 + 上一首 / 播放暂停 / 下一首。 */
public class Widget extends AppWidgetProvider {

    private static final String PKG = "com.liutiyun.music";
    private static String lastSig = "";

    @Override
    public void onUpdate(Context context, AppWidgetManager mgr, int[] ids) {
        render(context, mgr, ids);
    }

    public static void updateAll(Context context) {
        try {
            AppWidgetManager mgr = AppWidgetManager.getInstance(context);
            int[] ids = mgr.getAppWidgetIds(new ComponentName(context, Widget.class));
            if (ids == null || ids.length == 0) return;
            String title = Prefs.title(context);
            String artist = Prefs.artist(context);
            boolean playing = Prefs.playing(context);
            boolean fav = Prefs.fav(context);
            String sig = ids.length + "|" + title + "|" + artist + "|" + playing + "|" + fav;
            // 播放进度约每秒同步一次，但桌面组件只展示标题/歌手/播放/收藏态；内容不变时不跨进程刷新。
            if (sig.equals(lastSig)) return;
            lastSig = sig;
            render(context, mgr, ids, title, artist, playing, fav);
        } catch (Exception ignored) {}
    }

    private static void render(Context c, AppWidgetManager mgr, int[] ids) {
        render(c, mgr, ids, Prefs.title(c), Prefs.artist(c), Prefs.playing(c), Prefs.fav(c));
    }

    private static void render(Context c, AppWidgetManager mgr, int[] ids,
                               String title, String artist, boolean playing, boolean fav) {

        for (int id : ids) {
            RemoteViews rv = new RemoteViews(c.getPackageName(), R.layout.widget);
            rv.setTextViewText(R.id.wTitle, title);
            rv.setTextViewText(R.id.wArtist, artist == null || artist.length() == 0 ? "Fluid Cloud" : artist);
            rv.setImageViewResource(R.id.wPlay,
                    playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play);
            rv.setImageViewResource(R.id.wFav,
                    fav ? R.drawable.ic_fav_on : R.drawable.ic_fav_off);
            rv.setContentDescription(R.id.wFav, fav ? "取消收藏" : "收藏");

            rv.setOnClickPendingIntent(R.id.wFav,
                    cmdPi(c, fav ? "FAV_OFF" : "FAV_ON", 10));
            rv.setOnClickPendingIntent(R.id.wPrev, cmdPi(c, "PREV", 11));
            rv.setOnClickPendingIntent(R.id.wPlay, cmdPi(c, "TOGGLE", 12));
            rv.setOnClickPendingIntent(R.id.wNext, cmdPi(c, "NEXT", 13));

            PendingIntent open = openPi(c);
            rv.setOnClickPendingIntent(R.id.wTitle, open);
            rv.setOnClickPendingIntent(R.id.wArtist, open);

            mgr.updateAppWidget(id, rv);
        }
    }

    private static PendingIntent cmdPi(Context c, String cmd, int code) {
        Intent i = new Intent(c, CmdReceiver.class).setAction(PKG + "." + cmd);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (android.os.Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(c, code, i, flags);
    }

    private static PendingIntent openPi(Context c) {
        Intent i = new Intent(c, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (android.os.Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getActivity(c, 10, i, flags);
    }
}
