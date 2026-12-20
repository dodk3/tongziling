package com.liutiyun.music;

import android.os.Build;

/** OEM 识别与系统媒体卡策略。所有品牌共用标准 MediaSession，vivo/iQOO 默认隐藏重复通知卡。 */
public class Oem {
    private static String raw() {
        String m = Build.MANUFACTURER == null ? "" : Build.MANUFACTURER;
        String b = Build.BRAND == null ? "" : Build.BRAND;
        return (m + " " + b).toLowerCase();
    }

    public static boolean isVivo() {
        String s = raw();
        return s.contains("vivo") || s.contains("iqoo");
    }

    public static boolean isXiaomi() {
        String s = raw();
        return s.contains("xiaomi") || s.contains("redmi") || s.contains("poco");
    }

    public static boolean isOppo() {
        String s = raw();
        return s.contains("oppo") || s.contains("oneplus") || s.contains("realme") || s.contains("coloros");
    }

    public static boolean isHuawei() {
        String s = raw();
        return s.contains("huawei") || s.contains("honor");
    }

    public static boolean isSamsung() {
        return raw().contains("samsung");
    }

    public static String brandLabel() {
        if (isVivo()) return "vivo / iQOO";
        if (isXiaomi()) return "小米 / Redmi";
        if (isOppo()) return "OPPO / 一加 / realme";
        if (isHuawei()) return "华为 / 荣耀";
        if (isSamsung()) return "三星";
        String m = Build.MANUFACTURER;
        return m == null || m.isEmpty() ? "Android" : m;
    }

    /** 是否默认隐藏系统通知栏媒体卡：vivo 默认隐藏，其余默认显示；用户可在设置中强制显示/隐藏。 */
    public static boolean shouldHideCard(String mode) {
        if (Build.VERSION.SDK_INT < 26) return false;
        if ("hide".equals(mode)) return true;
        if ("show".equals(mode)) return false;
        return isVivo();
    }
}