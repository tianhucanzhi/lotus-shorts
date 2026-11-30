/**
 * 请求统一入口（appFetch）
 *
 * 浏览器：原生 fetch，相对路径走同源反代（dev vite proxy / 生产 nginx）；
 *   指向网关的绝对地址统一回落为同源相对路径。
 *
 * 鉴权分流（延用莲花登录态）：
 *  - /canvas-api/* → Authorization 固定为 lotus:auth_token（JWT），供莲花 SaaS 校验
 *  - /v1 /sys /official 等网关路径 → 保留调用方的厂商/网关 API Key（勿用 JWT 覆盖）
 */
import { getGatewayBaseUrl, PUBLIC_API_BASE_URL } from '../config/index.js'

const GATEWAY_MOUNT_RE = /^\/(v1|v1beta|sys|qwen|volcengine|vidu|minimax|zhipu)\//
const LOTUS_TOKEN_KEY = 'lotus:auth_token'

/** 网关绝对地址 → 同源相对路径 */
const toSameOriginGatewayUrl = (url) => {
  const raw = typeof url === 'string' ? url : (url?.href || String(url || ''))
  if (typeof raw !== 'string' || !/^https?:\/\//.test(raw)) return url
  for (const base of [getGatewayBaseUrl(), PUBLIC_API_BASE_URL]) {
    const b = String(base || '').trim().replace(/\/$/, '')
    if (!b || !raw.startsWith(`${b}/`)) continue
    const path = raw.slice(b.length)
    if (GATEWAY_MOUNT_RE.test(path)) return path
  }
  return url
}

export const getLotusAuthToken = () => {
  try {
    return localStorage.getItem(LOTUS_TOKEN_KEY) || ''
  } catch {
    return ''
  }
}

const pathnameOf = (url) => {
  const raw = typeof url === 'string' ? url : (url?.href || String(url || ''))
  if (!raw) return ''
  if (raw.startsWith('/')) return raw.split('?')[0]
  try {
    return new URL(raw, typeof window !== 'undefined' ? window.location.origin : 'http://localhost').pathname
  } catch {
    return ''
  }
}

/**
 * 统一请求入口：原生 fetch + 网关地址同源回落 + 莲花 JWT（仅画布 API）。
 */
export const appFetch = (url, options = {}) => {
  const target = toSameOriginGatewayUrl(url)
  const headers = new Headers(options.headers || {})
  const path = pathnameOf(target)

  // 画布存储/队列/Agent：必须用莲花登录 JWT（覆盖可能被误设的网关 Key）
  if (path === '/canvas-api' || path.startsWith('/canvas-api/')) {
    const token = getLotusAuthToken()
    if (token) headers.set('Authorization', `Bearer ${token}`)
  }

  return fetch(target, { ...options, headers })
}
