/**
 * 画布导入/导出：/api/v1/canvas/projects/...
 */
import { getLotusAuthToken } from '../utils/desktopBridge.js'

function authHeaders(json = false) {
  const headers = { Accept: 'application/json' }
  if (json) headers['Content-Type'] = 'application/json'
  try {
    const token = getLotusAuthToken() || localStorage.getItem('lotus:auth_token')
    if (token) headers.Authorization = `Bearer ${token}`
  } catch { /* ignore */ }
  return headers
}

function filenameFromDisposition(header, fallback) {
  if (!header) return fallback
  const star = header.match(/filename\*\s*=\s*UTF-8''([^;]+)/i)
  if (star?.[1]) {
    try { return decodeURIComponent(star[1].trim()) } catch { /* ignore */ }
  }
  const plain = header.match(/filename\s*=\s*"([^"]+)"/i) || header.match(/filename\s*=\s*([^;]+)/i)
  if (plain?.[1]) return plain[1].trim()
  return fallback
}

/**
 * 导出当前画布为 zip 并触发浏览器下载
 * @returns {Promise<{ externalUrls: number, mediaFiles: number, filename: string }>}
 */
export async function exportCanvasProject(projectId) {
  const id = String(projectId || '').trim()
  if (!id) throw new Error('缺少画布 id')

  const resp = await fetch(`/api/v1/canvas/projects/${encodeURIComponent(id)}/export`, {
    method: 'GET',
    credentials: 'same-origin',
    headers: authHeaders(),
  })
  if (!resp.ok) {
    const payload = await resp.json().catch(() => null)
    throw new Error(payload?.message || payload?.error || `导出失败 HTTP ${resp.status}`)
  }

  const blob = await resp.blob()
  const filename = filenameFromDisposition(
    resp.headers.get('Content-Disposition'),
    `${id}.lotus-canvas.zip`,
  )
  const url = URL.createObjectURL(blob)
  try {
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.rel = 'noopener'
    document.body.appendChild(a)
    a.click()
    a.remove()
  } finally {
    URL.revokeObjectURL(url)
  }

  return {
    filename,
    externalUrls: Number(resp.headers.get('X-Lotus-Canvas-External-Urls') || 0),
    mediaFiles: Number(resp.headers.get('X-Lotus-Canvas-Media-Files') || 0),
  }
}

/**
 * 上传 zip，导入为新画布
 * @param {File|Blob} file
 * @param {{ name?: string }} [options]
 * @returns {Promise<{ projectId: string, name: string, mediaFiles: number, externalUrls: number }>}
 */
export async function importCanvasProject(file, options = {}) {
  if (!file) throw new Error('请选择画布包文件')
  const form = new FormData()
  form.append('file', file, file.name || 'canvas.lotus-canvas.zip')
  if (options.name) form.append('name', String(options.name))

  const resp = await fetch('/api/v1/canvas/projects/import', {
    method: 'POST',
    credentials: 'same-origin',
    headers: authHeaders(false),
    body: form,
  })
  const payload = await resp.json().catch(() => null)
  if (!resp.ok) {
    throw new Error(payload?.message || payload?.error || `导入失败 HTTP ${resp.status}`)
  }
  const data = payload?.data !== undefined ? payload.data : payload
  if (!data?.projectId) throw new Error(payload?.message || '导入未返回项目 id')
  return {
    projectId: String(data.projectId),
    name: String(data.name || ''),
    mediaFiles: Number(data.mediaFiles) || 0,
    externalUrls: Number(data.externalUrls) || 0,
  }
}
