/**
 * FFmpeg 多镜头拼接 — 将所有生成后的镜头视频拼接为一集
 *
 * 同 scene_id：硬切 concat；跨场景：短 xfade + acrossfade（镜过短则回退硬切）。
 */
import fs from 'fs'
import path from 'path'
import { v4 as uuid } from 'uuid'
import { db, getInsertId, schema } from '../db/index.js'
import { eq } from 'drizzle-orm'
import { now } from '../utils/response.js'
import { logTaskError, logTaskStart, logTaskSuccess } from '../utils/task-logger.js'
import { extractVideoPoster } from '../utils/video-poster.js'
import { ffmpeg, checkFfmpegSuite } from '../utils/ffmpeg.js'
import { DATA_ROOT, STORAGE_ROOT } from '../utils/paths.js'
import { concatVideosWithCrossSceneXfade } from './ffmpeg-xfade-concat.js'

type MergeClipInput = {
  url: string
  sceneId: number | null
}

function toAbsPath(relativePath: string): string {
  if (path.isAbsolute(relativePath)) return relativePath
  if (relativePath.startsWith('static/')) return path.join(DATA_ROOT, relativePath)
  return path.join(STORAGE_ROOT, relativePath)
}

/**
 * 拼接一集的镜头视频。
 * 优先使用视频生成产物，兼容历史的 composedVideoUrl 数据。
 * 传入 storyboardIds 时只拼接所选镜头（仍按镜号顺序）。
 */
export async function mergeEpisodeVideos(episodeId: number, dramaId: number, storyboardIds?: number[]): Promise<number> {
  let storyboards = await db.select().from(schema.storyboards)
    .where(eq(schema.storyboards.episodeId, episodeId))
    .orderBy(schema.storyboards.storyboardNumber)

  if (storyboardIds?.length) {
    const allow = new Set(storyboardIds.map(Number))
    storyboards = storyboards.filter(sb => allow.has(sb.id))
  }

  // 允许部分拼接:按镜号顺序拼接已生成的镜头,未生成的跳过
  const clips = storyboards
    .map(sb => ({
      sb,
      url: sb.videoUrl || sb.composedVideoUrl,
      sceneId: sb.sceneId ?? null,
    }))
    .filter(c => Boolean(c.url)) as { sb: typeof storyboards[number]; url: string; sceneId: number | null }[]

  if (clips.length === 0) throw new Error('所选镜头还没有可拼接的视频')

  // 拼接前探测 ffmpeg：二进制损坏时 fluent-ffmpeg 的同步 EFTYPE 会崩掉整个进程，
  // 这里提前拦截并给出可操作的修复指引（路由层会作为 400 返回前端）
  const suite = await checkFfmpegSuite()
  if (!suite.ffmpeg || !suite.ffprobe) {
    throw new Error('本机 ffmpeg 不可用，无法拼接视频（常见于 node_modules 跨平台拷贝或 ffmpeg-static 下载损坏）。请删除 node_modules 后在本机重新 npm install，或设置 FFMPEG_BIN 指向有效的 ffmpeg 可执行文件后重启服务')
  }

  // 校验视频文件真实存在:DB 里的 video_url 可能指向已被清理的文件,
  // 直接拼会得到 ffmpeg 的 "No such file or directory" 晦涩报错
  const missing = clips.filter(c => !fs.existsSync(toAbsPath(c.url)))
  if (missing.length > 0) {
    const nums = missing.map(c => `S${c.sb.storyboardNumber}`).join('、')
    throw new Error(`镜头 ${nums} 的视频文件已丢失（本地文件不存在），请重新生成这些镜头的视频，或在拼接时取消勾选`)
  }

  const mergeClips: MergeClipInput[] = clips.map(c => ({ url: c.url, sceneId: c.sceneId }))

  logTaskStart('MergeTask', 'episode-merge', { episodeId, dramaId, clips: mergeClips.length })

  // 创建 merge 记录
  const ts = now()
  const res = await db.insert(schema.videoMerges).values({
    episodeId,
    dramaId,
    title: `Episode ${episodeId} Merge`,
    provider: 'ffmpeg',
    model: 'ffmpeg-xfade-cross-scene-h264-aac',
    status: 'processing',
    progress: 0,
    scenes: JSON.stringify(mergeClips.map(c => c.url)),
    createdAt: ts,
  })
  const mergeId = getInsertId(res)

  // 异步执行
  doMerge(mergeId, episodeId, mergeClips).catch(async err => {
    logTaskError('MergeTask', 'episode-merge', { mergeId, episodeId, error: err.message })
    console.error(`[Merge] Failed:`, err)
    await db.update(schema.videoMerges)
      .set({ status: 'failed', errorMsg: err.message, progress: 0 })
      .where(eq(schema.videoMerges.id, mergeId))
  })

  return mergeId
}

async function writeMergeProgress(mergeId: number, percent: number) {
  const progress = Math.max(0, Math.min(100, Math.round(percent)))
  await db.update(schema.videoMerges)
    .set({ progress })
    .where(eq(schema.videoMerges.id, mergeId))
}

async function doMerge(mergeId: number, episodeId: number, clips: MergeClipInput[]) {
  const absVideos = clips.map(c => toAbsPath(c.url))

  const outputDir = path.join(STORAGE_ROOT, 'merged')
  fs.mkdirSync(outputDir, { recursive: true })
  const outputFilename = `${uuid()}.mp4`
  const outputPath = path.join(outputDir, outputFilename)

  let lastSaved = -1
  let lastSavedAt = 0
  const onProgress = (percent: number) => {
    // 编码阶段最多报到 95，留出海报帧时间
    const mapped = Math.min(95, Math.round(percent * 0.95))
    const tsMs = Date.now()
    if (mapped < lastSaved + 2 && tsMs - lastSavedAt < 700 && mapped < 95) return
    lastSaved = mapped
    lastSavedAt = tsMs
    void writeMergeProgress(mergeId, mapped).catch(() => {})
  }

  const { xfadeCount, fadeDurations } = await concatVideosWithCrossSceneXfade(absVideos, outputPath, {
    sceneKeys: clips.map(c => c.sceneId),
    onProgress,
  })

  await writeMergeProgress(mergeId, 96).catch(() => {})

  const duration = await getMergedDuration(outputPath)
  const mergedRelative = `static/merged/${outputFilename}`
  await extractVideoPoster(mergedRelative)

  await db.update(schema.videoMerges)
    .set({
      status: 'completed',
      mergedUrl: mergedRelative,
      duration,
      progress: 100,
      completedAt: now(),
    })
    .where(eq(schema.videoMerges.id, mergeId))

  await db.update(schema.episodes)
    .set({ videoUrl: mergedRelative, updatedAt: now() })
    .where(eq(schema.episodes.id, episodeId))

  logTaskSuccess('MergeTask', 'episode-merge', {
    mergeId,
    episodeId,
    output: mergedRelative,
    duration,
    clips: clips.length,
    xfadeCount,
    fadeDurations,
  })
}

/** 成片时长：取 format / 视频轨 / 音频轨中合理的较短值，防止时间戳异常虚高 */
function getMergedDuration(filePath: string): Promise<number> {
  return new Promise((resolve) => {
    ffmpeg.ffprobe(filePath, (err, metadata) => {
      if (err) { resolve(0); return }
      const formatDur = Number(metadata.format?.duration) || 0
      const streamDurs = (metadata.streams || [])
        .map(s => Number(s.duration) || 0)
        .filter(d => d > 0)
      const candidates = [formatDur, ...streamDurs].filter(d => d > 0)
      if (!candidates.length) { resolve(0); return }
      resolve(Math.round(Math.min(...candidates)))
    })
  })
}
