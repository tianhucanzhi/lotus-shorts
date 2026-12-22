/**
 * 多段视频拼接：同场景硬切，跨场景短 xfade + acrossfade。
 * 集数导出与画布合并共用。
 */
import { ffmpeg } from '../utils/ffmpeg.js'

export const CROSS_SCENE_XFADE_SEC = 0.45
export const MIN_XFADE_SEC = 0.15

export type MediaProbe = {
  hasAudio: boolean
  duration: number
  width: number
  height: number
}

/** 场景键：number / string；两侧都空视为同场硬切 */
export type SceneKey = string | number | null | undefined

export async function probeMedia(filePath: string): Promise<MediaProbe> {
  return new Promise((resolve) => {
    ffmpeg.ffprobe(filePath, (err, metadata) => {
      if (err) {
        resolve({ hasAudio: false, duration: 0, width: 0, height: 0 })
        return
      }
      const streams = metadata.streams || []
      const hasAudio = streams.some(s => s.codec_type === 'audio')
      const video = streams.find(s => s.codec_type === 'video')
      const duration = Number(metadata.format?.duration) || 0
      resolve({
        hasAudio,
        duration,
        width: Number(video?.width) || 0,
        height: Number(video?.height) || 0,
      })
    })
  })
}

function normalizeSceneKey(key: SceneKey): string {
  if (key == null) return ''
  return String(key).trim()
}

function isCrossScene(a: SceneKey, b: SceneKey): boolean {
  const ka = normalizeSceneKey(a)
  const kb = normalizeSceneKey(b)
  if (!ka && !kb) return false
  return ka !== kb
}

function resolveTargetSize(mediaMeta: MediaProbe[]): { width: number; height: number } {
  const first = mediaMeta.find(m => m.width > 0 && m.height > 0)
  let width = first?.width || 720
  let height = first?.height || 1280
  width -= width % 2
  height -= height % 2
  return { width: Math.max(2, width), height: Math.max(2, height) }
}

/** 相邻镜头交接处的淡化时长（第 i 项为镜头 i 与 i+1 的重叠秒数，0 = 硬切） */
export function resolveFadeDurations(sceneKeys: SceneKey[], durations: number[]): number[] {
  const fades: number[] = []
  for (let i = 0; i < sceneKeys.length - 1; i++) {
    if (!isCrossScene(sceneKeys[i], sceneKeys[i + 1])) {
      fades.push(0)
      continue
    }
    const maxFade = Math.min(
      CROSS_SCENE_XFADE_SEC,
      durations[i] * 0.35,
      durations[i + 1] * 0.35,
    )
    fades.push(maxFade >= MIN_XFADE_SEC ? Number(maxFade.toFixed(3)) : 0)
  }
  return fades
}

type ClipGroup = { indices: number[]; duration: number }

function groupByHardCuts(durations: number[], fadeDurations: number[]): ClipGroup[] {
  const groups: ClipGroup[] = [{ indices: [0], duration: durations[0] }]
  for (let i = 0; i < fadeDurations.length; i++) {
    const next = i + 1
    if (fadeDurations[i] <= 0) {
      const g = groups[groups.length - 1]
      g.indices.push(next)
      g.duration += durations[next]
    } else {
      groups.push({ indices: [next], duration: durations[next] })
    }
  }
  return groups
}

function buildNormalizeFilters(
  n: number,
  mediaMeta: MediaProbe[],
  target: { width: number; height: number },
): { filterParts: string[]; lavfiCount: number } {
  const filterParts: string[] = []
  let lavfiCount = 0
  const { width: tw, height: th } = target
  for (let i = 0; i < n; i++) {
    filterParts.push(
      `[${i}:v]fps=24,scale=${tw}:${th}:force_original_aspect_ratio=decrease,pad=${tw}:${th}:(ow-iw)/2:(oh-ih)/2,format=yuv420p,settb=AVTB,setpts=PTS-STARTPTS[v${i}]`,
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
  }
  return { filterParts, lavfiCount }
}

function buildHardConcatFilter(
  n: number,
  mediaMeta: MediaProbe[],
  target: { width: number; height: number },
): { filterComplex: string; lavfiCount: number; xfadeCount: number } {
  const { filterParts, lavfiCount } = buildNormalizeFilters(n, mediaMeta, target)
  const concatPads: string[] = []
  for (let i = 0; i < n; i++) concatPads.push(`[v${i}][a${i}]`)
  return {
    filterComplex: `${filterParts.join(';')};${concatPads.join('')}concat=n=${n}:v=1:a=1[v][a]`,
    lavfiCount,
    xfadeCount: 0,
  }
}

function buildCrossSceneXfadeFilter(
  n: number,
  mediaMeta: MediaProbe[],
  durations: number[],
  fadeDurations: number[],
  target: { width: number; height: number },
): { filterComplex: string; lavfiCount: number; xfadeCount: number } {
  const { filterParts, lavfiCount } = buildNormalizeFilters(n, mediaMeta, target)
  const groups = groupByHardCuts(durations, fadeDurations)

  for (let g = 0; g < groups.length; g++) {
    const idxs = groups[g].indices
    if (idxs.length === 1) {
      const i = idxs[0]
      filterParts.push(`[v${i}]null[gv${g}]`)
      filterParts.push(`[a${i}]anull[ga${g}]`)
    } else {
      const pads = idxs.map(i => `[v${i}][a${i}]`).join('')
      filterParts.push(`${pads}concat=n=${idxs.length}:v=1:a=1[gv${g}][ga${g}]`)
    }
  }

  if (groups.length === 1) {
    filterParts.push(`[gv0]null[v]`)
    filterParts.push(`[ga0]anull[a]`)
    return { filterComplex: filterParts.join(';'), lavfiCount, xfadeCount: 0 }
  }

  let vLabel = 'gv0'
  let aLabel = 'ga0'
  let timeline = groups[0].duration
  let xfadeCount = 0

  for (let g = 1; g < groups.length; g++) {
    const prevLastIdx = groups[g - 1].indices[groups[g - 1].indices.length - 1]
    const fade = fadeDurations[prevLastIdx] || CROSS_SCENE_XFADE_SEC
    const offset = Math.max(0, Number((timeline - fade).toFixed(3)))
    const fadeFixed = Number(fade.toFixed(3))

    filterParts.push(
      `[${vLabel}][gv${g}]xfade=transition=fade:duration=${fadeFixed}:offset=${offset}[xfv${g}]`,
    )
    filterParts.push(
      `[${aLabel}][ga${g}]acrossfade=d=${fadeFixed}:c1=tri:c2=tri[xfa${g}]`,
    )
    vLabel = `xfv${g}`
    aLabel = `xfa${g}`
    timeline = timeline + groups[g].duration - fadeFixed
    xfadeCount += 1
  }

  filterParts.push(`[${vLabel}]null[v]`)
  filterParts.push(`[${aLabel}]anull[a]`)
  return { filterComplex: filterParts.join(';'), lavfiCount, xfadeCount }
}

function parseTimemarkSeconds(timemark: string | undefined): number {
  const raw = String(timemark || '').trim()
  if (!raw) return 0
  const parts = raw.split(':').map((p) => Number(p) || 0)
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2]
  if (parts.length === 2) return parts[0] * 60 + parts[1]
  return Number(raw) || 0
}

/**
 * 将多段本地视频拼到 outputPath。
 * sceneKeys 与 absVideos 对齐；缺省或全空则整段硬切（仍统一分辨率）。
 * onProgress：编码进度 0–100（基于预估成片时长）。
 */
export async function concatVideosWithCrossSceneXfade(
  absVideos: string[],
  outputPath: string,
  options: {
    sceneKeys?: SceneKey[]
    onProgress?: (percent: number) => void
  } = {},
): Promise<{ xfadeCount: number; fadeDurations: number[] }> {
  const n = absVideos.length
  if (n < 1) throw new Error('没有可拼接的视频')

  const mediaMeta = await Promise.all(absVideos.map(probeMedia))
  const durations = mediaMeta.map(m => Math.max(0.1, m.duration || 1))
  const sceneKeys = Array.from({ length: n }, (_, i) => options.sceneKeys?.[i] ?? null)
  const fadeDurations = n > 1 ? resolveFadeDurations(sceneKeys, durations) : []
  const xfadeJunctions = fadeDurations.filter(d => d > 0).length
  const target = resolveTargetSize(mediaMeta)
  const expectedOutSec = Math.max(
    0.1,
    durations.reduce((s, d) => s + d, 0) - fadeDurations.reduce((s, d) => s + d, 0),
  )

  const built = xfadeJunctions === 0
    ? buildHardConcatFilter(n, mediaMeta, target)
    : buildCrossSceneXfadeFilter(n, mediaMeta, durations, fadeDurations, target)

  const { filterComplex, xfadeCount } = built
  const onProgress = options.onProgress
  let lastReported = -1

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
      .on('progress', (p) => {
        if (!onProgress) return
        const fromPercent = Number(p?.percent)
        const fromTime = (parseTimemarkSeconds(p?.timemark) / expectedOutSec) * 100
        const raw = Number.isFinite(fromPercent) && fromPercent > 0 ? fromPercent : fromTime
        const pct = Math.max(0, Math.min(99, Math.round(raw)))
        if (pct < lastReported + 1 && pct < 99) return
        lastReported = pct
        try { onProgress(pct) } catch { /* ignore */ }
      })
      .on('end', () => resolve())
      .on('error', (err) => reject(err))
      .run()
  })

  if (onProgress) {
    try { onProgress(100) } catch { /* ignore */ }
  }

  return { xfadeCount, fadeDurations: fadeDurations.filter(d => d > 0) }
}
