/**
 * Node 专用 i18n（桌面打包写入 canvas-web/src/locales/index.js 覆盖浏览器版）。
 * canvas-server 引擎会 import providers → _shared → locales，不能依赖 vue-i18n。
 */
import zhCN from './zh-CN/index.js'
import en from './en/index.js'
import ja from './ja/index.js'
import ko from './ko/index.js'

export const LOCALE_STORAGE_KEY = 'huobao-locale'
export const SUPPORTED_LOCALES = ['zh-CN', 'en', 'ko', 'ja']

const messages = { 'zh-CN': zhCN, en, ko, ja }

function detectLocale() {
  const saved = globalThis.localStorage?.getItem(LOCALE_STORAGE_KEY)
  if (SUPPORTED_LOCALES.includes(saved)) return saved
  const lang = globalThis.navigator?.language?.toLowerCase() ?? ''
  if (lang.startsWith('zh')) return 'zh-CN'
  if (lang.startsWith('ko')) return 'ko'
  if (lang.startsWith('ja')) return 'ja'
  return 'en'
}

function resolveMessage(dict, key) {
  const parts = String(key || '').split('.')
  let cur = dict
  for (const part of parts) {
    if (cur == null || typeof cur !== 'object') return undefined
    cur = cur[part]
  }
  return typeof cur === 'string' ? cur : undefined
}

function formatMessage(text, params) {
  if (!params || typeof params !== 'object' || typeof text !== 'string') return text
  let out = text
  for (const [k, v] of Object.entries(params)) {
    out = out.replaceAll(`{${k}}`, String(v))
  }
  return out
}

const locale = { value: detectLocale() }

export const i18n = {
  global: {
    locale,
    t: (key, params) => {
      const primary = messages[locale.value] || messages['zh-CN']
      const text = resolveMessage(primary, key)
        ?? resolveMessage(messages['zh-CN'], key)
        ?? String(key || '')
      return formatMessage(text, params)
    },
  },
  install() {},
}

export default i18n
