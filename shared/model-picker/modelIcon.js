/**
 * 厂商 / 模型图标推断 — 主站与画布共用
 * 图标托管在 {iconBase}/{light|dark}/
 */

export const PROVIDER_ICON_FILES = {
  openai: 'openai.png',
  gemini: 'gemini-color.png',
  volcengine: 'volcengine-color.png',
  minimax: 'minimax-color.png',
  claude: 'claude-color.png',
  deepseek: 'deepseek-color.png',
  doubao: 'doubao-color.png',
  moonshot: 'kimi-color.png',
  qwen: 'qwen-color.png',
  aliyun: 'qwen-color.png',
  zhipu: 'zhipu-color.png',
  xai: 'grok.png',
  xiaomi: 'xiaomi-color.png',
  vidu: 'vidu-color.png',
  ollama: 'ollama.png',
  midjourney: 'midjourney.png',
  microsoft: 'microsoft-color.png',
}

export const FACTORY_LABELS = {
  claude: 'Claude',
  deepseek: 'DeepSeek',
  gemini: 'Gemini',
  minimax: 'MiniMax',
  moonshot: 'Moonshot',
  openai: 'OpenAI',
  qwen: 'Qwen',
  vidu: 'Vidu',
  volcengine: 'Volcengine',
  zhipu: 'Zhipu',
  google: 'Google',
  doubao: 'Doubao',
  xai: 'xAI',
  ollama: 'Ollama',
  midjourney: 'Midjourney',
  aliyun: 'Qwen',
  microsoft: 'Microsoft',
}

/** 模型名 → 厂商（openai 兼容网关时按模型名展示真实厂商） */
const MODEL_PROVIDER_HINTS = [
  [/deepseek/i, 'deepseek'],
  [/claude/i, 'claude'],
  [/gemini|banana/i, 'gemini'],
  [/mai-image|^mai[\d.-]/i, 'microsoft'],
  [/kimi|moonshot/i, 'moonshot'],
  [/qwen|^wan[\d.-]|\/wan-|alibaba\/wan|happywan/i, 'qwen'],
  [/glm|zhipu|chatglm/i, 'zhipu'],
  [/grok/i, 'xai'],
  [/minimax|hailuo/i, 'minimax'],
  [/seedance|doubao|jimeng/i, 'doubao'],
  [/vidu/i, 'vidu'],
  [/midjourney|\bmj\b/i, 'midjourney'],
  [/ollama/i, 'ollama'],
  [/^(gpt|chatgpt|o[1-9])/i, 'openai'],
]

export function providerIconFile(provider) {
  return PROVIDER_ICON_FILES[String(provider || '').toLowerCase()] || ''
}

export function inferProviderFromModel(model) {
  const m = String(model || '')
  for (const [re, p] of MODEL_PROVIDER_HINTS) {
    if (re.test(m)) return p
  }
  return ''
}

export function resolveBrandKey(option = {}) {
  const model = option.modelName || option.model || option.value || ''
  const inferred = inferProviderFromModel(model)
  if (inferred) return inferred
  const fromProvider = String(option.provider || option.providerCode || '').trim().toLowerCase()
  if (fromProvider && fromProvider !== 'openai' && fromProvider !== 'other' && FACTORY_LABELS[fromProvider]) {
    return fromProvider
  }
  const fromFactory = String(option.factory || '').trim().toLowerCase()
  if (fromFactory && fromFactory !== 'openai' && fromFactory !== 'other' && FACTORY_LABELS[fromFactory]) {
    return fromFactory
  }
  return 'other'
}

export function factoryLabel(code, otherLabel = '其他') {
  const key = String(code || '').trim().toLowerCase()
  if (FACTORY_LABELS[key]) return FACTORY_LABELS[key]
  if (key && key !== 'other' && !key.includes('·')) return String(code)
  return otherLabel
}

/**
 * @param {object} option
 * @param {{ theme?: 'light'|'dark', iconBase?: string }} [opts]
 */
export function resolveOptionIconUrl(option, opts = {}) {
  if (!option) return ''
  const theme = opts.theme === 'dark' ? 'dark' : 'light'
  const base = String(opts.iconBase || '/icons').replace(/\/$/, '')
  const toUrl = (file) => (file ? `${base}/${theme}/${file}` : '')

  if (option.icon) {
    const icon = String(option.icon)
    if (icon.startsWith('http://') || icon.startsWith('https://') || icon.startsWith('/')) return icon
    return toUrl(icon)
  }

  const model = option.modelName || option.model || option.value || ''
  const inferred = inferProviderFromModel(model)
  if (inferred) return toUrl(providerIconFile(inferred))

  const provider = String(option.provider || option.providerCode || '').toLowerCase()
  if (!provider || provider === 'openai' || provider === 'other') return ''
  return toUrl(providerIconFile(provider))
}

/** 仅返回文件名（写入 catalog 等场景） */
export function modelIconFile(provider, model) {
  const inferred = inferProviderFromModel(model)
  if (inferred) return providerIconFile(inferred)
  const p = String(provider || '').toLowerCase()
  if (!p || p === 'openai' || p === 'other') return ''
  return providerIconFile(p)
}

/** 兼容主站旧 API：provider + model → 图标 URL */
export function modelIconUrl(provider, model, opts = {}) {
  return resolveOptionIconUrl({ provider, model, modelName: model }, opts)
}
