package com.liutiyun.music;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;

/** 2×2「流体云」桌面胶囊：实时时钟（TextClock）+ 歌名 / 歌手 + 播放暂停。 */
public class WidgetCapsule extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager mgr, int[] ids) {
        render(context, mgr, ids, Prefs.title(context), Prefs.artist(context), Prefs.playing(context));
    }

    static void render(Context c, AppWidgetManager mgr, int[] ids, String title, String artist, boolean playing) {
        for (int id : ids) {
            RemoteViews rv = new RemoteViews(c.getPackageName(), R.layout.widget_capsule);
            rv.setTextViewText(R.id.wcTitle, title == null || title.length() == 0 ? "点我播放" : title);
            rv.setTextViewText(R.id.wcArtist, artist == null || artist.length() == 0 ? "Fluid Cloud" : artist);
            rv.setImageViewResource(R.id.wcPlay,
                    playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play);
            rv.setOnClickPendingIntent(R.id.wcPlay, Widget.cmdPi(c, "TOGGLE", 22));
            rv.setOnClickPendingIntent(R.id.wcClock, Widget.openPi(c));
            rv.setOnClickPendingIntent(R.id.wcBrand, Widget.openPi(c));
            rv.setOnClickPendingIntent(R.id.wcTitle, Widget.openPi(c));
            rv.setOnClickPendingIntent(R.id.wcArtist, Widget.openPi(c));
            mgr.updateAppWidget(id, rv);
        }
    }
}
