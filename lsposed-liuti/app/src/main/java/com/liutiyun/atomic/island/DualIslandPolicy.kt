package com.liutiyun.atomic.island

import com.liutiyun.atomic.protocol.BridgeProtocol

/** 只在简洁版位于副岛、主岛本来不该画波形时，允许修正主岛右侧。 */
internal object DualIslandPolicy {
    private const val WALKMAN = "BUSINESS_WALKMAN"
    private const val WAVE_TEMPLATE = 1

    fun isStaleWave(
        mainBusiness: String?,
        mainRightTemplate: Int,
        sideBusiness: String?,
        sideSource: String?,
        sideLanding: String?
    ): Boolean = mainBusiness != null && mainBusiness != WALKMAN &&
        mainRightTemplate != WAVE_TEMPLATE &&
        sideBusiness == WALKMAN &&
        sideSource == BridgeProtocol.PKG_MUSICWIDGETMIX &&
        sideLanding == BridgeProtocol.PKG_LIUTI
}
