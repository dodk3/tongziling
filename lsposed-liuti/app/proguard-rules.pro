-keep class com.liutiyun.atomic.xposed.LiutiEntry { *; }
-keep class * implements de.robv.android.xposed.IXposedHookLoadPackage { *; }
-keep class com.liutiyun.atomic.xposed.ModuleStatus { *; }
-keepclassmembers class com.liutiyun.atomic.xposed.ModuleStatus {
    public static *;
}
-dontwarn de.robv.android.xposed.**
