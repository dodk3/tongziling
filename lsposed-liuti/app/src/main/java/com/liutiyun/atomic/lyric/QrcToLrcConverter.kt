package com.liutiyun.atomic.lyric

import com.liutiyun.atomic.protocol.BridgeProtocol
import java.util.Locale

/**
 * Pure-JVM converter normalizing QQ Music QRC XML, raw QRC lines, and standard LRC
 * into line-based `[MM:SS.xx]text` LRC consumed by VivoMusicWidgetMix's `lrc.e` parser.
 */
object QrcToLrcConverter {

    private val QRC_LINE_REGEX = Regex("^\\[(\\d+),\\s*(\\d+)](.*)$")
    private val QRC_WORD_TIMING_REGEX = Regex("\\(-?\\d+,-?\\d+(?:,-?\\d+)?\\)")
    private val LRC_LEADING_TIMESTAMPS_REGEX = Regex("^((?:\\[\\d{1,3}:\\d{2}(?:[.:]\\d{1,3})?])+)(.*)$")
    private val LRC_SINGLE_TIMESTAMP_REGEX = Regex("\\[(\\d{1,3}):(\\d{2})(?:[.:](\\d{1,3}))?]")
    private val NUMERIC_ENTITY_REGEX = Regex("&#(?:x([0-9a-fA-F]+)|(\\d+));")

    private data class TimedLine(val timeMs: Long, val order: Int, val text: String)

    /**
     * Converts raw QRC XML, raw QRC text, or LRC text into normalized `[MM:SS.xx]line` output.
     * Returns an empty string if no valid timestamped lyric lines can be extracted.
     */
    fun toStandardLrc(raw: String?, maxChars: Int = BridgeProtocol.MAX_LRC_CHARS): String {
        if (raw.isNullOrBlank()) return ""
        val extracted = extractQrcContentIfXml(raw)
        val unescaped = unescapeXmlEntities(extracted)
        val normalized = unescaped.replace("\r\n", "\n").replace('\r', '\n')

        val timedLines = ArrayList<TimedLine>(64)
        var order = 0
        for (rawLine in normalized.lineSequence()) {
            val line = rawLine.trim()
            if (line.isEmpty()) continue

            val qrcMatch = QRC_LINE_REGEX.matchEntire(line)
            if (qrcMatch != null) {
                val startMs = qrcMatch.groupValues[1].toLongOrNull() ?: continue
                val cleanText = stripQrcWordTimings(qrcMatch.groupValues[3])
                if (cleanText.isNotEmpty()) {
                    timedLines.add(TimedLine(startMs, order++, cleanText))
                }
                continue
            }

            val lrcMatch = LRC_LEADING_TIMESTAMPS_REGEX.matchEntire(line)
            if (lrcMatch != null) {
                val tagBlock = lrcMatch.groupValues[1]
                val body = stripQrcWordTimings(lrcMatch.groupValues[2])
                if (body.isEmpty()) continue
                for (tsMatch in LRC_SINGLE_TIMESTAMP_REGEX.findAll(tagBlock)) {
                    val minutes = tsMatch.groupValues[1].toLongOrNull() ?: continue
                    val seconds = tsMatch.groupValues[2].toLongOrNull() ?: continue
                    val frac = tsMatch.groupValues[3]
                    val millis = parseFractionToMillis(frac)
                    val totalMs = minutes * 60_000L + seconds * 1_000L + millis
                    timedLines.add(TimedLine(totalMs, order++, body))
                }
            }
        }

        if (timedLines.isEmpty()) return ""

        timedLines.sortWith(compareBy<TimedLine> { it.timeMs }.thenBy { it.order })

        val sb = StringBuilder(minOf(maxChars, timedLines.size * 32))
        for (entry in timedLines) {
            val formatted = formatLrcTimestamp(entry.timeMs) + entry.text
            val extraLen = if (sb.isEmpty()) formatted.length else formatted.length + 1
            if (sb.length + extraLen > maxChars) break
            if (sb.isNotEmpty()) sb.append('\n')
            sb.append(formatted)
        }
        return sb.toString()
    }

    internal fun extractQrcContentIfXml(raw: String): String {
        val attrIndex = raw.indexOf("LyricContent=")
        if (attrIndex < 0) return raw

        val quoteStart = attrIndex + "LyricContent=".length
        if (quoteStart >= raw.length) return raw
        val quoteChar = raw[quoteStart]
        if (quoteChar != '"' && quoteChar != '\'') return raw

        val contentStart = quoteStart + 1
        // Prefer the attribute closing delimiter before `/>` or `>` so any unescaped
        // quotes inside lyrics do not truncate the content prematurely.
        val selfCloseMarker = "$quoteChar/>"
        val selfCloseIdx = raw.lastIndexOf(selfCloseMarker)
        if (selfCloseIdx >= contentStart) {
            return raw.substring(contentStart, selfCloseIdx)
        }
        val tagCloseMarker = "$quoteChar>"
        val tagCloseIdx = raw.lastIndexOf(tagCloseMarker)
        if (tagCloseIdx >= contentStart) {
            return raw.substring(contentStart, tagCloseIdx)
        }
        val nextQuoteIdx = raw.indexOf(quoteChar, contentStart)
        return if (nextQuoteIdx >= contentStart) {
            raw.substring(contentStart, nextQuoteIdx)
        } else {
            raw.substring(contentStart)
        }
    }

    internal fun stripQrcWordTimings(body: String): String {
        if (body.isEmpty()) return ""
        return QRC_WORD_TIMING_REGEX.replace(body, "").trim()
    }

    internal fun unescapeXmlEntities(input: String): String {
        if (!input.contains('&')) return input
        var out = input
            .replace("&quot;", "\"")
            .replace("&apos;", "'")
            .replace("&lt;", "<")
            .replace("&gt;", ">")
        if (out.contains("&#")) {
            out = NUMERIC_ENTITY_REGEX.replace(out) { m ->
                val hex = m.groupValues[1]
                val dec = m.groupValues[2]
                val codePoint = if (hex.isNotEmpty()) hex.toIntOrNull(16) else dec.toIntOrNull(10)
                if (codePoint != null && Character.isValidCodePoint(codePoint)) {
                    String(Character.toChars(codePoint))
                } else {
                    m.value
                }
            }
        }
        // Unescape &amp; last to avoid double-unescaping sequences such as &amp;lt;.
        return out.replace("&amp;", "&")
    }

    internal fun formatLrcTimestamp(timeMs: Long): String {
        val clampedMs = timeMs.coerceAtLeast(0L)
        val totalCentis = clampedMs / 10L
        val minutes = totalCentis / 6000L
        val seconds = (totalCentis / 100L) % 60L
        val centis = totalCentis % 100L
        return String.format(Locale.US, "[%02d:%02d.%02d]", minutes, seconds, centis)
    }

    private fun parseFractionToMillis(frac: String): Long {
        if (frac.isEmpty()) return 0L
        val value = frac.toLongOrNull() ?: return 0L
        return when (frac.length) {
            1 -> value * 100L
            2 -> value * 10L
            else -> value.coerceAtMost(999L)
        }
    }
}
