package com.liutiyun.music;

import android.content.Context;
import android.content.Intent;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;

/** 原生控件（通知 / 小组件 / 媒体会话）向网页播放内核下发指令。 */
public class Ctl {
    public static WebView wv;
    private static final Handler MAIN = new Handler(Looper.getMainLooper());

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

    public static void evalJs(String js) {
        if (js != null) dispatch(js, 0);
    }

    public static void cmd(Context c, String action) {
        final String js = jsFor(action);
        if (js == null) return;

        if (wv != null) {
            dispatch(js, 0);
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

    /** 收藏 / 歌词依赖页面脚本已初始化；页面尚未 ready 时短重试，避免点击静默丢失。 */
    private static void dispatch(final String js, final int attempt) {
        final WebView w = wv;
        if (w == null) return;
        w.post(new Runnable() {
            @Override public void run() {
                try {
                    w.evaluateJavascript(js, value -> {
                        boolean ready = !"false".equals(value);
                        if (!ready && attempt < 10) {
                            MAIN.postDelayed(() -> dispatch(js, attempt + 1), 450);
                        }
                    });
                } catch (Exception e) {
                    if (attempt < 10) MAIN.postDelayed(() -> dispatch(js, attempt + 1), 450);
                }
            }
        });
    }

    public static String jsFor(String action) {
        if (action == null) return null;
        if ("TOGGLE".equals(action)) return "window.App&&App.toggle()";
        if ("PLAY".equals(action)) return "window.App&&App.audio&&App.audio.play()";
        if ("PAUSE".equals(action)) return "window.App&&App.audio&&App.audio.pause()";
        if ("STOP".equals(action)) return "window.App&&App.audio&&(App.audio.pause(),App.setSeek(0))";
        if ("NEXT".equals(action)) return "window.App&&App.next(false)";
        if ("PREV".equals(action)) return "window.App&&App.prev()";
        if ("FAV".equals(action) || "FAV_TOGGLE".equals(action)) {
            return "(function(){try{"
                    + "if(window.LiutiUI&&typeof LiutiUI.toggleFav==='function'){"
                    + "return LiutiUI.toggleFav()!==false;}return false;"
                    + "}catch(e){return false;}})()";
        }
        if ("FAV_ON".equals(action) || "FAV_OFF".equals(action)) {
            boolean on = "FAV_ON".equals(action);
            return "(function(){try{"
                    + "if(window.LiutiUI&&typeof LiutiUI.setFav==='function'){"
                    + "return LiutiUI.setFav(" + on + ")!==false;}"
                    + "if(window.LiutiUI&&typeof LiutiUI.toggleFav==='function'){"
                    + "var s=App.current();var has=!!(LiutiUI.isFav&&s&&LiutiUI.isFav(s));"
                    + "if(has!==" + on + ")LiutiUI.toggleFav();return true;}return false;"
                    + "}catch(e){return false;}})()";
        }
        if ("LYRIC".equals(action)) {
            return "(function(){try{"
                    + "if(window.LiutiFloat&&typeof LiutiFloat.toggle==='function'){"
                    + "LiutiFloat.toggle();return true;}return false;"
                    + "}catch(e){return false;}})()";
        }
        if ("DUCK".equals(action)) {
            return "(function(){try{var a=window.App&&App.audio;if(!a)return false;"
                    + "if(a._liutiPreDuck==null){a._liutiPreDuck=(window.App&&App.S&&typeof App.S.vol==='number')?App.S.vol:(a.volume||1);}"
                    + "a.volume=Math.max(0.03,Math.min(1,a._liutiPreDuck*0.22));return true;}catch(e){return false;}})()";
        }
        if ("UNDUCK".equals(action)) {
            return "(function(){try{var a=window.App&&App.audio;if(!a)return false;"
                    + "if(a._liutiPreDuck!=null){a.volume=a._liutiPreDuck;a._liutiPreDuck=null;}return true;}catch(e){return false;}})()";
        }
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
