package com.liutiyun.music;

import android.content.Context;
import android.content.Intent;
import android.os.Build;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * 厂商 / ROM 识别、系统版本与各家设置页跳转。
 *
 * 所有品牌共用标准 Android MediaSession + MediaStyle 通知：
 * - vivo / iQOO（OriginOS）：原子岛 / 原子随身听
 * - OPPO / 一加 / realme（ColorOS）：流体云 / 锁屏 / 控制中心 / 通知中心
 * - 三星（One UI）：Now Bar / 锁屏媒体播放器 / 通知栏
 * - 华为 / 荣耀（HarmonyOS 安卓兼容版 / EMUI / MagicOS）：播控中心 / 锁屏 / 通知栏
 * - 小米 / Redmi（HyperOS）：控制中心媒体卡 / 锁屏 / 通知栏
 *
 * 品牌差异只用于：默认通知卡策略、联动自检说明、自启动 / 省电设置跳转。
 * 不读取也不修改厂商私有白名单，不伪造原子岛 / 流体云 / Now Bar 的私有卡片与歌词。
 */
public class Oem {
    public static final String ORIGINOS = "originos";
    public static final String COLOROS = "coloros";
    public static final String ONEUI = "oneui";
    public static final String HARMONYOS = "harmonyos";
    public static final String HARMONY_NEXT = "harmony-next";
    public static final String HYPEROS = "hyperos";
    public static final String GENERIC = "generic";

    private static final class Info {
        String profile = GENERIC;
        String osName = "Android";
        String version = "";
    }

    private static volatile Info cachedInfo;
    private static volatile Map<String, String> cachedProps;

    /* ---------------- 品牌识别 ---------------- */

    private static String low(String s) {
        return s == null ? "" : s.toLowerCase(Locale.ROOT);
    }

    private static String raw() {
        return low(Build.MANUFACTURER) + " " + low(Build.BRAND);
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
        return s.contains("oppo") || s.contains("oneplus") || s.contains("realme")
                || s.contains("oplus") || s.contains("coloros");
    }

    public static boolean isHonor() {
        String s = raw();
        return s.contains("honor") || s.contains("hihonor");
    }

    public static boolean isHuawei() {
        String s = raw();
        return s.contains("huawei") || s.contains("honor") || s.contains("hihonor");
    }

    public static boolean isSamsung() {
        return raw().contains("samsung");
    }

    public static String brandLabel() {
        if (isVivo()) return "vivo / iQOO";
        if (isOppo()) return "OPPO / 一加 / realme";
        if (isSamsung()) return "三星 Galaxy";
        if (isHonor()) return "荣耀（安卓兼容）";
        if (isHuawei()) return "华为（HarmonyOS 安卓兼容版）";
        if (isXiaomi()) return "小米 / Redmi";
        String m = Build.MANUFACTURER;
        return m == null || m.isEmpty() ? "Android" : m;
    }

    /* ---------------- 系统属性（只读） ---------------- */

    private static Map<String, String> props() {
        Map<String, String> m = cachedProps;
        if (m != null) return m;
        synchronized (Oem.class) {
            if (cachedProps != null) return cachedProps;
            Map<String, String> out = new HashMap<String, String>();
            BufferedReader br = null;
            try {
                Process p = new ProcessBuilder("/system/bin/getprop").redirectErrorStream(true).start();
                br = new BufferedReader(new InputStreamReader(p.getInputStream()));
                String line;
                while ((line = br.readLine()) != null) {
                    if (line.length() < 4 || line.charAt(0) != '[') continue;
                    int a = line.indexOf(']');
                    int b = line.indexOf(':', a);
                    if (a <= 1 || b < 0) continue;
                    String k = line.substring(1, a);
                    String v = line.substring(b + 1).trim();
                    if (v.startsWith("[") && v.endsWith("]") && v.length() >= 2) {
                        v = v.substring(1, v.length() - 1);
                    }
                    if (v.length() > 0) out.put(k, v);
                }
                p.waitFor();
            } catch (Exception ignored) {
            } finally {
                try { if (br != null) br.close(); } catch (Exception ignored) {}
            }
            cachedProps = out;
            return out;
        }
    }

    private static String prop(String key) {
        String v = props().get(key);
        return v == null ? "" : v.trim();
    }

    private static String firstProp(String... keys) {
        for (String k : keys) {
            String v = prop(k);
            if (v.length() > 0) return v;
        }
        return "";
    }

    private static String stripPrefix(String v, String... prefixes) {
        String s = v == null ? "" : v.trim();
        for (String p : prefixes) {
            if (low(s).startsWith(low(p))) {
                s = s.substring(p.length()).trim();
                break;
            }
        }
        return s;
    }

    private static String cleanColorVersion(String v) {
        String s = v == null ? "" : v.trim();
        String l = low(s);
        if (l.startsWith("coloros_")) s = s.substring("coloros_".length()).trim();
        else if (l.startsWith("coloros")) s = s.substring("coloros".length()).trim();
        return s;
    }

    private static String oneUiVersion(String v) {
        try {
            int n = Integer.parseInt(v.trim());
            int major = n / 10000;
            int minor = (n % 10000) / 100;
            return major + "." + minor;
        } catch (Exception e) {
            return v == null ? "" : v.trim();
        }
    }

    /* ---------------- ROM 识别 ---------------- */

    private static Info detect() {
        Info i = cachedInfo;
        if (i != null) return i;
        synchronized (Oem.class) {
            if (cachedInfo != null) return cachedInfo;
            Info r = new Info();
            String display = prop("ro.vivo.os.build.display.id");
            String dl = low(display);
            String emui = prop("ro.build.version.emui");
            String emuiLow = low(emui);

            if (!prop("ro.mi.os.version.name").isEmpty() || !prop("ro.mi.os.version.code").isEmpty()) {
                r.profile = HYPEROS;
                r.osName = "HyperOS";
                String v = firstProp("ro.mi.os.version.name", "ro.mi.os.version.incremental");
                if (low(v).startsWith("os")) v = v.substring(2);
                r.version = v;
            } else if (!prop("ro.miui.ui.version.name").isEmpty() || !prop("ro.miui.ui.version.code").isEmpty()) {
                r.profile = HYPEROS;
                r.osName = "MIUI";
                r.version = firstProp("ro.miui.ui.version.name", "ro.miui.ui.version.code");
            } else if (!prop("ro.build.version.realmeui").isEmpty()) {
                r.profile = COLOROS;
                r.osName = "realme UI";
                r.version = prop("ro.build.version.realmeui");
            } else if (!prop("ro.build.version.oplusrom").isEmpty() || !prop("ro.build.version.opporom").isEmpty()) {
                r.profile = COLOROS;
                r.osName = "ColorOS";
                r.version = cleanColorVersion(firstProp("ro.build.version.oplusrom", "ro.build.version.opporom"));
            } else if (dl.contains("origin")) {
                r.profile = ORIGINOS;
                r.osName = "OriginOS";
                r.version = firstProp("ro.vivo.os.version", "ro.vivo.product.version");
            } else if (dl.contains("funtouch")) {
                r.profile = ORIGINOS;
                r.osName = "Funtouch OS";
                r.version = prop("ro.vivo.os.version");
            } else if (!prop("msc.config.magic.version").isEmpty() || !prop("ro.build.version.magic").isEmpty()) {
                r.profile = HARMONYOS;
                r.osName = "MagicOS";
                r.version = firstProp("msc.config.magic.version", "ro.build.version.magic");
            } else if (!prop("ro.product.anco.devicetype").isEmpty()
                    || !prop("ro.product.os.dist.anco.apiversion").isEmpty()
                    || !prop("ro.product.os.dist.anco.releasetype").isEmpty()) {
                r.profile = HARMONY_NEXT;
                r.osName = "HarmonyOS NEXT（安卓兼容环境）";
                r.version = prop("ro.sys.anco.product.software.version");
            } else if (!prop("ro.build.ohos.devicetype").isEmpty()
                    || !prop("persist.sys.ohos.osd.cloud.switch").isEmpty()) {
                r.profile = HARMONYOS;
                r.osName = "HarmonyOS";
                r.version = firstProp("hw_sc.build.platform.version", "ro.huawei.build.display.id");
            } else if (emuiLow.contains("magicui")) {
                r.profile = HARMONYOS;
                r.osName = "MagicUI";
                r.version = stripPrefix(emui, "MagicUI_", "MagicUI");
            } else if (emuiLow.contains("emotionui")) {
                r.profile = HARMONYOS;
                r.osName = "EMUI";
                r.version = stripPrefix(emui, "EmotionUI_", "EmotionUI");
            } else if (!prop("ro.build.version.oneui").isEmpty()) {
                r.profile = ONEUI;
                r.osName = "One UI";
                r.version = oneUiVersion(prop("ro.build.version.oneui"));
            } else if (!prop("ro.oxygen.version").isEmpty()) {
                r.profile = COLOROS;
                r.osName = "OxygenOS";
                r.version = prop("ro.oxygen.version");
            } else if (isVivo()) {
                r.profile = ORIGINOS;
                r.osName = "OriginOS";
                r.version = prop("ro.vivo.os.version");
            } else if (isOppo()) {
                r.profile = COLOROS;
                r.osName = "ColorOS";
            } else if (isSamsung()) {
                r.profile = ONEUI;
                r.osName = "One UI";
            } else if (isHonor()) {
                r.profile = HARMONYOS;
                r.osName = "MagicOS";
            } else if (isHuawei()) {
                r.profile = HARMONYOS;
                r.osName = "HarmonyOS / EMUI";
            } else if (isXiaomi()) {
                r.profile = HYPEROS;
                r.osName = "HyperOS";
            }
            cachedInfo = r;
            return r;
        }
    }

    public static String profile() { return detect().profile; }

    public static String osName() { return detect().osName; }

    public static String osVersion() {
        String v = detect().version;
        return v == null ? "" : v;
    }

    /** 例如：ColorOS V14.0.1 / One UI 7.0 / HarmonyOS 4.2.0。 */
    public static String osLabel() {
        Info i = detect();
        return i.version == null || i.version.length() == 0 ? i.osName : (i.osName + " " + i.version);
    }

    public static boolean isHarmonyNext() { return HARMONY_NEXT.equals(profile()); }

    /** 系统里会显示Fluid Cloud媒体卡的位置，用于自检页说明。 */
    public static String entryHint() {
        String p = profile();
        if (ORIGINOS.equals(p)) return "原子岛 / 原子随身听 / 锁屏 / 控制中心";
        if (COLOROS.equals(p)) return "流体云 / 锁屏 / 控制中心 / 通知中心";
        if (ONEUI.equals(p)) return "Now Bar / 锁屏媒体播放器 / 通知栏";
        if (HARMONYOS.equals(p)) return "播控中心 / 锁屏 / 通知栏";
        if (HYPEROS.equals(p)) return "控制中心媒体卡 / 锁屏 / 通知栏";
        return "锁屏 / 通知栏 / 系统媒体面板";
    }

    /** 是否默认隐藏系统通知栏媒体卡：仅 vivo 默认隐藏，其余默认显示；用户可在设置中强制显示/隐藏。 */
    public static boolean shouldHideCard(String mode) {
        if (Build.VERSION.SDK_INT < 26) return false;
        if ("hide".equals(mode)) return true;
        if ("show".equals(mode)) return false;
        return isVivo();
    }

    /* ---------------- 品牌设置页跳转候选（按新 ROM 优先，失败自动尝试下一个） ---------------- */

    private static Intent comp(String pkg, String cls) {
        Intent i = new Intent();
        i.setClassName(pkg, cls);
        return i;
    }

    private static Intent act(String action) {
        return new Intent(action);
    }

    /** 自启动 / 后台启动管理（三星没有自启动开关，对应电池与休眠应用页）。 */
    public static List<Intent> autoStartIntents() {
        List<Intent> list = new ArrayList<Intent>();
        String p = profile();
        if (COLOROS.equals(p)) {
            list.add(comp("com.oplus.battery", "com.oplus.startupapp.view.StartupAppListActivity"));
            list.add(act("com.oplus.battery.permission.startup.StartupAppListActivity"));
            list.add(comp("com.oplus.safecenter", "com.oplus.safecenter.startupapp.StartupAppListActivity"));
            list.add(comp("com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"));
            list.add(comp("com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity"));
            list.add(comp("com.oppo.safe", "com.oppo.safe.permission.startup.StartupAppListActivity"));
        } else if (HARMONYOS.equals(p)) {
            if (isHonor()) {
                list.add(comp("com.hihonor.systemmanager", "com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity"));
                list.add(comp("com.hihonor.systemmanager", "com.hihonor.systemmanager.appcontrol.activity.StartupAppControlActivity"));
            }
            list.add(comp("com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"));
            list.add(comp("com.huawei.systemmanager", "com.huawei.systemmanager.appcontrol.activity.StartupAppControlActivity"));
            list.add(comp("com.huawei.systemmanager", "com.huawei.systemmanager.optimize.bootstart.BootStartActivity"));
            list.add(act("huawei.intent.action.HSM_BOOTAPP_MANAGER"));
        } else if (ONEUI.equals(p)) {
            list.add(comp("com.samsung.android.lool", "com.samsung.android.sm.battery.ui.BatteryActivity"));
            list.add(act("com.samsung.android.sm.ACTION_BATTERY"));
            list.add(comp("com.samsung.android.lool", "com.samsung.android.sm.ui.battery.BatteryActivity"));
            list.add(comp("com.samsung.android.lool", "com.samsung.android.sm.battery.ui.usage.CheckableAppListActivity"));
            list.add(comp("com.samsung.android.sm_cn", "com.samsung.android.sm.ui.battery.BatteryActivity"));
            list.add(comp("com.samsung.android.sm", "com.samsung.android.sm.battery.ui.BatteryActivity"));
        } else if (ORIGINOS.equals(p)) {
            list.add(comp("com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"));
            list.add(comp("com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager"));
            list.add(comp("com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity"));
            list.add(act("com.iqoo.secure.BGSTARTUPMANAGER"));
        } else if (HYPEROS.equals(p)) {
            list.add(comp("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"));
        }
        return list;
    }

    /** 电池 / 耗电管理 / 后台运行管理页。 */
    public static List<Intent> powerIntents() {
        List<Intent> list = new ArrayList<Intent>();
        String p = profile();
        if (COLOROS.equals(p)) {
            list.add(comp("com.oplus.battery", "com.oplus.powermanager.fuelgaue.PowerUsageModelActivity"));
            list.add(comp("com.coloros.oppoguardelf", "com.coloros.powermanager.fuelgaue.PowerUsageModelActivity"));
            list.add(comp("com.coloros.oppoguardelf", "com.coloros.powermanager.fuelgaue.PowerConsumptionActivity"));
        } else if (ONEUI.equals(p)) {
            list.add(comp("com.samsung.android.lool", "com.samsung.android.sm.battery.ui.BatteryActivity"));
            list.add(act("com.samsung.android.sm.ACTION_BATTERY"));
            list.add(comp("com.samsung.android.lool", "com.samsung.android.sm.ui.battery.BatteryActivity"));
            list.add(comp("com.samsung.android.lool", "com.samsung.android.sm.battery.ui.usage.CheckableAppListActivity"));
            list.add(comp("com.samsung.android.sm_cn", "com.samsung.android.sm.ui.battery.BatteryActivity"));
            list.add(comp("com.samsung.android.sm", "com.samsung.android.sm.battery.ui.BatteryActivity"));
        } else if (HARMONYOS.equals(p)) {
            if (isHonor()) {
                list.add(comp("com.hihonor.systemmanager", "com.hihonor.systemmanager.optimize.process.ProtectActivity"));
            }
            list.add(comp("com.huawei.systemmanager", "com.huawei.systemmanager.optimize.process.ProtectActivity"));
        } else if (ORIGINOS.equals(p)) {
            list.add(comp("com.iqoo.powersaving", "com.iqoo.powersaving.PowerSavingManagerActivity"));
            list.add(comp("com.vivo.abe", "com.vivo.applicationbehaviorengine.ui.ExcessivePowerManagerActivity"));
        } else if (HYPEROS.equals(p)) {
            list.add(comp("com.miui.powerkeeper", "com.miui.powerkeeper.ui.HiddenAppsConfigActivity"));
            list.add(comp("com.miui.powerkeeper", "com.miui.powerkeeper.ui.HiddenAppsContainerManagementActivity"));
        }
        return list;
    }

    /** 依次尝试，返回是否成功拉起任意一个候选页。 */
    public static boolean startFirst(Context ctx, List<Intent> list) {
        if (ctx == null || list == null) return false;
        for (Intent i : list) {
            try {
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(i);
                return true;
            } catch (Exception ignored) {}
        }
        return false;
    }
}