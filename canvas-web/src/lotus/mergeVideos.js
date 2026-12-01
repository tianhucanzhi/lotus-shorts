/**
 * 调用莲花后端拼接画布视频：POST /api/v1/canvas/merge-videos
 */
import { getLotusAuthToken } from '../utils/desktopBridge.js'

function authHeaders() {
  const headers = { Accept: 'application/json', 'Content-Type': 'application/json' }
  try {
    const token = getLotusAuthToken() || localStorage.getItem('lotus:auth_token')
    if (token) headers.Authorization = `Bearer ${token}`
  } catch { /* ignore */ }
  return headers
}

/**
 * @param {string[]} urls
 * @param {{ burnSubtitles?: boolean, clips?: { lines: string[], sceneKey?: string|number|null }[] }} [options]
 * @returns {Promise<{ url: string, duration: number, clips: number, burnedSubtitles?: boolean }>}
 */
export async function mergeCanvasVideos(urls, options = {}) {
  const list = (urls || []).map((u) => String(u || '').trim()).filter(Boolean)
  if (list.length < 2) throw new Error('至少需要 2 段视频才能拼接')

  const body = {
    urls: list,
    burnSubtitles: Boolean(options.burnSubtitles),
  }
  if (Array.isArray(options.clips)) {
    body.clips = options.clips.map((clip) => ({
      lines: Array.isArray(clip?.lines)
        ? clip.lines.map((line) => String(line || '').trim()).filter(Boolean)
        : [],
      sceneKey: clip?.sceneKey ?? clip?.scene_key ?? null,
    }))
  }

  const resp = await fetch('/api/v1/canvas/merge-videos', {
    method: 'POST',
    credentials: 'same-origin',
    headers: authHeaders(),
    body: JSON.stringify(body),
  })
  const payload = await resp.json().catch(() => null)
  if (!resp.ok) {
    throw new Error(payload?.message || payload?.error || `拼接失败 HTTP ${resp.status}`)
  }
  const data = payload?.data !== undefined ? payload.data : payload
  const url = data?.url
  if (!url) throw new Error(payload?.message || '拼接未返回成片地址')
  return {
    url: String(url),
    duration: Number(data.duration) || 0,
    clips: Number(data.clips) || list.length,
    burnedSubtitles: Boolean(data.burnedSubtitles),
  }
}
