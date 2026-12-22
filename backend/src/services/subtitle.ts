/**
 * 分镜台词解析与 SRT / ASS 字幕生成
 * 台词来源：分镜 description 中的「角色名说：「台词」」与「旁白：内容」
 */

export interface DialogueSegment {
  speaker?: string
  text: string
}

export interface SubtitleCue {
  index: number
  startSec: number
  endSec: number
  speaker?: string
  text: string
}

export interface ShotSubtitleInput {
  storyboardNumber: number
  description?: string | null
  durationSec: number
}

const NON_SPEAKER_RE = /^(镜头\d+|分镜\d*|画面|动作|环境|氛围|气氛|情绪|光线|运镜|构图|色调|音效|配乐|音乐|BGM|景别|字幕|场景|地点|时间|提示|备注|说明|服装|道具|人物|角色|角色声线保持一致)$/i

const SPEAKER_VERB_SUFFIX_RE = /(?:冷笑一声道|冷哼一声道|冷笑一声|冷哼一声|沉声道|低声道|大声道|轻声道|怒声道|厉声道|颤声道|冷冷道|沉声说|低声说|大声说|轻声说|怒声说|厉声说|颤声说|冷冷说|说道|笑道|喝道|吼道|叹道|骂道|问道|答道|低吼|怒吼|大吼|大喊|高喊|惊呼|低语|嘀咕|开口|追问|质问|反问|回答|冷笑|轻笑|嘲笑|沉声|低声|大声|轻声|怒声|厉声|颤声|说|道|喊|问|答|喝|吼|骂|笑|叹)$/u

function normalizeSpeaker(raw?: string): string | undefined {
  if (!raw) return undefined
  let s = raw.trim()
  if (!s) return undefined
  const stripped = s.replace(SPEAKER_VERB_SUFFIX_RE, '').trim()
  if (stripped.length >= 1) s = stripped
  return s
}

/**
 * 从分镜画面描述中提取角色台词与旁白，兼容：
 * - 角色名说：「台词」 / 角色名说："台词" / 角色名（低声）：「台词」 / 角色名冷笑一声道：「台词」
 * - 无引号标准剧本格式：角色名：（冷笑）台词内容 / 角色名说：台词内容
 * - 旁白：「内容」 / 旁白：内容 / 画外音：内容 / OS：内容
 */
export function extractDialogueFromDescription(description?: string | null): DialogueSegment[] {
  if (!description || !description.trim()) return []
  const found: { pos: number; seg: DialogueSegment }[] = []
  const seenText = new Set<string>()
  const coveredRanges: Array<[number, number]> = []

  const isCovered = (pos: number) => coveredRanges.some(([s, e]) => pos >= s && pos < e)

  // 1. 带引号台词（支持括号神态 + 发声动词修饰）
  const quotedRe = /([^\s，。！？；：、【】\[\]()（）「」“”"'\n]{1,16})(?:（[^）]{0,16}）|\([^)]{0,16}\))?(?:说|道|喊|问|答|喝|吼|骂|笑|叹|嘀咕|开口)?\s*[：:]\s*[「“"]([^」”"\n]+)[」”"]/gu
  for (const m of description.matchAll(quotedRe)) {
    const rawSpeaker = normalizeSpeaker(m[1])
    const text = m[2]?.trim()
    if (!text || (rawSpeaker && NON_SPEAKER_RE.test(rawSpeaker))) continue
    if (seenText.has(text)) continue
    seenText.add(text)
    const start = m.index ?? 0
    coveredRanges.push([start, start + m[0].length])
    const isNarration = rawSpeaker === '旁白' || rawSpeaker === '画外音' || rawSpeaker === 'OS'
    found.push({ pos: start, seg: { speaker: isNarration ? undefined : rawSpeaker, text } })
  }

  // 2. 旁白 / 画外音 / OS（有无引号均可）
  const narrationRe = /(?:旁白|画外音|OS)\s*[：:]\s*[「“"]?([^」”"\n。！？!?【]+[。！？!?]?)[」”"]?/gu
  for (const m of description.matchAll(narrationRe)) {
    const start = m.index ?? 0
    if (isCovered(start)) continue
    const text = m[1]?.trim().replace(/[」”"]$/, '')
    if (!text || seenText.has(text)) continue
    seenText.add(text)
    coveredRanges.push([start, start + m[0].length])
    found.push({ pos: start, seg: { text } })
  }

  // 3. 无引号标准剧本格式：行首或句首「角色名：（神态）台词」或「角色名说：台词」
  const unquotedRe = /(?:^|[\n。！？!?])\s*([^\s，。！？；：、【】\[\]()（）「」“”"'\n]{1,12})(?:（[^）]{0,16}）|\([^)]{0,16}\))?(?:说|道|喊|问|答|喝|吼)?\s*[：:]\s*(?:（[^）]{0,16}）|\([^)]{0,16}\))?\s*([^\n「」“”"【]+)/gu
  for (const m of description.matchAll(unquotedRe)) {
    const start = m.index ?? 0
    if (isCovered(start)) continue
    const rawSpeaker = normalizeSpeaker(m[1])
    const text = m[2]?.trim()
    if (!rawSpeaker || !text || NON_SPEAKER_RE.test(rawSpeaker)) continue
    if (/^(?:镜头|S\d+|【)/.test(rawSpeaker)) continue
    if (seenText.has(text)) continue
    seenText.add(text)
    const isNarration = rawSpeaker === '旁白' || rawSpeaker === '画外音' || rawSpeaker === 'OS'
    found.push({ pos: start, seg: { speaker: isNarration ? undefined : rawSpeaker, text } })
  }

  return found.sort((a, b) => a.pos - b.pos).map(f => f.seg)
}

/**
 * 按镜头时长排布整集字幕时间轴。
 * fadeDurations[i] 为镜头 i 与 i+1 交接处的淡化重叠秒数（与拼接成片一致）；不传按硬切计算。
 * 每镜台词只排在该镜「不与相邻镜头重叠」的区间内，按字数比例分配时长。
 */
export function buildEpisodeSubtitleCues(
  shots: ShotSubtitleInput[],
  fadeDurations: number[] = [],
  includeSpeakerPrefix = false,
): SubtitleCue[] {
  const cues: SubtitleCue[] = []
  let shotStart = 0
  let cueIndex = 1

  shots.forEach((shot, i) => {
    const dur = Math.max(0.5, Number(shot.durationSec) || 5)
    const fadeIn = i > 0 ? (fadeDurations[i - 1] || 0) : 0
    const fadeOut = fadeDurations[i] || 0
    const lines = extractDialogueFromDescription(shot.description)
    if (lines.length) {
      const pad = Math.min(0.15, dur * 0.05)
      const usableStart = shotStart + fadeIn + pad
      const usableEnd = Math.max(usableStart + 0.3, shotStart + dur - fadeOut - pad)
      const totalSpan = usableEnd - usableStart
      const totalChars = lines.reduce((sum, l) => sum + Math.max(2, l.text.length), 0)

      let cursor = usableStart
      lines.forEach((line, idx) => {
        const weight = Math.max(2, line.text.length) / totalChars
        const segDur = idx === lines.length - 1 ? usableEnd - cursor : totalSpan * weight
        const end = Math.min(usableEnd, cursor + Math.max(0.4, segDur))
        cues.push({
          index: cueIndex++,
          startSec: Number(cursor.toFixed(3)),
          endSec: Number(end.toFixed(3)),
          speaker: line.speaker,
          text: includeSpeakerPrefix && line.speaker ? `${line.speaker}：${line.text}` : line.text,
        })
        cursor = end
      })
    }
    shotStart += dur - fadeOut
  })

  return cues
}

function formatSrtTimestamp(sec: number): string {
  const totalMs = Math.max(0, Math.round(sec * 1000))
  const h = Math.floor(totalMs / 3_600_000)
  const m = Math.floor((totalMs % 3_600_000) / 60_000)
  const s = Math.floor((totalMs % 60_000) / 1000)
  const ms = totalMs % 1000
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`
}

function formatAssTimestamp(sec: number): string {
  const totalCs = Math.max(0, Math.round(sec * 100))
  const h = Math.floor(totalCs / 360_000)
  const m = Math.floor((totalCs % 360_000) / 6000)
  const s = Math.floor((totalCs % 6000) / 100)
  const cs = totalCs % 100
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`
}

export function formatSrt(cues: SubtitleCue[]): string {
  if (!cues.length) return ''
  return cues
    .map(c => `${c.index}\n${formatSrtTimestamp(c.startSec)} --> ${formatSrtTimestamp(c.endSec)}\n${c.text}\n`)
    .join('\n')
}

export function formatAss(
  cues: SubtitleCue[],
  options: { width?: number; height?: number; title?: string } = {},
): string {
  const width = options.width || 720
  const height = options.height || 1280
  const isPortrait = height > width
  const fontSize = isPortrait ? Math.round(width * 0.052) : Math.round(height * 0.052)
  const marginV = isPortrait ? Math.round(height * 0.12) : Math.round(height * 0.065)

  const header = [
    '[Script Info]',
    `Title: ${(options.title || 'Lotus Shorts Subtitles').replace(/[\r\n]/g, ' ')}`,
    'ScriptType: v4.00+',
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Default,Microsoft YaHei,${fontSize},&H00FFFFFF,&H000000FF,&H00141414,&H64000000,1,0,0,0,100,100,0.5,0,1,2.6,1.0,2,40,40,${marginV},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ]

  const events = cues.map((c) => {
    const cleanText = c.text.replace(/\r?\n/g, '\\N').replace(/[{}]/g, '')
    const speaker = (c.speaker || '').replace(/,/g, ' ')
    return `Dialogue: 0,${formatAssTimestamp(c.startSec)},${formatAssTimestamp(c.endSec)},Default,${speaker},0,0,0,,${cleanText}`
  })

  return [...header, ...events, ''].join('\n')
}
