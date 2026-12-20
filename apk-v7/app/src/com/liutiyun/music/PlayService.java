package com.liutiyun.music;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.Rating;
import android.media.browse.MediaBrowser;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.service.media.MediaBrowserService;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;

/**
 * 前台播放服务：系统媒体会话 + MediaStyle 通知。
 * 通过标准 Android MediaSession 向锁屏 / 通知栏 / 控制中心 /
 * vivo 原子随身听·原子岛 / OPPO 流体云 / 华为媒体卡片 / 三星 Now Bar 提供同一套控制。
 */
public class PlayService extends MediaBrowserService {

    private static final String CH_ID = "liuti_play";
    private static final String BG_CH_ID = "liuti_bg_silent";
    private static final int NID = 73;
    private static final String PKG = "com.liutiyun.music";

    private static volatile PlayService instance;

    private static boolean isVivo() {
        return Oem.isVivo();
    }

    private MediaSession session;
    private final Handler main = new Handler(Looper.getMainLooper());
    private boolean started = false;
    private String coverUrl = "";
    private Bitmap coverBmp;
    private int coverLoading = 0;
    private boolean fallbackVisible = false;
    private AudioManager audioManager;
    private AudioManager.OnAudioFocusChangeListener focusListener;
    private AudioFocusRequest focusRequest;
    private boolean hasAudioFocus = false;
    private boolean resumeOnFocusGain = false;
    private boolean focusPauseIssued = false;
    private boolean duckedByFocus = false;
    private BroadcastReceiver noisyReceiver;
    private final Runnable updateRunnable = new Runnable() {
        @Override public void run() { updateAll(); }
    };
    private String notifSig = "";
    private String sessionMetaSig = "";
    private int lastPlayState = -1;
    private long lastPlaybackStatePush = 0L;
    private long lastPushedPosition = -1L;

    @Override
    public BrowserRoot onGetRoot(String clientPackageName, int clientUid, Bundle rootHints) {
        // 不提供可浏览曲库，但允许系统媒体浏览器绑定并读取 MediaSession。
        return new BrowserRoot("liuti_empty_root", null);
    }

    @Override
    public void onLoadChildren(String parentId, Result<List<MediaBrowser.MediaItem>> result) {
        result.sendResult(new ArrayList<MediaBrowser.MediaItem>());
    }

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        createChannel();
        initAudioFocus();
        registerNoisyReceiver();
        try {
            session = new MediaSession(this, "LiutiSession");
            session.setCallback(new MediaSession.Callback() {
                @Override public void onPlay() { Ctl.cmd(PlayService.this, "PLAY"); }
                @Override public void onPause() { Ctl.cmd(PlayService.this, "PAUSE"); }
                @Override public void onStop() { Ctl.cmd(PlayService.this, "PAUSE"); }
                @Override public void onSkipToNext() { Ctl.cmd(PlayService.this, "NEXT"); }
                @Override public void onSkipToPrevious() { Ctl.cmd(PlayService.this, "PREV"); }
                @Override public void onSeekTo(long pos) { Ctl.cmd(PlayService.this, "SEEK:" + pos); }
                @Override public void onSetRating(Rating rating) {
                    boolean rated = rating != null && rating.isRated();
                    boolean heart = false;
                    if (rated) {
                        try { heart = rating.hasHeart(); } catch (Exception ignored) {}
                    }
                    // 部分 ROM 初始化时会回调未评分；这不是用户点击，不能误触发收藏。
                    if (!rated) return;
                    Ctl.cmd(PlayService.this, heart ? "FAV_ON" : "FAV_OFF");
                }
                @Override public void onCustomAction(String action, Bundle extras) {
                    String a = action == null ? "" : action.toLowerCase();
                    if ("fav_on".equals(a) || "like_on".equals(a)) {
                        Ctl.cmd(PlayService.this, "FAV_ON");
                        return;
                    }
                    if ("fav_off".equals(a) || "like_off".equals(a)) {
                        Ctl.cmd(PlayService.this, "FAV_OFF");
                        return;
                    }
                    if (a.contains("fav") || a.contains("favorite") || a.contains("like")
                            || a.contains("collect") || a.contains("rating")) {
                        Boolean wanted = null;
                        if (extras != null) {
                            for (String key : new String[]{"favorite", "fav", "liked", "heart", "collected"}) {
                                if (extras.containsKey(key)) {
                                    Object v = extras.get(key);
                                    if (v instanceof Boolean) wanted = (Boolean) v;
                                    else if (v != null) wanted = "1".equals(String.valueOf(v)) || "true".equalsIgnoreCase(String.valueOf(v));
                                    break;
                                }
                            }
                        }
                        Ctl.cmd(PlayService.this, wanted == null ? "FAV" : (wanted ? "FAV_ON" : "FAV_OFF"));
                    }
                }
            });
            try {
                session.setFlags(MediaSession.FLAG_HANDLES_MEDIA_BUTTONS
                        | MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS);
                session.setRatingType(Rating.RATING_HEART);
                Intent open = new Intent(this, MainActivity.class);
                open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                int pif = PendingIntent.FLAG_UPDATE_CURRENT;
                if (Build.VERSION.SDK_INT >= 23) pif |= PendingIntent.FLAG_IMMUTABLE;
                session.setSessionActivity(PendingIntent.getActivity(this, 3, open, pif));
                setSessionToken(session.getSessionToken());
            } catch (Exception ignored) {}
            session.setActive(true);
        } catch (Exception ignored) {}
        refresh();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : null;
        if (action != null && !action.isEmpty()) Ctl.cmd(this, action);

        updateAll();
        return START_STICKY;
    }

    public static boolean isActive() { return instance != null; }
    public static boolean hasFocusNow() { return instance != null && instance.hasAudioFocus; }

    /** 设置页切换通知卡策略后立即生效。 */
    public static void reloadFromPrefs() {
        PlayService s = instance;
        if (s != null) {
            s.fallbackVisible = false;
            s.notifSig = "";
            s.sessionMetaSig = "";
            s.main.removeCallbacks(s.updateRunnable);
            s.updateAll();
        }
    }

    /** 首次启动用 startForegroundService；已在运行则只刷新卡片，不再重复拉起服务。 */
    public static void push(Context c) {
        PlayService s = instance;
        if (s != null) {
            s.refresh();
            return;
        }
        start(c);
    }

    public static void start(Context c) {
        try {
            Intent i = new Intent(c.getApplicationContext(), PlayService.class);
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i);
            else c.startService(i);
        } catch (Exception ignored) {}
    }

    private void refresh() {
        main.removeCallbacks(updateRunnable);
        main.postDelayed(updateRunnable, 90);
    }

    private void updateAll() {
        String url = Prefs.cover(PlayService.this);
        ensureCover(url);
        updateNotification();
        updateSession();
        syncAudioFocus(Prefs.playing(this));
    }

    /** 通知内容不含进度；同一首歌每秒的位置同步不重复 notify，避免系统媒体卡闪烁。 */
    private void updateNotification() {
        try {
            boolean hidden = !fallbackVisible && Oem.shouldHideCard(Prefs.cardMode(this));
            String sig;
            if (hidden) {
                // vivo 静默前台通道不展示歌词/收藏/封面，歌词刷新时无需反复 notify。
                sig = Prefs.cardMode(this) + "|hidden|" + fallbackVisible + '|' + Prefs.playing(this);
            } else {
                String coverState = coverBmp != null ? ("bmp:" + coverUrl)
                        : (coverLoading == 1 ? "loading:" + coverUrl : "none:" + coverUrl);
                sig = Prefs.cardMode(this) + '|' + hidden + '|' + fallbackVisible + '|'
                        + Prefs.title(this) + '|' + Prefs.artist(this) + '|' + Prefs.album(this) + '|'
                        + Prefs.playing(this) + '|' + Prefs.fav(this) + '|' + Prefs.line(this) + '|'
                        + coverState;
            }
            if (started && sig.equals(notifSig)) return;
            notifSig = sig;
            Notification n = buildNotification();
            if (!started) startForegroundOnce(n);
            else {
                NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
                if (nm != null) nm.notify(NID, n);
            }
        } catch (Exception ignored) {}
    }

    private void startForegroundOnce(Notification n) {
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                startForeground(NID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            } else {
                startForeground(NID, n);
            }
            started = true;
        } catch (Exception e) {
            try {
                // 极少数 ROM 不接受静默前台通道时，回退到可见低优先级通知。
                fallbackVisible = true;
                notifSig = "";
                Notification n2 = buildNotification();
                if (Build.VERSION.SDK_INT >= 29) {
                    startForeground(NID, n2, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
                } else {
                    startForeground(NID, n2);
                }
                started = true;
            } catch (Exception ignored) {}
        }
    }

    /** 拔出耳机 / 蓝牙断连时系统发出 ACTION_AUDIO_BECOMING_NOISY，自动暂停防止外放。 */
    private void registerNoisyReceiver() {
        try {
            noisyReceiver = new BroadcastReceiver() {
                @Override public void onReceive(Context context, Intent intent) {
                    if (intent == null || !AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction())) return;
                    if (Prefs.playing(PlayService.this)) Ctl.cmd(PlayService.this, "PAUSE");
                }
            };
            IntentFilter f = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
            if (Build.VERSION.SDK_INT >= 33) registerReceiver(noisyReceiver, f, Context.RECEIVER_NOT_EXPORTED);
            else registerReceiver(noisyReceiver, f);
        } catch (Exception ignored) {}
    }

    /** 系统音频焦点：播放时抢占，其他音乐 App 播放时让出并暂停；导航播报只压低音量。 */
    private void initAudioFocus() {
        try {
            audioManager = (AudioManager) getSystemService(AUDIO_SERVICE);
            focusListener = new AudioManager.OnAudioFocusChangeListener() {
                @Override public void onAudioFocusChange(int change) {
                    if (change == AudioManager.AUDIOFOCUS_GAIN) {
                        hasAudioFocus = true;
                        if (duckedByFocus) {
                            duckedByFocus = false;
                            Ctl.cmd(PlayService.this, "UNDUCK");
                        }
                        if (resumeOnFocusGain) {
                            resumeOnFocusGain = false;
                            focusPauseIssued = false;
                            Ctl.cmd(PlayService.this, "PLAY");
                        }
                    } else if (change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK) {
                        // 导航/提示音：不暂停，只把音量压到约 22%，播报结束后恢复。
                        if (Prefs.playing(PlayService.this)) {
                            duckedByFocus = true;
                            Ctl.cmd(PlayService.this, "DUCK");
                        }
                    } else if (change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
                        hasAudioFocus = false;
                        if (duckedByFocus) {
                            duckedByFocus = false;
                            Ctl.cmd(PlayService.this, "UNDUCK");
                        }
                        if (Prefs.playing(PlayService.this)) {
                            resumeOnFocusGain = true;
                            focusPauseIssued = true;
                            Ctl.cmd(PlayService.this, "PAUSE");
                        }
                    } else if (change == AudioManager.AUDIOFOCUS_LOSS) {
                        hasAudioFocus = false;
                        resumeOnFocusGain = false;
                        focusPauseIssued = false;
                        if (duckedByFocus) {
                            duckedByFocus = false;
                            Ctl.cmd(PlayService.this, "UNDUCK");
                        }
                        if (Prefs.playing(PlayService.this)) Ctl.cmd(PlayService.this, "PAUSE");
                        abandonFocus();
                    }
                }
            };
        } catch (Exception ignored) {}
    }

    private void syncAudioFocus(boolean playing) {
        // 播放内核是 WebView/Chromium，它会自行申请和释放 AudioFocus。
        // 原生 MediaSession 再申请一份会形成同 UID 双焦点客户端，部分 ROM 上会出现
        // “刚播放就被焦点丢失回调暂停 / 进度不走”的问题。这里不再抢焦点，也不主动 PAUSE。
    }

    @SuppressWarnings("deprecation")
    private int requestFocus() {
        if (audioManager == null || focusListener == null) return AudioManager.AUDIOFOCUS_REQUEST_FAILED;
        if (Build.VERSION.SDK_INT >= 26) {
            if (focusRequest == null) {
                AudioAttributes attrs = new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                        .build();
                focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                        .setAudioAttributes(attrs)
                        .setAcceptsDelayedFocusGain(false)
                        .setWillPauseWhenDucked(false)
                        .setOnAudioFocusChangeListener(focusListener)
                        .build();
            }
            return audioManager.requestAudioFocus(focusRequest);
        }
        return audioManager.requestAudioFocus(focusListener, AudioManager.STREAM_MUSIC,
                AudioManager.AUDIOFOCUS_GAIN);
    }

    @SuppressWarnings("deprecation")
    private void abandonFocus() {
        try {
            if (audioManager == null) return;
            if (Build.VERSION.SDK_INT >= 26) {
                if (focusRequest != null) {
                    audioManager.abandonAudioFocusRequest(focusRequest);
                    focusRequest = null;
                }
            } else if (focusListener != null) {
                audioManager.abandonAudioFocus(focusListener);
            }
            hasAudioFocus = false;
            resumeOnFocusGain = false;
            focusPauseIssued = false;
        } catch (Exception ignored) {}
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm == null) return;
            NotificationChannel ch = new NotificationChannel(
                    CH_ID, "播放控制", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("Fluid Cloud播放状态与控制");
            ch.setShowBadge(false);
            ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(ch);
            // vivo/iQOO：前台服务保活通道，系统原子卡由 MediaSession 提供，不再重复显示系统通知卡。
            NotificationChannel bg = new NotificationChannel(
                    BG_CH_ID, "后台播放保活", NotificationManager.IMPORTANCE_NONE);
            bg.setDescription("仅维持后台播放，不显示通知");
            bg.setShowBadge(false);
            bg.setLockscreenVisibility(Notification.VISIBILITY_SECRET);
            nm.createNotificationChannel(bg);
        }
    }

    private Notification buildNotification() {
        String title = Prefs.title(this);
        String artist = Prefs.artist(this);
        String album = Prefs.album(this);
        boolean playing = Prefs.playing(this);
        boolean fav = Prefs.fav(this);
        String line = Prefs.line(this);
        String text = artist == null ? "" : artist;
        if (line != null && line.trim().length() > 0) {
            String lyricLine = line.trim();
            if (lyricLine.length() > 72) lyricLine = lyricLine.substring(0, 72);
            text = text.length() == 0 ? lyricLine : text + " · " + lyricLine;
        }
        if (text.length() == 0) text = "Fluid Cloud";

        Intent open = new Intent(this, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) piFlags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent contentPi = PendingIntent.getActivity(this, 1, open, piFlags);

        boolean vivoHidden = !fallbackVisible && Oem.shouldHideCard(Prefs.cardMode(this));
        Notification.Builder b;
        if (vivoHidden) {
            // 只保留前台服务凭证；通知中心不再出现第二张音乐卡。
            b = new Notification.Builder(this, BG_CH_ID);
            b.setSmallIcon(R.drawable.ic_lyric)
                    .setContentTitle("Fluid Cloud")
                    .setContentText(playing ? "后台播放中" : "已暂停")
                    .setContentIntent(contentPi)
                    .setCategory(Notification.CATEGORY_SERVICE)
                    .setVisibility(Notification.VISIBILITY_SECRET)
                    .setOngoing(true)
                    .setOnlyAlertOnce(true)
                    .setShowWhen(false)
                    .setLocalOnly(true);
            return b.build();
        }
        if (Build.VERSION.SDK_INT >= 26) b = new Notification.Builder(this, CH_ID);
        else b = new Notification.Builder(this);

        b.setSmallIcon(R.drawable.ic_lyric)
                .setContentTitle(title)
                .setContentText(text)
                .setSubText(album == null || album.length() == 0 ? null : album)
                .setContentIntent(contentPi)
                .setCategory(Notification.CATEGORY_TRANSPORT)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setOngoing(playing)
                .setOnlyAlertOnce(true)
                .setShowWhen(false);
        if (coverBmp != null) b.setLargeIcon(coverBmp);

        b.addAction(fav ? R.drawable.ic_fav_on : R.drawable.ic_fav_off,
                fav ? "取消收藏" : "收藏", cmdPi(fav ? "FAV_OFF" : "FAV_ON", 20));
        b.addAction(android.R.drawable.ic_media_previous, "上一首", cmdPi("PREV", 21));
        b.addAction(playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
                playing ? "暂停" : "播放", cmdPi(playing ? "PAUSE" : "PLAY", 22));
        b.addAction(android.R.drawable.ic_media_next, "下一首", cmdPi("NEXT", 23));
        b.addAction(R.drawable.ic_lyric, "桌面歌词", cmdPi("LYRIC", 24));

        if (session != null) {
            try {
                Notification.MediaStyle style = new Notification.MediaStyle();
                style.setMediaSession(session.getSessionToken());
                // 紧凑态只保留上一首 / 播放暂停 / 下一首，收藏与歌词在展开态和 OEM 卡片中显示。
                style.setShowActionsInCompactView(1, 2, 3);
                b.setStyle(style);
            } catch (Exception ignored) {}
        }
        return b.build();
    }

    private void updateSession() {
        if (session == null) return;
        try {
            String title = Prefs.title(this);
            String artist = Prefs.artist(this);
            String album = Prefs.album(this);
            boolean playing = Prefs.playing(this);
            boolean fav = Prefs.fav(this);
            String lyricLine = Prefs.line(this);
            String cleanLine = lyricLine == null ? "" : lyricLine.trim();
            String sub = cleanLine.length() > 0 ? cleanLine : artist;
            String cardTitle = (artist != null && artist.trim().length() > 0)
                    ? title + " - " + artist : title;
            String lrcAll = Prefs.lrc(this);
            String lrc = lrcAll == null ? "" : lrcAll;
            String lrcId = Prefs.lrcId(this);
            long dur = Prefs.duration(this);
            long pos = Prefs.position(this);
            if (dur > 0 && pos > dur) pos = dur;
            if (pos < 0) pos = 0;

            int state = playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED;
            long now = SystemClock.elapsedRealtime();
            boolean stateChanged = state != lastPlayState;
            boolean seekJump = lastPushedPosition >= 0 && Math.abs(pos - lastPushedPosition) > 300;
            boolean stateTickDue = now - lastPlaybackStatePush >= 900;
            boolean shouldPushState = stateChanged || seekJump || stateTickDue
                    || lastPlaybackStatePush == 0L;

            String coverState = coverBmp != null ? ("bmp:" + coverUrl)
                    : (coverLoading == 1 ? "loading:" + coverUrl : "none:" + coverUrl);
            String metaSig = cardTitle + '|' + sub + '|' + artist + '|' + album + '|' + dur + '|'
                    + fav + '|' + cleanLine + '|' + lrcId + '|' + lrc.length() + '|' + lrc.hashCode()
                    + '|' + Prefs.lrcSeq(this) + '|' + coverState;
            boolean metaChanged = !metaSig.equals(sessionMetaSig);

            if (shouldPushState || metaChanged) {
                PlaybackState.Builder st = new PlaybackState.Builder()
                        .setActions(PlaybackState.ACTION_PLAY
                                | PlaybackState.ACTION_PAUSE
                                | PlaybackState.ACTION_PLAY_PAUSE
                                | PlaybackState.ACTION_STOP
                                | PlaybackState.ACTION_SKIP_TO_NEXT
                                | PlaybackState.ACTION_SKIP_TO_PREVIOUS
                                | PlaybackState.ACTION_SEEK_TO
                                | PlaybackState.ACTION_SET_RATING);
                try {
                    st.addCustomAction(new PlaybackState.CustomAction.Builder(
                            fav ? "FAV_OFF" : "FAV_ON",
                            fav ? "取消收藏" : "收藏",
                            fav ? R.drawable.ic_fav_on : R.drawable.ic_fav_off).build());
                } catch (Exception ignored) {}
                st.setState(state, pos, playing ? 1f : 0f, SystemClock.elapsedRealtime());
                session.setPlaybackState(st.build());
                lastPlayState = state;
                lastPlaybackStatePush = now;
                lastPushedPosition = pos;
            }

            if (metaChanged) {
                MediaMetadata.Builder md = new MediaMetadata.Builder()
                        // 对齐网易云样式：第一行「歌名 - 歌手」，第二行显示当前歌词，没有歌词时回退歌手。
                        .putString(MediaMetadata.METADATA_KEY_TITLE, cardTitle)
                        .putString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE, cardTitle)
                        .putString(MediaMetadata.METADATA_KEY_ARTIST, sub)
                        .putString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE, sub)
                        .putString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST, artist)
                        .putString(MediaMetadata.METADATA_KEY_ALBUM, album)
                        .putString(MediaMetadata.METADATA_KEY_DISPLAY_DESCRIPTION,
                                cleanLine.length() > 0 ? cleanLine : album)
                        .putLong(MediaMetadata.METADATA_KEY_DURATION, dur);
                if (sub != null && sub.length() > 0) {
                    try { md.putString("android.media.metadata.LYRIC", sub); } catch (Exception ignored) {}
                }
                if (lrc.length() > 0) {
                    try { md.putString("android.media.metadata.LRC", lrc); } catch (Exception ignored) {}
                }
                try {
                    md.putRating(MediaMetadata.METADATA_KEY_USER_RATING, Rating.newHeartRating(fav));
                } catch (Exception ignored) {}
                if (coverBmp != null) {
                    md.putBitmap(MediaMetadata.METADATA_KEY_ART, coverBmp);
                    md.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, coverBmp);
                    md.putBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON, coverBmp);
                }
                session.setMetadata(md.build());

                Bundle ex = new Bundle();
                ex.putString("ofm.song_id", lrcId.length() > 0 ? lrcId : title);
                ex.putString("ofm.title", cardTitle);
                ex.putBoolean("ofm.favorite", fav);
                ex.putString("ofm.lrc", lrc);
                ex.putString("lrc", lrc);
                ex.putString("lyric", lrc);
                ex.putString("lyrics", lrc);
                ex.putString("current_lyric", cleanLine);
                ex.putString("singleLyricText", cleanLine);
                ex.putLong("ofm.seq", Prefs.lrcSeq(this));
                try { session.setExtras(ex); } catch (Exception ignored) {}

                sessionMetaSig = metaSig;
            }

            if (metaChanged || shouldPushState) session.setActive(true);
        } catch (Exception ignored) {}
    }

    /** 异步拉取封面并缓存同一 URL，避免每次进度刷新都重新下载。 */
    private void ensureCover(final String url) {
        final String u = url == null ? "" : url.trim();
        if (u.equals(coverUrl) && (coverBmp != null || u.length() == 0 || coverLoading == 1)) return;
        coverUrl = u;
        coverBmp = null;
        coverLoading = 0;
        if (u.length() == 0) return;
        if (!u.matches("(?i)^https?://.*")) return;
        coverLoading = 1;
        new Thread(new Runnable() {
            @Override public void run() {
                final Bitmap bmp = downloadCover(u);
                main.post(new Runnable() {
                    @Override public void run() {
                        coverLoading = 0;
                        if (!coverUrl.equals(u)) return;
                        coverBmp = bmp;
                        // 封面到位后再刷一次通知与会话
                        updateAll();
                    }
                });
            }
        }, "liuti-cover").start();
    }

    private Bitmap downloadCover(String u) {
        HttpURLConnection conn = null;
        InputStream in = null;
        try {
            URL url = new URL(u);
            conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(8000);
            conn.setInstanceFollowRedirects(true);
            conn.setRequestProperty("User-Agent", "Mozilla/5.0 LiutiMusic/8.11.0");
            conn.connect();
            if (conn.getResponseCode() < 200 || conn.getResponseCode() >= 300) return null;
            in = conn.getInputStream();
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n, total = 0;
            while ((n = in.read(buf)) > 0) {
                total += n;
                if (total > 4 * 1024 * 1024) return null;
                bos.write(buf, 0, n);
            }
            byte[] data = bos.toByteArray();
            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(data, 0, data.length, opts);
            int sample = 1;
            int max = Math.max(opts.outWidth, opts.outHeight);
            while (max / sample > 640) sample *= 2;
            opts.inJustDecodeBounds = false;
            opts.inSampleSize = sample;
            return BitmapFactory.decodeByteArray(data, 0, data.length, opts);
        } catch (Exception e) {
            return null;
        } finally {
            try { if (in != null) in.close(); } catch (Exception ignored) {}
            if (conn != null) conn.disconnect();
        }
    }

    private PendingIntent cmdPi(String cmd, int code) {
        Intent i = new Intent(this, CmdReceiver.class).setAction(PKG + "." + cmd);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(this, code, i, flags);
    }

    @Override
    public void onDestroy() {
        if (instance == this) instance = null;
        if (noisyReceiver != null) {
            try { unregisterReceiver(noisyReceiver); } catch (Exception ignored) {}
            noisyReceiver = null;
        }
        abandonFocus();
        if (session != null) {
            try { session.setActive(false); session.release(); } catch (Exception ignored) {}
        }
        super.onDestroy();
    }
}
