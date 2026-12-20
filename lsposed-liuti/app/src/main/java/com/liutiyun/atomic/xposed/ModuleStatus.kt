package com.liutiyun.atomic.xposed

object ModuleStatus {
    @JvmStatic
    fun isModuleActive(): Boolean = false

    @JvmStatic
    fun getActiveVersion(): String = ""
}
