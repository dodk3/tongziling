package com.liutiyun.music;

import android.annotation.TargetApi;
import android.app.PendingIntent;
import android.content.Intent;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;

/** 控制中心快捷磁贴：显示播放状态，点按播放/暂停；无歌曲时打开播放器。 */
@TargetApi(Build.VERSION_CODES.N)
public class LiutiTileService extends TileService {

    @Override
    public void onStartListening() {
        super.onStartListening();
        refreshTile(Prefs.playing(this));
    }

    @Override
    public void onClick() {
        super.onClick();
        String title = Prefs.title(this);
        if (title == null || title.isEmpty() || "Fluid Cloud".equals(title)) {
            try {
                Intent i = new Intent(this, MainActivity.class);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                if (Build.VERSION.SDK_INT >= 34) {
                    PendingIntent pi = PendingIntent.getActivity(this, 9, i,
                            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                    startActivityAndCollapse(pi);
                } else {
                    startActivityAndCollapse(i);
                }
            } catch (Exception ignored) {}
            refreshTile(false);
            return;
        }
        boolean playing = Prefs.playing(this);
        boolean next = !playing;
        refreshTile(next);
        Ctl.cmd(this, next ? "PLAY" : "PAUSE");
    }

    private void refreshTile(boolean playing) {
        try {
            Tile tile = getQsTile();
            if (tile == null) return;
            tile.setState(playing ? Tile.STATE_ACTIVE : Tile.STATE_INACTIVE);
            if (Build.VERSION.SDK_INT >= 29) {
                String title = Prefs.title(this);
                tile.setSubtitle(playing ? (title == null ? "正在播放" : title) : "点按播放");
            }
            tile.setIcon(Icon.createWithResource(this, R.drawable.ic_lyric));
            tile.updateTile();
        } catch (Exception ignored) {}
    }
}