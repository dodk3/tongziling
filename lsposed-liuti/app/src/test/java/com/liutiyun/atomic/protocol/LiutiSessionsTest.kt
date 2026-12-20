package com.liutiyun.atomic.protocol

import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Test

class LiutiSessionsTest {
    private data class Session(val tag: String?, val hasMedia: Boolean)

    private val emptySdk = Session("QQMusicEdgeSdk", false)
    private val primary = Session("LiutiSession", false)
    private val playable = Session("另一播放会话", true)

    private fun select(vararg sessions: Session) =
        LiutiSessions.select(sessions.toList(), Session::tag, Session::hasMedia)

    @Test fun doNotSelectAnEmptySdkWhenSwitchingApps() {
        assertNull(select())
        assertNull(select(emptySdk))
        assertNull(select(emptySdk, Session(null, false)))
    }

    @Test fun attachToTheMainSessionEvenWhileStarting() {
        assertSame(primary, select(emptySdk, playable, primary))
        assertSame(primary, select(primary, emptySdk))
    }

    @Test fun respectTheSystemOrderAmongPlayableSessions() {
        val second = Session("另一播放源", true)
        assertSame(playable, select(emptySdk, playable, second))
        assertSame(second, select(second, playable))
    }
}
