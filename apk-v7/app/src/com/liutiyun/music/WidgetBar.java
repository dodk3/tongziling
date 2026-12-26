package com.liutiyun.music;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;

/** 4×1 歌词条：单行歌名 + 播放暂停 + 下一首，不占桌面空间。 */
public class WidgetBar extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager mgr, int[] ids) {
        render(context, mgr, ids, Prefs.title(context), Prefs.artist(context), Prefs.playing(context));
    }

    static void render(Context c, AppWidgetManager mgr, int[] ids, String title, String artist, boolean playing) {
        for (int id : ids) {
            RemoteViews rv = new RemoteViews(c.getPackageName(), R.layout.widget_bar);
            String t = (title == null || title.length() == 0) ? "Fluid Cloud · 点我播放" : title;
            if (artist != null && artist.length() > 0) t = t + " · " + artist;
            rv.setTextViewText(R.id.wbTitle, t);
            rv.setImageViewResource(R.id.wbPlay,
                    playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play);
            rv.setOnClickPendingIntent(R.id.wbPlay, Widget.cmdPi(c, "TOGGLE", 32));
            rv.setOnClickPendingIntent(R.id.wbNext, Widget.cmdPi(c, "NEXT", 33));
            rv.setOnClickPendingIntent(R.id.wbTitle, Widget.openPi(c));
            rv.setOnClickPendingIntent(R.id.wbDot, Widget.openPi(c));
            mgr.updateAppWidget(id, rv);
        }
    }
}
