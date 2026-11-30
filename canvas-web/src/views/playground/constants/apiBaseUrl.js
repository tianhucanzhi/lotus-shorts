/**
 * API 基础地址（单一来源：@/config）
 *
 * 本文件保留独立实现（不 import '@/config'），以便 Node 校验脚本可直接 import
 * 而不依赖 vite alias。逻辑需与 @/config 保持一致：
 *   - 默认空串走同源反代（vite / lotus → Real-API）
 *   - PUBLIC_API_BASE_URL 仅作示例与回落展示
 */
export const PUBLIC_API_BASE_URL = 'https://real-api.yunfm.cn'

const viteEnv = typeof import.meta !== 'undefined' ? import.meta.env : undefined
const appConfig = typeof window !== 'undefined' ? (window.__APP_CONFIG__ || {}) : {}

export const DEFAULT_API_BASE_URL =
  appConfig.apiBaseUrl ??
  viteEnv?.VITE_API_BASE_URL ??
  ''
