package com.liutiyun.atomic.lyric

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class QrcToLrcConverterTest {

    @Test
    fun convertsRealQqMusicQrcXmlToStandardLrc() {
        val sampleQrc = """
            <?xml version="1.0" encoding="utf-8"?>
            <QrcInfos>
            <QrcHeadInfo SaveTime="246" Version="100"/>
            <LyricInfo LyricCount="1">
            <Lyric_1 LyricType="1" LyricContent="[ti:三国恋 (电视剧《七剑下天山》主题曲)]
            [ar:Tank]
            [offset:0]
            [0,10600]三(0,1514)国(1514,1514)恋(3028,1514) (4542,1514)-(6056,1514) (7570,1514)Tank(9084,1514)
            [31825,2415]将(31825,369)军(32194,466) (32660,0)北(32660,157)方(32817,223)仓(33040,193)粮(33233,178)占(33411,349)据(33760,262)
            [34240,1520]
            [35760,2445]等(35760,211)待(35971,253)你(36224,160)光(36384,321)临(36705,1020)"/>
            </LyricInfo>
            </QrcInfos>
        """.trimIndent()

        val lrc = QrcToLrcConverter.toStandardLrc(sampleQrc)
        val expected = listOf(
            "[00:00.00]三国恋 - Tank",
            "[00:31.82]将军 北方仓粮占据",
            "[00:35.76]等待你光临"
        ).joinToString("\n")
        assertEquals(expected, lrc)
    }

    @Test
    fun unescapesXmlEntitiesAndPreservesRealParentheses() {
        val raw = """
            <Lyric_1 LyricType="1" LyricContent="[12500,2000]Rock(12500,300) &amp;(12800,200) Roll(13000,400) &quot;Live&quot;(13400,500) (Remix)(13900,400)
            [65430,1000]I&apos;m(65430,200) here(65630,300) &#60;3(65930,200)"/>
        """.trimIndent()

        val lrc = QrcToLrcConverter.toStandardLrc(raw)
        val expected = listOf(
            "[00:12.50]Rock & Roll \"Live\" (Remix)",
            "[01:05.43]I'm here <3"
        ).joinToString("\n")
        assertEquals(expected, lrc)
    }

    @Test
    fun passesThroughAndExpandsMultiTimestampStandardLrc() {
        val raw = """
            [ti:Song]
            [01:05.234]Second chorus
            [00:10.5][00:40.00]Repeated hook
            [00:05]Intro line
        """.trimIndent()

        val lrc = QrcToLrcConverter.toStandardLrc(raw)
        val expected = listOf(
            "[00:05.00]Intro line",
            "[00:10.50]Repeated hook",
            "[00:40.00]Repeated hook",
            "[01:05.23]Second chorus"
        ).joinToString("\n")
        assertEquals(expected, lrc)
    }

    @Test
    fun respectsMaxCharsOnLineBoundary() {
        val raw = """
            [1000,1000]Line(1000,500) One(1500,500)
            [2000,1000]Line(2000,500) Two(2500,500)
            [3000,1000]Line(3000,500) Three(3500,500)
        """.trimIndent()

        val lrc = QrcToLrcConverter.toStandardLrc(raw, maxChars = 38)
        assertEquals("[00:01.00]Line One\n[00:02.00]Line Two", lrc)
    }

    @Test
    fun returnsEmptyForBlankOrHeaderOnlyInput() {
        assertEquals("", QrcToLrcConverter.toStandardLrc(null))
        assertEquals("", QrcToLrcConverter.toStandardLrc("   "))
        assertEquals("", QrcToLrcConverter.toStandardLrc("[ti:Only Header]\n[ar:Nobody]"))
        assertTrue(QrcToLrcConverter.formatLrcTimestamp(125_678L) == "[02:05.67]")
    }
}
