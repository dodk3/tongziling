package com.liutiyun.atomic.island

import com.liutiyun.atomic.protocol.BridgeProtocol
import org.junit.Assert.*
import org.junit.Test

class IslandMediaPolicyTest {
    private val lite = BridgeProtocol.PKG_LIUTI
    private val normal = BridgeProtocol.PKG_QQ_MUSIC

    @Test fun onlyReadArtworkFromTheCurrentLiteSource() {
        assertTrue(IslandMediaPolicy.shouldReadCover(lite, lite, true))
        assertFalse(IslandMediaPolicy.shouldReadCover(lite, lite, false))
        assertFalse(IslandMediaPolicy.shouldReadCover(lite, normal, true))
        assertFalse(IslandMediaPolicy.shouldReadCover(lite, null, true))
        assertFalse(IslandMediaPolicy.shouldReadCover(normal, normal, true))
    }

    @Test fun followPlayPauseOnBothNewAndUpdatedNotifications() {
        for (operation in listOf(0, 1)) {
            assertEquals(1, IslandMediaPolicy.waveState(lite, operation, true))
            assertEquals(0, IslandMediaPolicy.waveState(lite, operation, false))
        }
    }

    @Test fun neverModifyRemovalOrOtherMusicSources() {
        assertNull(IslandMediaPolicy.waveState(lite, 2, true))
        assertNull(IslandMediaPolicy.waveState(lite, -1, true))
        assertNull(IslandMediaPolicy.waveState(normal, 1, true))
        assertNull(IslandMediaPolicy.waveState(null, 0, false))
    }
}
