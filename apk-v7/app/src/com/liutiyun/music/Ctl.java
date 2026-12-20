package com.liutiyun.music;

import android.content.Context;
import android.content.Intent;
import android.webkit.WebView;

/** 原生控件（通知 / 小组件 / 媒体会话）向网页播放内核下发指令。 */
public class Ctl {
    public static WebView wv;

    public static void eval(final String js) {
        final WebView w = wv;
        if (w != null) {
            w.post(new Runnable() {
                @Override public void run() {
                    try { w.evaluateJavascript(js, null); } catch (Exception ignored) {}
                }
            });
        }
    }

    public static void cmd(Context c, String action) {
        String js = jsFor(action);
        if (js == null) return;

        if (wv != null) {
            eval(js);
            return;
        }
        /* 页面没起来：拉起 Activity，由它加载完成后补投 */
        try {
            Intent i = new Intent(c.getApplicationContext(), MainActivity.class);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            i.putExtra("cmd", action);
            c.getApplicationContext().startActivity(i);
        } catch (Exception ignored) {}
    }

    public static String jsFor(String action) {
        if (action == null) return null;
        if ("TOGGLE".equals(action)) return "window.App&&App.toggle()";
        if ("PLAY".equals(action)) return "window.App&&App.audio&&App.audio.play()";
        if ("PAUSE".equals(action)) return "window.App&&App.audio&&App.audio.pause()";
        if ("STOP".equals(action)) return "window.App&&App.audio&&(App.audio.pause(),App.setSeek(0))";
        if ("NEXT".equals(action)) return "window.App&&App.next(false)";
        if ("PREV".equals(action)) return "window.App&&App.prev()";
        if ("FAV".equals(action)) return "window.LiutiUI&&LiutiUI.toggleFav()";
        if ("LYRIC".equals(action)) return "window.LiutiFloat&&LiutiFloat.toggle()";
        if (action.startsWith("SEEK:")) {
            try {
                long ms = Long.parseLong(action.substring(5));
                if (ms < 0) ms = 0;
                return "window.App&&App.setSeek(" + (ms / 1000.0) + ")";
            } catch (Exception ignored) { return null; }
        }
        return null;
    }
}
