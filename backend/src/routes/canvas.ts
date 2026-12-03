import { Hono } from 'hono'
import { isSaas } from '../config/mode.js'
import { success, badRequest, unauthorized, notFound } from '../utils/response.js'
import { mergeCanvasVideos } from '../services/canvas-video-merge.js'
import {
  exportCanvasProjectPack,
  importCanvasProjectPack,
} from '../services/canvas-pack.js'
import {
  ensureSampleCanvasForUser,
  ensureStandaloneSampleCanvas,
} from '../services/sample-canvas.js'

const app = new Hono()

function saasUserId(c: any): number | null {
  if (!isSaas()) return null
  const userId = c.get('userId')
  return userId != null ? Number(userId) : null
}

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
 * GET /canvas/projects/:id/export
 * 导出画布包 zip（manifest + graph + 本地 media）
 */
app.get('/projects/:id/export', async (c) => {
  if (isSaas() && !c.get('userId')) return unauthorized(c, '请先登录')
  const id = String(c.req.param('id') || '').trim()
  if (!id) return badRequest(c, '缺少项目 id')
  try {
    const result = await exportCanvasProjectPack(id, { userId: saasUserId(c) })
    const encoded = encodeURIComponent(result.filename)
    const asciiName = result.filename.replace(/[^\x20-\x7E]/g, '_') || 'canvas.lotus-canvas.zip'
    return new Response(new Uint8Array(result.zip), {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${asciiName}"; filename*=UTF-8''${encoded}`,
        'X-Lotus-Canvas-External-Urls': String(result.manifest.stats.externalUrls || 0),
        'X-Lotus-Canvas-Media-Files': String(result.manifest.stats.mediaFiles || 0),
      },
    })
  } catch (err: any) {
    const msg = err?.message || '导出失败'
    if (/不存在|无权/.test(msg)) return notFound(c, msg)
    return badRequest(c, msg)
  }
})

/**
 * POST /canvas/projects/import
 * multipart field: file（.zip / .lotus-canvas.zip）
 * 新建画布，不覆盖现有项目
 */
app.post('/projects/import', async (c) => {
  if (isSaas() && !c.get('userId')) return unauthorized(c, '请先登录')
  try {
    const body = await c.req.parseBody({ all: true })
    const raw = body.file ?? body.zip ?? body.pack
    const file = Array.isArray(raw) ? raw[0] : raw
    if (!file || typeof file === 'string') {
      return badRequest(c, '请上传画布包文件（file 字段）')
    }
    const blob = file as File
    const ab = await blob.arrayBuffer()
    const zipBuf = Buffer.from(ab)
    if (zipBuf.length < 64) return badRequest(c, '文件过小，不是有效的画布包')

    const preferredName = typeof body.name === 'string' ? body.name : null
    const result = await importCanvasProjectPack(zipBuf, {
      userId: saasUserId(c),
      preferredName,
    })
    return success(c, result)
  } catch (err: any) {
    return badRequest(c, err?.message || '导入失败')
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
