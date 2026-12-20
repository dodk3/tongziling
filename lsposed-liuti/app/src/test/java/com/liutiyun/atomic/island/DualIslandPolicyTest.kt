package com.liutiyun.atomic.island

import com.liutiyun.atomic.protocol.BridgeProtocol
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DualIslandPolicyTest {
    private fun stale(
        main: String? = "BUSINESS_SUPER_X",
        right: Int = 102,
        side: String? = "BUSINESS_WALKMAN",
        source: String? = "com.vivo.musicwidgetmix",
        landing: String? = "com.liutiyun.music"
    ) = DualIslandPolicy.isStaleWave(main, right, side, source, landing)

    @Test fun railwayTextAndGateAreNotWaveTemplates() {
        assertTrue(stale(right = 102))
        assertTrue(stale(right = 5))
    }

    @Test fun systemChoosesWhichNonMusicTaskIsMain() {
        assertTrue(stale(main = "BUSINESS_TRANSPORT", right = 4))
        assertFalse(stale(main = null))
    }

    @Test fun neverReplaceAnIntendedWaveOrTheMainMusicTask() {
        assertFalse(stale(right = 1))
        assertFalse(stale(main = "BUSINESS_WALKMAN"))
    }

    @Test fun requireAnActualWalkmanSideFromTheSystemPlayer() {
        assertFalse(stale(side = null))
        assertFalse(stale(side = "BUSINESS_SUPER_X"))
        assertFalse(stale(source = null))
        assertFalse(stale(source = "com.liutiyun.music"))
    }

    @Test fun otherMusicAppsAreUnaffected() {
        assertFalse(stale(landing = BridgeProtocol.PKG_QQ_MUSIC))
        assertFalse(stale(landing = "com.netease.cloudmusic"))
        assertFalse(stale(landing = "com.tencent.qqmusiclite"))
        assertFalse(stale(landing = null))
    }
}
