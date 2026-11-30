/**
 * 延用莲花短剧登录态：SaaS 下无 JWT 则跳回本系统登录页。
 */
import { getLotusAuthToken } from '../utils/desktopBridge.js'

let modeCache = null

export async function fetchLotusAuthMode() {
  if (modeCache) return modeCache
  try {
    const resp = await fetch('/api/v1/auth/mode', { credentials: 'same-origin' })
    const body = await resp.json().catch(() => null)
    modeCache = body?.data || body || { mode: 'standalone', saas: false }
  } catch {
    modeCache = { mode: 'standalone', saas: false }
  }
  return modeCache
}

/** SaaS 未登录时跳转莲花登录，带上画布回跳地址 */
export async function ensureLotusSession() {
  const mode = await fetchLotusAuthMode()
  if (!mode?.saas) return true
  const token = getLotusAuthToken()
  if (token) return true
  const redirect = encodeURIComponent(`${window.location.pathname}${window.location.search}` || '/canvas/')
  window.location.replace(`/login?redirect=${redirect}`)
  return false
}
