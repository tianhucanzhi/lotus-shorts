import { Hono } from 'hono'
import { isSaas } from '../config/mode.js'
import { success, badRequest, unauthorized } from '../utils/response.js'
import { mergeCanvasVideos } from '../services/canvas-video-merge.js'
import {
  ensureSampleCanvasForUser,
  ensureStandaloneSampleCanvas,
} from '../services/sample-canvas.js'

const app = new Hono()

/**
 * POST /canvas/ensure-sample
 * 兜底发放「案例-持械入宋」私有副本（注册/登录已发；画布首开再补一次）
 */
app.post('/ensure-sample', async (c) => {
  try {
    if (isSaas()) {
      const userId = c.get('userId')
      if (!userId) return unauthorized(c, '请先登录')
      const result = await ensureSampleCanvasForUser(Number(userId))
      return success(c, result)
    }
    const result = await ensureStandaloneSampleCanvas()
    return success(c, result)
  } catch (err: any) {
    return badRequest(c, err?.message || '发放示例画布失败')
  }
})

/**
 * POST /canvas/merge-videos
 * body: {
 *   urls: string[],
 *   burnSubtitles?: boolean,
 *   clips?: { lines: string[], sceneKey?: string|number|null }[]  // 与 urls 对齐的分镜对白/场景
 * }
 * 返回: { url, duration, clips, burnedSubtitles? }
 */
app.post('/merge-videos', async (c) => {
  let urls: string[] = []
  let burnSubtitles = false
  let clips: { lines: string[]; sceneKey?: string | number | null }[] = []
  try {
    const body = await c.req.json()
    if (Array.isArray(body?.urls)) {
      urls = body.urls.map((u: unknown) => String(u || '').trim()).filter(Boolean)
    }
    burnSubtitles = Boolean(body?.burnSubtitles)
    if (Array.isArray(body?.clips)) {
      clips = body.clips.map((clip: any) => ({
        lines: Array.isArray(clip?.lines)
          ? clip.lines.map((line: unknown) => String(line || '').trim()).filter(Boolean)
          : [],
        sceneKey: clip?.scene_key ?? clip?.sceneKey ?? null,
      }))
    }
  } catch {
    return badRequest(c, '请求体无效')
  }

  if (urls.length < 2) return badRequest(c, '至少需要 2 段视频才能拼接')

  try {
    const result = await mergeCanvasVideos(urls, { burnSubtitles, clips })
    return success(c, result)
  } catch (err: any) {
    return badRequest(c, err?.message || '拼接失败')
  }
})

export default app
