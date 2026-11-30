/**
 * 莲花短剧 ↔ 莲花画布桥接
 *
 * 启动时读取莲花 AI 配置 / Real-API 开户信息，写入画布网关 Key 与 baseUrl；
 * 其他已启用渠道挂到 window.__LOTUS_CANVAS_CHANNELS__ 供设置页切换。
 */
import {
  addApiKey,
  getCurrentApiKey,
  setCurrentApiKey,
  setProviderApiKey,
  setProviderBaseUrl,
} from '../utils/apiKeySession.js'
import {
  PUBLIC_API_BASE_URL,
  getCatalogMode,
  getGatewayBaseUrl,
  setCatalogMode,
  setGatewayBaseUrl,
} from '../config/index.js'

const REAL_API_HOST_RE = /real-api\.yunfm\.cn|yunfm\.cn/i

const GATEWAY_PROVIDER_PREFIX = {
  openai: '', anthropic: '', gemini: '', deepseek: '', moonshot: '', xiaomi: '',
  minimax: '', volcengine: '/volcengine', qwen: '/qwen', vidu: '/vidu',
  zhipu: '/zhipu',
}

function authHeaders() {
  const headers = { Accept: 'application/json' }
  try {
    const token = localStorage.getItem('lotus:auth_token')
    if (token) headers.Authorization = `Bearer ${token}`
  } catch { /* ignore */ }
  return headers
}

async function fetchLotusJson(path) {
  const resp = await fetch(path, { credentials: 'same-origin', headers: authHeaders() })
  if (!resp.ok) return null
  const body = await resp.json().catch(() => null)
  if (!body) return null
  return body.data !== undefined ? body.data : body
}

function isActiveConfig(row) {
  if (!row) return false
  if (row.is_active === false || row.isActive === false) return false
  return true
}

function normalizeBase(url) {
  return String(url || '').trim().replace(/\/+$/, '')
}

function isRealApiBase(url) {
  return REAL_API_HOST_RE.test(String(url || ''))
}

/** 将渠道写入画布网关（gateway 模式）或厂商 Key（official 模式） */
export function applyLotusChannel(channel, { asGateway = true } = {}) {
  if (!channel?.apiKey) return false
  const base = normalizeBase(channel.baseUrl) || PUBLIC_API_BASE_URL
  const name = channel.name || channel.provider || 'Lotus'

  if (asGateway || isRealApiBase(base)) {
    setCatalogMode('gateway')
    setGatewayBaseUrl(base)
    addApiKey(channel.apiKey, name)
    setCurrentApiKey(channel.apiKey)
    for (const [providerId, prefix] of Object.entries(GATEWAY_PROVIDER_PREFIX)) {
      setProviderApiKey(providerId, channel.apiKey)
      setProviderBaseUrl(providerId, `${base}${prefix}`)
    }
  } else {
    setCatalogMode('official')
    const providerId = mapLotusProvider(channel.provider)
    if (providerId) {
      setProviderApiKey(providerId, channel.apiKey)
      if (base) setProviderBaseUrl(providerId, base)
    }
    addApiKey(channel.apiKey, name)
    setCurrentApiKey(channel.apiKey)
  }
  return true
}

function mapLotusProvider(provider) {
  const p = String(provider || '').toLowerCase()
  if (!p || p === 'openai' || p === 'real-api') return 'openai'
  if (['anthropic', 'gemini', 'qwen', 'volcengine', 'minimax', 'zhipu', 'deepseek', 'moonshot', 'vidu'].includes(p)) {
    return p
  }
  return 'openai'
}

/**
 * 启动桥接：优先 Real-API；仅在本地尚无当前 Key 时写入，避免覆盖用户已选手动配置。
 * 始终刷新渠道列表供设置页切换。
 */
export async function bridgeLotusAiConfigs() {
  const [configs, account] = await Promise.all([
    fetchLotusJson('/api/v1/ai-configs'),
    fetchLotusJson('/api/v1/ai-configs/real-api/account'),
  ])

  const rows = Array.isArray(configs) ? configs.filter(isActiveConfig) : []
  const channels = rows
    .map((row) => {
      const apiKey = String(row.api_key || row.apiKey || '').trim()
      const baseUrl = normalizeBase(row.base_url || row.baseUrl)
      if (!apiKey) return null
      return {
        id: row.id,
        name: row.name || `${row.provider}-${row.service_type || row.serviceType || 'ai'}`,
        provider: row.provider,
        serviceType: row.service_type || row.serviceType,
        baseUrl,
        apiKey,
        isRealApi: isRealApiBase(baseUrl),
      }
    })
    .filter(Boolean)

  const accountKey = String(account?.api_key || account?.apiKey || '').trim()
  const accountBase = normalizeBase(account?.site_url || account?.siteUrl) || PUBLIC_API_BASE_URL
  if (accountKey) {
    const exists = channels.some((c) => c.apiKey === accountKey && c.isRealApi)
    if (!exists) {
      channels.unshift({
        id: 'real-api-account',
        name: 'Real-API',
        provider: 'openai',
        serviceType: 'gateway',
        baseUrl: accountBase,
        apiKey: accountKey,
        isRealApi: true,
      })
    }
  }

  try {
    window.__LOTUS_CANVAS_CHANNELS__ = channels
  } catch { /* ignore */ }

  // 刷新莲花模型目录缓存（画布优先用本系统已配置模型）
  try {
    const { invalidateLotusCatalog, ensureLotusCatalog } = await import('./catalog.js')
    invalidateLotusCatalog()
    await ensureLotusCatalog({ force: true })
  } catch { /* ignore */ }

  const realChannel =
    channels.find((c) => c.isRealApi) ||
    (accountKey ? { apiKey: accountKey, baseUrl: accountBase, name: 'Real-API', isRealApi: true } : null)

  // 默认网关模式；若用户已显式切到 official 且已有 Key，不强制改回
  const mode = getCatalogMode()
  const hasKey = !!getCurrentApiKey()
  const gateway = getGatewayBaseUrl()

  if (realChannel) {
    if (!hasKey) {
      applyLotusChannel(realChannel, { asGateway: true })
    } else if (mode === 'gateway' && (!gateway || gateway === PUBLIC_API_BASE_URL || isRealApiBase(gateway))) {
      // 已有 Key 但网关地址未落到 Real-API 时，仅校正 base（不改 Key）
      if (!isRealApiBase(gateway)) setGatewayBaseUrl(realChannel.baseUrl || PUBLIC_API_BASE_URL)
    }
  } else if (mode === 'gateway' && !gateway) {
    setGatewayBaseUrl(PUBLIC_API_BASE_URL)
  }

  return { channels, realApiBase: realChannel?.baseUrl || PUBLIC_API_BASE_URL }
}

export function listLotusChannels() {
  try {
    return Array.isArray(window.__LOTUS_CANVAS_CHANNELS__) ? window.__LOTUS_CANVAS_CHANNELS__ : []
  } catch {
    return []
  }
}
