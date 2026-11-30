/**
 * 画布多租户：莲花反代注入 X-Lotus-User-Id。
 * - 有 userId：只读自己的项目（SaaS）
 * - 无 userId：兼容独立版/旧客户端，不按用户过滤
 */

export function readLotusUserId(req) {
  const raw = req?.headers?.['x-lotus-user-id']
    || req?.headers?.['X-Lotus-User-Id']
    || ''
  const text = String(Array.isArray(raw) ? raw[0] : raw || '').trim()
  if (!text) return null
  if (!/^\d+$/.test(text)) return null
  return text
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
