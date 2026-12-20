package com.liutiyun.atomic.protocol

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotSame
import org.junit.Assert.assertSame
import org.junit.Test

class MusicSourceListsTest {
    private val lite = BridgeProtocol.PKG_LIUTI
    private val qq = BridgeProtocol.PKG_QQ_MUSIC
    private val other = "com.netease.cloudmusic"

    @Test fun hookOnlyVisiblePlayerAndIslandLists() {
        val methods = MusicSourceLists.displayMethods
        // 加入合作表 b 会让服务检查简洁版没有提供的专用接口，展开卡就只剩应用名。
        assertFalse("b" in methods.getValue("x7.v0"))
        assertEquals(listOf("d", "e"), methods.getValue("x7.v0"))
        assertEquals(listOf("s"), methods.getValue("com.vivo.musicwidgetmix.utils.MusicListUtils"))
    }

    @Test fun neverWriteBackToTheSystemList() {
        val shared = arrayListOf(qq, other)
        val shown = MusicSourceLists.withLiuti(shared)
        assertNotSame(shared, shown)
        assertEquals(listOf(qq, other), shared)
        assertEquals(listOf(qq, lite, other), shown)
        assertSame(shown, MusicSourceLists.withLiuti(shown))
    }

    @Test fun preserveExistingOrderWhenAlreadySupported() {
        val existing = listOf(lite, other, qq)
        assertSame(existing, MusicSourceLists.withLiuti(existing))
    }

    @Test fun appendWhenRegularQqMusicIsAbsent() {
        assertEquals(listOf(lite), MusicSourceLists.withLiuti(emptyList<String>()))
        assertEquals(listOf(other, lite), MusicSourceLists.withLiuti(listOf(other)))
    }
}
