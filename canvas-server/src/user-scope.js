/**
 * 画布多租户：莲花反代注入 X-Lotus-User-Id。
 * - 有 userId：只读自己的项目 / settings（SaaS）
 * - 无 userId：兼容独立版/旧客户端，不按用户过滤
 */

/** settings 表里按用户隔离的项（含 API Key；禁止串号） */
export const USER_SCOPED_SETTING_NAMES = new Set([
  'chatfire_canvas_api_keys',
  'chatfire_canvas_current_key',
  'chatfire_canvas_provider_keys',
  'chatfire_canvas_gateway_base',
  'chatfire_canvas_catalog',
])

export function readLotusUserId(req) {
  const raw = req?.headers?.['x-lotus-user-id']
    || req?.headers?.['X-Lotus-User-Id']
    || ''
  const text = String(Array.isArray(raw) ? raw[0] : raw || '').trim()
  if (!text) return null
  if (!/^\d+$/.test(text)) return null
  return text
}

/** SaaS：u:{userId}:{name}；独立版：原 name */
export function settingsStorageName(name, userId) {
  const key = String(name || '').trim()
  if (!key) return ''
  if (!userId || !USER_SCOPED_SETTING_NAMES.has(key)) return key
  return `u:${userId}:${key}`
}

export function stripSettingsStoragePrefix(storedName, userId) {
  const raw = String(storedName || '')
  if (!userId) return raw
  const prefix = `u:${userId}:`
  return raw.startsWith(prefix) ? raw.slice(prefix.length) : raw
}

export function parseProjectMeta(raw) {
  if (!raw) return {}
  try {
    const v = JSON.parse(raw)
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {}
  } catch {
    return {}
  }
}

export function serializeProjectMeta(meta) {
  if (!meta || typeof meta !== 'object') return null
  return JSON.stringify(meta)
}

/** 读项目；SaaS 下校验归属（无主项目仅独立版可见） */
export function assertProjectAccess(project, userId, { write = false } = {}) {
  if (!project) return { ok: false, status: 404, message: '画布不存在' }
  if (!userId) return { ok: true }
  const owner = project.ownerUserId != null ? String(project.ownerUserId) : ''
  if (!owner) {
    // 无主遗留项目：SaaS 只读禁止写入，列表也不下发；直接访问返回 404 避免串号
    return { ok: false, status: 404, message: '画布不存在' }
  }
  if (owner !== String(userId)) {
    return { ok: false, status: 404, message: '画布不存在' }
  }
  return { ok: true }
}
