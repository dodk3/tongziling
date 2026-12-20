package com.liutiyun.music;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.view.KeyEvent;

/**
 * 系统媒体按键 / 蓝牙耳机 / 车机按键入口。
 * 通知按钮仍走 CmdReceiver；这里只处理 ACTION_MEDIA_BUTTON。
 */
public class MediaButtonReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !Intent.ACTION_MEDIA_BUTTON.equals(intent.getAction())) return;
        KeyEvent ev = intent.getParcelableExtra(Intent.EXTRA_KEY_EVENT);
        if (ev == null || ev.getAction() != KeyEvent.ACTION_DOWN) return;

        String cmd = null;
        switch (ev.getKeyCode()) {
            case KeyEvent.KEYCODE_MEDIA_PLAY:
                cmd = "PLAY";
                break;
            case KeyEvent.KEYCODE_MEDIA_PAUSE:
                cmd = "PAUSE";
                break;
            case KeyEvent.KEYCODE_MEDIA_STOP:
                cmd = "STOP";
                break;
            case KeyEvent.KEYCODE_MEDIA_NEXT:
                cmd = "NEXT";
                break;
            case KeyEvent.KEYCODE_MEDIA_PREVIOUS:
                cmd = "PREV";
                break;
            case KeyEvent.KEYCODE_HEADSETHOOK:
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
                cmd = "TOGGLE";
                break;
            default:
                break;
        }
        if (cmd != null) Ctl.cmd(context.getApplicationContext(), cmd);
    }
}
