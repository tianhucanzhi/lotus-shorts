import fs from 'fs'
import { Hono } from 'hono'
import type { AuthVariables } from '../middleware/auth.js'
import { denyUnlessEpisodeOwner } from '../services/access.js'
import { and, eq, isNull, desc } from 'drizzle-orm'
import { db, schema } from '../db/index.js'
import { success, badRequest, notFound, now } from '../utils/response.js'
import { mergeEpisodeVideos } from '../services/ffmpeg-merge.js'
import { toSnakeCase } from '../utils/transform.js'
import { logTaskError, logTaskStart, logTaskSuccess } from '../utils/task-logger.js'
import { getAbsolutePath } from '../utils/storage.js'
import { posterPathFor } from '../utils/video-poster.js'
import { probeMedia, resolveFadeDurations } from '../services/ffmpeg-xfade-concat.js'
import { buildEpisodeSubtitleCues, formatAss, formatSrt } from '../services/subtitle.js'
import { exportEpisodeJianyingDraft } from '../services/jianying-export.js'

const app = new Hono<{ Variables: AuthVariables }>()

function safeUnlink(relativePath?: string | null) {
  if (!relativePath) return
  try {
    const abs = getAbsolutePath(relativePath)
    if (fs.existsSync(abs)) fs.unlinkSync(abs)
  } catch { /* 静默：文件可能已被清理 */ }
}

// POST /episodes/:id/merge — 拼接镜头视频(body.storyboard_ids 可选,只拼所选)
app.post('/episodes/:id/merge', async (c) => {
  const episodeId = Number(c.req.param('id'))
  const denied = await denyUnlessEpisodeOwner(c, episodeId)
  if (denied) return denied
  const [ep] = await db.select().from(schema.episodes).where(eq(schema.episodes.id, episodeId))
  if (!ep) return badRequest(c, '剧集不存在')

  let storyboardIds: number[] | undefined
  try {
    const body = await c.req.json()
    if (Array.isArray(body?.storyboard_ids)) {
      storyboardIds = body.storyboard_ids.map(Number).filter(Boolean)
    }
  } catch { /* 无 body 时拼接全部 */ }

  try {
    logTaskStart('MergeAPI', 'episode-merge', { episodeId, dramaId: ep.dramaId, storyboardIds })
    const mergeId = await mergeEpisodeVideos(episodeId, ep.dramaId, storyboardIds)
    logTaskSuccess('MergeAPI', 'episode-merge', { episodeId, mergeId })
    return success(c, { merge_id: mergeId, status: 'processing' })
  } catch (err: any) {
    logTaskError('MergeAPI', 'episode-merge', { episodeId, error: err.message })
    return badRequest(c, err.message)
  }
})

// GET /episodes/:id/merge — 查询最新拼接状态
app.get('/episodes/:id/merge', async (c) => {
  const episodeId = Number(c.req.param('id'))
  const denied = await denyUnlessEpisodeOwner(c, episodeId)
  if (denied) return denied
  const merges = await db.select().from(schema.videoMerges)
    .where(and(eq(schema.videoMerges.episodeId, episodeId), isNull(schema.videoMerges.deletedAt)))
  merges.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
  const latest = merges[0]
  if (!latest) return success(c, null)

  return success(c, toSnakeCase(latest))
})

// GET /episodes/:id/merges — 成片列表(全部拼接记录,新的在前)
app.get('/episodes/:id/merges', async (c) => {
  const episodeId = Number(c.req.param('id'))
  const denied = await denyUnlessEpisodeOwner(c, episodeId)
  if (denied) return denied
  const merges = await db.select().from(schema.videoMerges)
    .where(and(eq(schema.videoMerges.episodeId, episodeId), isNull(schema.videoMerges.deletedAt)))
  merges.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
  return success(c, merges.slice(0, 30).map(toSnakeCase))
})

// DELETE /episodes/:id/merges/:mergeId — 删除成片（软删 + 清理本地文件）
app.delete('/episodes/:id/merges/:mergeId', async (c) => {
  const episodeId = Number(c.req.param('id'))
  const mergeId = Number(c.req.param('mergeId'))
  const denied = await denyUnlessEpisodeOwner(c, episodeId)
  if (denied) return denied

  const [merge] = await db.select().from(schema.videoMerges)
    .where(and(
      eq(schema.videoMerges.id, mergeId),
      eq(schema.videoMerges.episodeId, episodeId),
      isNull(schema.videoMerges.deletedAt),
    ))
  if (!merge) return notFound(c, '成片不存在或已删除')

  const ts = now()
  await db.update(schema.videoMerges)
    .set({ deletedAt: ts })
    .where(eq(schema.videoMerges.id, mergeId))

  // 清理成片与海报帧文件
  if (merge.mergedUrl) {
    safeUnlink(merge.mergedUrl)
    try { safeUnlink(posterPathFor(merge.mergedUrl)) } catch { /* ignore */ }
  }

  // 若本集 video_url 指向该成片，回退到仍有效的最新成片，否则清空
  const [ep] = await db.select().from(schema.episodes).where(eq(schema.episodes.id, episodeId))
  if (ep?.videoUrl && merge.mergedUrl && ep.videoUrl === merge.mergedUrl) {
    const [latest] = await db.select().from(schema.videoMerges)
      .where(and(
        eq(schema.videoMerges.episodeId, episodeId),
        isNull(schema.videoMerges.deletedAt),
        eq(schema.videoMerges.status, 'completed'),
      ))
      .orderBy(desc(schema.videoMerges.createdAt))
      .limit(1)
    await db.update(schema.episodes)
      .set({ videoUrl: latest?.mergedUrl || null, updatedAt: ts })
      .where(eq(schema.episodes.id, episodeId))
  }

  return success(c, { id: mergeId, deleted: true })
})

function parseIdList(raw: string | undefined): number[] | undefined {
  if (!raw) return undefined
  const ids = raw.split(',').map(Number).filter(n => Number.isInteger(n) && n > 0)
  return ids.length ? ids : undefined
}

function attachmentHeaders(contentType: string, filename: string, asciiFallback: string) {
  return {
    'Content-Type': contentType,
    'Content-Disposition': `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
  }
}

/**
 * GET /episodes/:id/subtitles?format=srt|ass&storyboard_ids=1,2 — 整集台词字幕
 * 默认对齐最近一次成片（含跨场景淡化重叠）；传 storyboard_ids 时按所选镜头排布
 */
app.get('/episodes/:id/subtitles', async (c) => {
  const episodeId = Number(c.req.param('id'))
  const denied = await denyUnlessEpisodeOwner(c, episodeId)
  if (denied) return denied
  const format = (c.req.query('format') || 'srt').toLowerCase() === 'ass' ? 'ass' : 'srt'
  const filterIds = parseIdList(c.req.query('storyboard_ids'))

  const [ep] = await db.select().from(schema.episodes).where(eq(schema.episodes.id, episodeId))
  if (!ep) return notFound(c, '剧集不存在')
  const [drama] = await db.select().from(schema.dramas).where(eq(schema.dramas.id, ep.dramaId))

  const all = (await db.select().from(schema.storyboards)
    .where(eq(schema.storyboards.episodeId, episodeId))
    .orderBy(schema.storyboards.storyboardNumber))
    .filter(sb => !sb.deletedAt)
  if (!all.length) return badRequest(c, '当前剧集还没有分镜')

  const clipUrl = (sb: typeof all[number]) => sb.videoUrl || sb.composedVideoUrl || ''
  let shots = all
  if (filterIds) {
    const allow = new Set(filterIds)
    shots = all.filter(sb => allow.has(sb.id) && clipUrl(sb))
  } else {
    // 优先按最近一次成片实际使用的镜头顺序；成片后镜头视频有变动则退回全部有视频的镜头
    const [latest] = await db.select().from(schema.videoMerges)
      .where(and(
        eq(schema.videoMerges.episodeId, episodeId),
        eq(schema.videoMerges.status, 'completed'),
        isNull(schema.videoMerges.deletedAt),
      ))
      .orderBy(desc(schema.videoMerges.createdAt))
      .limit(1)
    let mergedUrls: string[] = []
    try { mergedUrls = JSON.parse(latest?.scenes || '[]') } catch {}
    const byUrl = new Map(all.filter(clipUrl).map(sb => [clipUrl(sb), sb]))
    const fromMerge = mergedUrls.map(u => byUrl.get(u)).filter((sb): sb is typeof all[number] => !!sb)
    shots = fromMerge.length && fromMerge.length === mergedUrls.length
      ? fromMerge
      : all.filter(clipUrl)
  }
  if (!shots.length) shots = all

  const probes = await Promise.all(shots.map(async (sb) => {
    const url = clipUrl(sb)
    const abs = url ? getAbsolutePath(url) : ''
    return abs && fs.existsSync(abs) ? probeMedia(abs) : null
  }))
  const durations = shots.map((sb, i) => (probes[i]?.duration || sb.duration || 5))
  const hasVideo = probes.some(Boolean)
  const fades = hasVideo ? resolveFadeDurations(shots.map(sb => sb.sceneId ?? null), durations) : []

  const cues = buildEpisodeSubtitleCues(
    shots.map((sb, i) => ({ storyboardNumber: sb.storyboardNumber, description: sb.description, durationSec: durations[i] })),
    fades,
  )
  if (!cues.length) return badRequest(c, '分镜描述中没有识别到角色台词或旁白')

  const firstProbe = probes.find(p => p?.width && p?.height)
  const portrait = firstProbe ? firstProbe.height > firstProbe.width : drama?.aspectRatio === '9:16'
  const content = format === 'ass'
    ? formatAss(cues, {
      width: firstProbe?.width || (portrait ? 720 : 1280),
      height: firstProbe?.height || (portrait ? 1280 : 720),
      title: `${drama?.title || 'Drama'} EP${ep.episodeNumber}`,
    })
    : formatSrt(cues)

  const filename = `${drama?.title || 'episode'}_EP${String(ep.episodeNumber).padStart(2, '0')}.${format}`
  return new Response('\uFEFF' + content, {
    status: 200,
    headers: attachmentHeaders(
      format === 'ass' ? 'text/x-ssa; charset=utf-8' : 'application/x-subrip; charset=utf-8',
      filename,
      `subtitles.${format}`,
    ),
  })
})

// GET /episodes/:id/jianying-draft?storyboard_ids=1,2 — 剪映专业版草稿 ZIP
app.get('/episodes/:id/jianying-draft', async (c) => {
  const episodeId = Number(c.req.param('id'))
  const denied = await denyUnlessEpisodeOwner(c, episodeId)
  if (denied) return denied
  try {
    logTaskStart('MergeAPI', 'jianying-draft', { episodeId })
    const { filename, zipPath } = await exportEpisodeJianyingDraft(episodeId, parseIdList(c.req.query('storyboard_ids')))
    const size = fs.statSync(zipPath).size
    const nodeStream = fs.createReadStream(zipPath)
    const cleanup = () => fs.rm(zipPath, { force: true }, () => {})
    nodeStream.on('close', cleanup)
    nodeStream.on('error', cleanup)
    const body = new ReadableStream({
      start(controller) {
        nodeStream.on('data', chunk => controller.enqueue(new Uint8Array(chunk as Buffer)))
        nodeStream.on('end', () => controller.close())
        nodeStream.on('error', err => controller.error(err))
      },
      cancel() { nodeStream.destroy() },
    })
    logTaskSuccess('MergeAPI', 'jianying-draft', { episodeId, size })
    return new Response(body, {
      status: 200,
      headers: { ...attachmentHeaders('application/zip', filename, 'jianying_draft.zip'), 'Content-Length': String(size) },
    })
  } catch (err: any) {
    logTaskError('MergeAPI', 'jianying-draft', { episodeId, error: err.message })
    return badRequest(c, err?.message || '导出剪映草稿失败')
  }
})

export default app
