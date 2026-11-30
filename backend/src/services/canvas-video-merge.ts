/**
 * 画布多视频拼接：接受本地 static / canvas files / 公网 URL，按序 concat 成片。
 */
import fs from 'fs'
import path from 'path'
import { randomUUID } from 'crypto'
import { pipeline } from 'stream/promises'
import { createWriteStream } from 'fs'
import { Readable } from 'stream'
import { ffmpeg, checkFfmpegSuite } from '../utils/ffmpeg.js'
import { DATA_ROOT, STORAGE_ROOT } from '../utils/paths.js'
import { extractVideoPoster } from '../utils/video-poster.js'
import { logTaskError, logTaskStart, logTaskSuccess } from '../utils/task-logger.js'

const MAX_CLIPS = 40
const DOWNLOAD_TIMEOUT_MS = 120_000

function ensureDir(dir: string) {
  fs.mkdirSync(dir, { recursive: true })
}

function extFromUrl(url: string): string {
  try {
    const pathname = new URL(url, 'http://local').pathname
    const ext = path.extname(pathname).toLowerCase()
    if (['.mp4', '.mov', '.webm', '.m4v'].includes(ext)) return ext
  } catch { /* ignore */ }
  return '.mp4'
}

/** 把画布侧 URL 解析为本地绝对路径；远程则下载到 tempDir */
async function resolveToLocalFile(rawUrl: string, tempDir: string, index: number): Promise<string> {
  const url = String(rawUrl || '').trim()
  if (!url) throw new Error(`第 ${index + 1} 个视频地址为空`)

  // /static/... 或 static/...
  const staticMatch = url.match(/(?:^|\/)(static\/[^\s?#]+)/i)
  if (staticMatch) {
    const rel = staticMatch[1].replace(/^\/+/, '')
    const abs = path.join(DATA_ROOT, rel)
    if (!fs.existsSync(abs)) throw new Error(`本地视频不存在：${rel}`)
    return abs
  }

  // /canvas-api/files/xxx 或 /api/files/xxx
  const fileMatch = url.match(/\/(?:canvas-api|api)\/files\/([A-Za-z0-9._-]+)/)
  if (fileMatch) {
    const abs = path.join(DATA_ROOT, 'canvas', 'files', fileMatch[1])
    if (!fs.existsSync(abs)) throw new Error(`画布文件不存在：${fileMatch[1]}`)
    return abs
  }

  if (!/^https?:\/\//i.test(url)) {
    throw new Error(`无法识别的视频地址：${url.slice(0, 80)}`)
  }

  // 本机反代的 static：尽量转本地，避免自下载
  try {
    const u = new URL(url)
    if (u.pathname.startsWith('/static/')) {
      const abs = path.join(DATA_ROOT, u.pathname.replace(/^\//, ''))
      if (fs.existsSync(abs)) return abs
    }
  } catch { /* ignore */ }

  ensureDir(tempDir)
  const dest = path.join(tempDir, `clip_${String(index).padStart(3, '0')}_${randomUUID().slice(0, 8)}${extFromUrl(url)}`)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), DOWNLOAD_TIMEOUT_MS)
  try {
    const resp = await fetch(url, { signal: controller.signal })
    if (!resp.ok || !resp.body) {
      throw new Error(`下载视频失败 HTTP ${resp.status}`)
    }
    const nodeStream = Readable.fromWeb(resp.body as any)
    await pipeline(nodeStream, createWriteStream(dest))
    return dest
  } finally {
    clearTimeout(timer)
  }
}

async function probeMedia(filePath: string): Promise<{ hasAudio: boolean; duration: number }> {
  return new Promise((resolve) => {
    ffmpeg.ffprobe(filePath, (err, metadata) => {
      if (err) {
        resolve({ hasAudio: false, duration: 0 })
        return
      }
      const hasAudio = (metadata.streams || []).some((s) => s.codec_type === 'audio')
      const duration = Number(metadata.format?.duration) || 0
      resolve({ hasAudio, duration })
    })
  })
}

function getMergedDuration(filePath: string): Promise<number> {
  return new Promise((resolve) => {
    ffmpeg.ffprobe(filePath, (err, metadata) => {
      if (err) {
        resolve(0)
        return
      }
      const formatDur = Number(metadata.format?.duration) || 0
      const streamDurs = (metadata.streams || [])
        .map((s) => Number(s.duration) || 0)
        .filter((d) => d > 0)
      const candidates = [formatDur, ...streamDurs].filter((d) => d > 0)
      if (!candidates.length) {
        resolve(0)
        return
      }
      resolve(Math.round(Math.min(...candidates)))
    })
  })
}

export type MergeSubtitleClip = {
  /** 该镜对白句（已含「角色：内容」更好） */
  lines?: string[]
}

export type MergeCanvasVideosOptions = {
  burnSubtitles?: boolean
  /** 与 urls 等长；缺省按空对白处理 */
  clips?: MergeSubtitleClip[]
}

function formatAssTime(seconds: number): string {
  const safe = Math.max(0, Number(seconds) || 0)
  const h = Math.floor(safe / 3600)
  const m = Math.floor((safe % 3600) / 60)
  const s = Math.floor(safe % 60)
  const cs = Math.min(99, Math.round((safe - Math.floor(safe)) * 100))
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`
}

function escapeAssText(text: string): string {
  return String(text || '')
    .replace(/\\/g, '\\\\')
    .replace(/\{/g, '（')
    .replace(/\}/g, '）')
    .replace(/\r?\n/g, ' ')
    .trim()
}

/** 中文短剧字幕阅读节奏：约 4.2 字/秒，短句不拉满整镜 */
const SUB_CHARS_PER_SEC = 4.2
const SUB_MIN_LINE_SEC = 1.05
const SUB_MAX_LINE_SEC = 5.2
const SUB_LINE_GAP_SEC = 0.12
const SUB_LEAD_IN_SEC = 0.28
const SUB_TRAIL_SEC = 0.2

function estimateLineSeconds(line: string): number {
  const body = String(line || '')
    .replace(/^[^：:]{1,16}[：:]/, '')
    .trim() || String(line || '')
  const chars = Math.max(1, [...body].length)
  return Math.min(SUB_MAX_LINE_SEC, Math.max(SUB_MIN_LINE_SEC, chars / SUB_CHARS_PER_SEC + 0.2))
}

/**
 * 按字数估时长，不把短对白撑满整镜；超窗才等比压缩。
 * 返回相对本镜起点的 [start, end)。
 */
function packLinesInClip(duration: number, lines: string[]): Array<{ text: string; start: number; end: number }> {
  const safeDur = Math.max(0.1, duration || 0.1)
  const texts = lines.map((line) => escapeAssText(line)).filter(Boolean)
  if (!texts.length) return []

  const lead = Math.min(SUB_LEAD_IN_SEC, safeDur * 0.12)
  const trail = Math.min(SUB_TRAIL_SEC, safeDur * 0.08)
  const usable = Math.max(0.35, safeDur - lead - trail)
  const gap = texts.length > 1 ? SUB_LINE_GAP_SEC : 0
  const gapsTotal = gap * Math.max(0, texts.length - 1)

  let slots = texts.map((text) => estimateLineSeconds(text))
  let need = slots.reduce((sum, s) => sum + s, 0) + gapsTotal
  if (need > usable) {
    const scale = (usable - gapsTotal) / Math.max(0.01, need - gapsTotal)
    slots = slots.map((s) => Math.max(0.45, s * scale))
    need = slots.reduce((sum, s) => sum + s, 0) + gapsTotal
  }

  // 对白块靠前：留一点进画，剩余静默放片尾（比居中更像演戏节奏）
  let cursor = lead
  if (need < usable) {
    // 略向中后挪一点，避免全贴片头
    cursor = lead + Math.min((usable - need) * 0.35, usable * 0.18)
  }

  const packed: Array<{ text: string; start: number; end: number }> = []
  for (let i = 0; i < texts.length; i += 1) {
    const start = cursor
    const end = Math.min(safeDur - 0.04, start + slots[i])
    packed.push({ text: texts[i], start, end: Math.max(start + 0.35, end) })
    cursor = end + (i < texts.length - 1 ? gap : 0)
  }
  return packed
}

/** 竖屏短剧默认样式：底部居中、描边、避开底部安全区（时间轴相对本镜 0 起） */
function buildAssContentForClip(duration: number, lines: string[]): string {
  const header = `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Microsoft YaHei,56,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,3,0,2,60,60,160,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`
  const events = packLinesInClip(duration, lines).map((item) => (
    `Dialogue: 0,${formatAssTime(item.start)},${formatAssTime(item.end)},Default,,0,0,0,,${item.text}`
  ))
  return `${header}${events.join('\n')}\n`
}

function escapeAssFilterPath(filePath: string): string {
  return filePath
    .replace(/\\/g, '/')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
}

async function burnAssSubtitles(inputPath: string, assPath: string, outputPath: string): Promise<void> {
  const escaped = escapeAssFilterPath(assPath)
  await new Promise<void>((resolve, reject) => {
    ffmpeg(inputPath)
      .outputOptions([
        '-vf', `ass='${escaped}'`,
        '-c:v', 'libx264',
        '-preset', 'medium',
        '-crf', '23',
        '-c:a', 'copy',
        '-movflags', '+faststart',
      ])
      .output(outputPath)
      .on('end', () => resolve())
      .on('error', (err) => reject(err))
      .run()
  })
}

async function runConcat(absVideos: string[], outputPath: string): Promise<void> {
  const n = absVideos.length
  const mediaMeta = await Promise.all(absVideos.map(probeMedia))
  const filterParts: string[] = []
  const concatPads: string[] = []
  let lavfiCount = 0
  for (let i = 0; i < n; i++) {
    filterParts.push(
      `[${i}:v]fps=24,format=yuv420p,settb=AVTB,setpts=PTS-STARTPTS[v${i}]`,
    )
    if (mediaMeta[i].hasAudio) {
      filterParts.push(
        `[${i}:a]aformat=sample_rates=48000:channel_layouts=stereo,asetpts=PTS-STARTPTS[a${i}]`,
      )
    } else {
      const silentIdx = n + lavfiCount
      lavfiCount += 1
      filterParts.push(
        `[${silentIdx}:a]aformat=sample_rates=48000:channel_layouts=stereo,asetpts=PTS-STARTPTS[a${i}]`,
      )
    }
    concatPads.push(`[v${i}][a${i}]`)
  }
  const filterComplex = `${filterParts.join(';')};${concatPads.join('')}concat=n=${n}:v=1:a=1[v][a]`

  await new Promise<void>((resolve, reject) => {
    let cmd = ffmpeg()
    for (const abs of absVideos) cmd = cmd.input(abs)
    for (let i = 0; i < n; i++) {
      if (mediaMeta[i].hasAudio) continue
      const dur = Math.max(0.1, mediaMeta[i].duration || 1)
      cmd = cmd
        .input('anullsrc=channel_layout=stereo:sample_rate=48000')
        .inputOptions(['-f', 'lavfi', '-t', String(dur)])
    }
    cmd
      .complexFilter(filterComplex)
      .outputOptions([
        '-map', '[v]',
        '-map', '[a]',
        '-c:v', 'libx264',
        '-preset', 'medium',
        '-crf', '23',
        '-c:a', 'aac',
        '-ar', '48000',
        '-b:a', '192k',
        '-movflags', '+faststart',
      ])
      .output(outputPath)
      .on('end', () => resolve())
      .on('error', (err) => reject(err))
      .run()
  })
}

export async function mergeCanvasVideos(
  urls: string[],
  options: MergeCanvasVideosOptions = {},
): Promise<{ url: string; duration: number; clips: number; burnedSubtitles?: boolean }> {
  const list = (urls || []).map((u) => String(u || '').trim()).filter(Boolean)
  if (list.length < 2) throw new Error('至少需要 2 段视频才能拼接')
  if (list.length > MAX_CLIPS) throw new Error(`一次最多拼接 ${MAX_CLIPS} 段视频`)

  const suite = await checkFfmpegSuite()
  if (!suite.ffmpeg || !suite.ffprobe) {
    throw new Error('本机 ffmpeg 不可用，无法拼接视频。请检查 FFMPEG_BIN / FFPROBE_BIN 或重新安装依赖')
  }

  const burnSubtitles = Boolean(options.burnSubtitles)
  const subtitleClips: MergeSubtitleClip[] = Array.isArray(options.clips)
    ? options.clips.map((clip) => ({
      lines: Array.isArray(clip?.lines)
        ? clip.lines.map((line) => String(line || '').trim()).filter(Boolean)
        : [],
    }))
    : list.map(() => ({ lines: [] }))
  while (subtitleClips.length < list.length) subtitleClips.push({ lines: [] })

  const tempDir = path.join(STORAGE_ROOT, 'tmp', `canvas-merge-${randomUUID()}`)
  ensureDir(tempDir)
  logTaskStart('CanvasMerge', 'concat', {
    clips: list.length,
    burnSubtitles,
    dialogueClips: subtitleClips.filter((c) => c.lines?.length).length,
  })

  try {
    const absVideos: string[] = []
    for (let i = 0; i < list.length; i++) {
      absVideos.push(await resolveToLocalFile(list[i], tempDir, i))
    }

    const outputDir = path.join(STORAGE_ROOT, 'merged')
    ensureDir(outputDir)
    const outputFilename = `${randomUUID()}.mp4`
    const outputPath = path.join(outputDir, outputFilename)

    const hasAnyDialogue = subtitleClips.some((clip) => (clip.lines || []).length > 0)
    if (burnSubtitles && hasAnyDialogue) {
      // 逐镜烧录再拼接：避免整片 ASS 按预探测时长累加、与 fps=24 concat 漂移
      const burnedClips: string[] = []
      for (let i = 0; i < absVideos.length; i += 1) {
        const lines = subtitleClips[i]?.lines || []
        if (!lines.length) {
          burnedClips.push(absVideos[i])
          continue
        }
        const meta = await probeMedia(absVideos[i])
        const duration = Math.max(0.1, meta.duration || 0.1)
        const assPath = path.join(tempDir, `subs_${String(i).padStart(3, '0')}.ass`)
        const burnedPath = path.join(tempDir, `burned_${String(i).padStart(3, '0')}.mp4`)
        fs.writeFileSync(assPath, buildAssContentForClip(duration, lines), 'utf8')
        await burnAssSubtitles(absVideos[i], assPath, burnedPath)
        burnedClips.push(burnedPath)
      }
      await runConcat(burnedClips, outputPath)
    } else {
      await runConcat(absVideos, outputPath)
    }

    const duration = await getMergedDuration(outputPath)
    const mergedRelative = `static/merged/${outputFilename}`
    await extractVideoPoster(mergedRelative).catch(() => {})

    logTaskSuccess('CanvasMerge', 'concat', {
      output: mergedRelative,
      duration,
      clips: list.length,
      burnedSubtitles: burnSubtitles && hasAnyDialogue,
    })
    return {
      url: `/${mergedRelative}`,
      duration,
      clips: list.length,
      burnedSubtitles: burnSubtitles && hasAnyDialogue,
    }
  } catch (err: any) {
    logTaskError('CanvasMerge', 'concat', { error: err?.message || String(err) })
    throw err
  } finally {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true })
    } catch { /* ignore */ }
  }
}
