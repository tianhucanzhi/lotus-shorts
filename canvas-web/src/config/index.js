/**
 * 运行时配置（单一来源）
 *
 * 优先级：window.__APP_CONFIG__（部署时注入的 config.js）> VITE_* 环境变量 > 默认值。
 * 注意：本文件可能被 Node 脚本直接 import，访问 import.meta.env 需加保护。
 *
 * 莲花短剧集成：默认网关模式 + Real-API；浏览器侧空 base 走同源反代（/v1 → lotus → canvas-server）。
 */

const viteEnv = typeof import.meta !== 'undefined' ? import.meta.env : undefined
const appConfig = typeof window !== 'undefined' ? (window.__APP_CONFIG__ || {}) : {}

/** Real-API 公共网关（莲花默认上游） */
export const PUBLIC_API_BASE_URL = 'https://real-api.yunfm.cn'

/**
 * 推理/目录请求基地址：
 * - 显式注入（含空串）优先：Docker/莲花同源反代会注入 ''
 * - 开发默认空串走同源 vite/lotus proxy
 * - 生产默认也空串（同源 /v1），绝对 Real-API 地址由 getGatewayBaseUrl / 服务端 UPSTREAM 持有
 */
export const API_BASE_URL =
  appConfig.apiBaseUrl ??
  viteEnv?.VITE_API_BASE_URL ??
  ''

/** 模型目录模式默认值：'gateway'（Real-API 网关）| 'official'（厂商官方直连） */
export const DEFAULT_CATALOG_MODE =
  appConfig.catalogMode || viteEnv?.VITE_CATALOG_MODE || 'gateway'

const CATALOG_MODE_STORAGE = 'chatfire_canvas_catalog_mode'

/** 目录模式：用户设置（localStorage）优先于部署默认 */
export const getCatalogMode = () => {
  try {
    return window.localStorage.getItem(CATALOG_MODE_STORAGE) || DEFAULT_CATALOG_MODE
  } catch {
    return DEFAULT_CATALOG_MODE
  }
}

export const setCatalogMode = (mode) => {
  window.localStorage.setItem(CATALOG_MODE_STORAGE, mode === 'gateway' ? 'gateway' : 'official')
}

const GATEWAY_BASE_STORAGE = 'chatfire_canvas_gateway_base'

/** 网关 baseUrl：用户设置（localStorage）优先，默认 Real-API */
export const getGatewayBaseUrl = () => {
  try {
    return window.localStorage.getItem(GATEWAY_BASE_STORAGE) || API_BASE_URL || PUBLIC_API_BASE_URL
  } catch {
    return API_BASE_URL || PUBLIC_API_BASE_URL
  }
}

export const setGatewayBaseUrl = (url) => {
  const value = String(url || '').trim().replace(/\/$/, '')
  if (value) window.localStorage.setItem(GATEWAY_BASE_STORAGE, value)
  else window.localStorage.removeItem(GATEWAY_BASE_STORAGE)
  // 镜像到服务端 settings（服务端执行模式需要网关地址；不可用静默）
  import('../utils/apiKeySession.js').then(({ setGatewayBaseMirror }) => setGatewayBaseMirror(value)).catch(() => {})
}
