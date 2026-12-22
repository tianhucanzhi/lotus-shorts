/**
 * 剪映专业版草稿包导出（ZIP）
 * - draft_content.json：视频轨（按分镜顺序硬切）+ 台词字幕轨
 * - draft_meta_info.json
 * - Resources/：分镜视频
 * - subtitles.srt：外挂字幕备份
 * ZIP 为 Store 模式（视频已压缩），逐文件写入临时文件，避免整包驻留内存
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { eq } from 'drizzle-orm'
import { db, schema } from '../db/index.js'
import { getAbsolutePath } from '../utils/storage.js'
import { probeMedia } from './ffmpeg-xfade-concat.js'
import { buildEpisodeSubtitleCues, formatSrt } from './subtitle.js'

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
    table[i] = c >>> 0
  }
  return table
})()

function crc32Update(crc: number, buf: Buffer): number {
  for (let i = 0; i < buf.length; i++) crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8)
  return crc
}

function fileCrc32(filePath: string): number {
  const fd = fs.openSync(filePath, 'r')
  const chunk = Buffer.alloc(1 << 20)
  let crc = 0xffffffff
  try {
    let n: number
    while ((n = fs.readSync(fd, chunk, 0, chunk.length, null)) > 0) crc = crc32Update(crc, chunk.subarray(0, n))
  } finally {
    fs.closeSync(fd)
  }
  return (crc ^ 0xffffffff) >>> 0
}

type ZipSource = { name: string; data: Buffer } | { name: string; filePath: string }

const ZIP32_LIMIT = 0xffffffff

/** 写出 Store 模式 ZIP（不支持 ZIP64，单包需小于 4GB） */
function writeZipFile(outPath: string, sources: ZipSource[]) {
  const fd = fs.openSync(outPath, 'w')
  const central: Buffer[] = []
  let offset = 0
  try {
    for (const src of sources) {
      const nameBuf = Buffer.from(src.name.replace(/\\/g, '/'), 'utf8')
      const size = 'data' in src ? src.data.length : fs.statSync(src.filePath).size
      const sum = 'data' in src ? (crc32Update(0xffffffff, src.data) ^ 0xffffffff) >>> 0 : fileCrc32(src.filePath)
      if (offset + 30 + nameBuf.length + size > ZIP32_LIMIT) throw new Error('导出内容超过 4GB，请分批勾选镜头导出')

      const local = Buffer.alloc(30)
      local.writeUInt32LE(0x04034b50, 0)
      local.writeUInt16LE(20, 4)
      local.writeUInt16LE(0x0800, 6) // UTF-8 文件名
      local.writeUInt16LE(0, 8) // Store
      local.writeUInt16LE(0, 10)
      local.writeUInt16LE(0x5421, 12)
      local.writeUInt32LE(sum, 14)
      local.writeUInt32LE(size, 18)
      local.writeUInt32LE(size, 22)
      local.writeUInt16LE(nameBuf.length, 26)
      local.writeUInt16LE(0, 28)
      fs.writeSync(fd, local)
      fs.writeSync(fd, nameBuf)
      if ('data' in src) {
        fs.writeSync(fd, src.data)
      } else {
        const rfd = fs.openSync(src.filePath, 'r')
        const chunk = Buffer.alloc(1 << 20)
        try {
          let n: number
          while ((n = fs.readSync(rfd, chunk, 0, chunk.length, null)) > 0) fs.writeSync(fd, chunk, 0, n)
        } finally {
          fs.closeSync(rfd)
        }
      }

      const ch = Buffer.alloc(46)
      ch.writeUInt32LE(0x02014b50, 0)
      ch.writeUInt16LE(20, 4)
      ch.writeUInt16LE(20, 6)
      ch.writeUInt16LE(0x0800, 8)
      ch.writeUInt16LE(0, 10)
      ch.writeUInt16LE(0, 12)
      ch.writeUInt16LE(0x5421, 14)
      ch.writeUInt32LE(sum, 16)
      ch.writeUInt32LE(size, 20)
      ch.writeUInt32LE(size, 24)
      ch.writeUInt16LE(nameBuf.length, 28)
      ch.writeUInt32LE(offset, 42)
      central.push(ch, nameBuf)
      offset += 30 + nameBuf.length + size
    }

    const centralBuf = Buffer.concat(central)
    const eocd = Buffer.alloc(22)
    eocd.writeUInt32LE(0x06054b50, 0)
    eocd.writeUInt16LE(sources.length, 8)
    eocd.writeUInt16LE(sources.length, 10)
    eocd.writeUInt32LE(centralBuf.length, 12)
    eocd.writeUInt32LE(offset, 16)
    fs.writeSync(fd, centralBuf)
    fs.writeSync(fd, eocd)
  } finally {
    fs.closeSync(fd)
  }
}

const upperUuid = () => crypto.randomUUID().toUpperCase()
const secToUs = (sec: number) => Math.max(100_000, Math.round(sec * 1_000_000))

function resolveCanvas(aspectRatio: string | null | undefined, resolution: string | null | undefined, probe?: { width: number; height: number }) {
  if (probe?.width && probe?.height) return { width: probe.width, height: probe.height }
  const portrait = aspectRatio === '9:16'
  const tier = String(resolution || '480p').toLowerCase()
  const long = tier === '1080p' ? 1920 : tier === '480p' ? 854 : 1280
  const short = tier === '1080p' ? 1080 : tier === '480p' ? 480 : 720
  return portrait ? { width: short, height: long } : { width: long, height: short }
}

/** 生成剪映草稿 ZIP 到临时文件，调用方负责发送后删除 */
export async function exportEpisodeJianyingDraft(
  episodeId: number,
  storyboardIds?: number[],
): Promise<{ filename: string; zipPath: string }> {
  const [episode] = await db.select().from(schema.episodes).where(eq(schema.episodes.id, episodeId))
  if (!episode) throw new Error('剧集不存在')
  const [drama] = await db.select().from(schema.dramas).where(eq(schema.dramas.id, episode.dramaId))

  let storyboards = (await db.select().from(schema.storyboards)
    .where(eq(schema.storyboards.episodeId, episodeId))
    .orderBy(schema.storyboards.storyboardNumber))
    .filter(sb => !sb.deletedAt)
  if (storyboardIds?.length) {
    const allow = new Set(storyboardIds.map(Number))
    storyboards = storyboards.filter(sb => allow.has(sb.id))
  }

  const clips = storyboards
    .map(sb => ({ sb, relUrl: sb.videoUrl || sb.composedVideoUrl || '' }))
    .filter(c => c.relUrl && fs.existsSync(getAbsolutePath(c.relUrl)))
  if (!clips.length) throw new Error('当前剧集还没有已生成的分镜视频，请先生成视频再导出剪映草稿')

  const probes = await Promise.all(clips.map(c => probeMedia(getAbsolutePath(c.relUrl))))
  const durations = probes.map((p, i) => (p.duration > 0 ? p.duration : (clips[i].sb.duration || 5)))
  const canvas = resolveCanvas(drama?.aspectRatio, episode.resolution, probes.find(p => p.width && p.height))

  const draftId = upperUuid()
  const draftFolder = `${(drama?.title || 'LotusShorts').replace(/[\\/:*?"<>|\s]/g, '_')}_EP${String(episode.episodeNumber).padStart(2, '0')}`
  const sources: ZipSource[] = []
  const videoMaterials: any[] = []
  const speedMaterials: any[] = []
  const videoSegments: any[] = []
  let timelineUs = 0

  clips.forEach((clip, idx) => {
    const ext = path.extname(clip.relUrl) || '.mp4'
    const resRelName = `Resources/shot_${String(clip.sb.storyboardNumber).padStart(3, '0')}${ext}`
    sources.push({ name: `${draftFolder}/${resRelName}`, filePath: getAbsolutePath(clip.relUrl) })

    const matId = upperUuid()
    const speedId = upperUuid()
    const durUs = secToUs(durations[idx])
    speedMaterials.push({
      id: speedId,
      mode: 0,
      speed: 1.0,
      type: 'speed',
      curve_speed: null,
    })
    videoMaterials.push({
      id: matId,
      type: 'video',
      path: `##_draftpath_placeholder_0E685133-18CE-45ED-8CB8-2904A212EC80_##/${resRelName}`,
      material_name: `S${clip.sb.storyboardNumber}_${clip.sb.title || '分镜'}`,
      width: probes[idx].width || canvas.width,
      height: probes[idx].height || canvas.height,
      duration: durUs,
      has_audio: probes[idx].hasAudio,
      crop: {
        lower_left_x: 0.0, lower_left_y: 1.0,
        lower_right_x: 1.0, lower_right_y: 1.0,
        upper_left_x: 0.0, upper_left_y: 0.0,
        upper_right_x: 1.0, upper_right_y: 0.0,
      },
    })
    videoSegments.push({
      id: upperUuid(),
      material_id: matId,
      extra_material_refs: [speedId],
      visible: true,
      speed: 1.0,
      volume: 1.0,
      render_index: 0,
      enable_adjust: true,
      enable_color_curves: true,
      enable_color_wheels: true,
      enable_lut: true,
      clip: {
        alpha: 1.0,
        flip: { horizontal: false, vertical: false },
        rotation: 0.0,
        scale: { x: 1.0, y: 1.0 },
        transform: { x: 0.0, y: 0.0 },
      },
      source_timerange: { start: 0, duration: durUs },
      target_timerange: { start: timelineUs, duration: durUs },
    })
    timelineUs += durUs
  })

  // 草稿视频轨为硬切排布，字幕不扣淡化重叠
  const cues = buildEpisodeSubtitleCues(clips.map((c, idx) => ({
    storyboardNumber: c.sb.storyboardNumber,
    description: c.sb.description,
    durationSec: durations[idx],
  })))

  const textMaterials: any[] = []
  const textSegments: any[] = []
  for (const cue of cues) {
    const textMatId = upperUuid()
    textMaterials.push({
      id: textMatId,
      type: 'subtitle',
      content: JSON.stringify({
        text: cue.text,
        styles: [{
          fill: { content: { solid: { color: [1, 1, 1] } } },
          size: 8,
          strokes: [{ content: { solid: { color: [0, 0, 0] } }, width: 0.08 }],
          range: [0, cue.text.length],
        }],
      }),
    })
    textSegments.push({
      id: upperUuid(),
      material_id: textMatId,
      extra_material_refs: [],
      visible: true,
      speed: 1.0,
      render_index: 14000,
      target_timerange: {
        start: Math.round(cue.startSec * 1_000_000),
        duration: Math.max(200_000, Math.round((cue.endSec - cue.startSec) * 1_000_000)),
      },
      clip: {
        alpha: 1.0,
        flip: { horizontal: false, vertical: false },
        rotation: 0.0,
        scale: { x: 1.0, y: 1.0 },
        transform: { x: 0.0, y: -0.78 },
      },
    })
  }

  const draftContent = {
    id: draftId,
    version: 360000,
    fps: 30.0,
    duration: timelineUs,
    canvas_config: {
      width: canvas.width,
      height: canvas.height,
      ratio: canvas.height > canvas.width ? '9:16' : '16:9',
    },
    materials: {
      videos: videoMaterials,
      texts: textMaterials,
      speeds: speedMaterials,
      audios: [],
      stickers: [],
      canvases: [],
      effects: [],
      transitions: [],
      audio_fades: [],
      sound_channel_mappings: [],
      vocal_beautifys: [],
      material_animations: [],
    },
    tracks: [
      { id: upperUuid(), type: 'video', attribute: 0, flag: 0, segments: videoSegments },
      ...(textSegments.length ? [{ id: upperUuid(), type: 'text', attribute: 0, flag: 0, segments: textSegments }] : []),
    ],
  }
  const nowUs = Date.now() * 1000
  const draftMetaInfo = {
    draft_id: draftId,
    draft_name: draftFolder,
    draft_fold_path: '',
    tm_draft_create: nowUs,
    tm_draft_modified: nowUs,
    tm_duration: timelineUs,
    draft_materials: [{ type: 0, value: [] }],
  }

  const draftContentBuf = Buffer.from(JSON.stringify(draftContent, null, 2), 'utf8')
  sources.push({ name: `${draftFolder}/draft_content.json`, data: draftContentBuf })
  sources.push({ name: `${draftFolder}/draft_info.json`, data: draftContentBuf })
  sources.push({ name: `${draftFolder}/draft_meta_info.json`, data: Buffer.from(JSON.stringify(draftMetaInfo, null, 2), 'utf8') })
  if (cues.length) sources.push({ name: `${draftFolder}/subtitles.srt`, data: Buffer.from(formatSrt(cues), 'utf8') })
  const readme = [
    `【${draftFolder} — 剪映专业版草稿导入说明】`,
    '',
    `1. 解压本压缩包，得到草稿文件夹：${draftFolder}`,
    '2. 把整个文件夹复制到剪映专业版的本地草稿目录：',
    '   - Windows: C:\\Users\\<用户名>\\AppData\\Local\\JianyingPro\\User Data\\Projects\\com.lveditor.draft\\',
    '   - macOS: ~/Movies/JianyingPro/User Data/Projects/com.lveditor.draft/',
    '3. 重启剪映专业版，首页即可看到该草稿：视频轨与台词字幕轨已按分镜时间轴排好。',
    '4. 若当前剪映版本无法识别该草稿：Resources 文件夹里是按镜号排好的分镜视频，可直接拖进剪映，',
    '   再用「文本 → 本地字幕 → 导入」导入同目录的 subtitles.srt。',
    '',
  ].join('\n')
  sources.push({ name: `${draftFolder}/README-导入剪映说明.txt`, data: Buffer.from(readme, 'utf8') })

  const zipPath = path.join(os.tmpdir(), `lotus-jianying-${crypto.randomUUID()}.zip`)
  try {
    writeZipFile(zipPath, sources)
  } catch (err) {
    fs.rmSync(zipPath, { force: true })
    throw err
  }
  return { filename: `${draftFolder}_剪映草稿.zip`, zipPath }
}
