/**
 * Real-API 推荐模型清单（莲花快捷配置 / 存量用户启动合并共用）
 * 只增不减时：改这里即可，前后端与启动迁移一起跟上。
 */

/** @type {string[]} 顺序对齐 Real-API 模型大厅「文本对话」priority（高→低） */
export const REAL_API_TEXT_MODELS = [
  'deepseek-v4.1-flash',
  'deepseek-v4.1-flash-1214',
  'deepseek-v4-pro',
  'gpt-6.3-astra',
  'gpt-6-astra',
  'claude fable 5.2',
  'claude opus 5.5',
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'qwen4-max',
  'qwen3.8-flash',
  'qwen3.8-max',
  'qwen3.8-max-real-api',
  'glm-5.3-flash',
  'glm-5.3',
  'gpt-5.6',
  'gpt-5.5',
  'gemini-3.8-flash',
  'grok-4.7',
  'kimi-k3',
  'MiniMax-M4',
  'claude sonnet 5',
  'gemini-3.1-pro-preview',
]

/** Real-API 已下线的文本模型：存量用户合并时同步移除 */
export const REAL_API_REMOVED_TEXT_MODELS = [
  'deepseek-v4-flash',
  'gpt-6.2-astra',
  'minimax-m3',
  'gpt-5.4-mini',
  'gpt-5.4-nano',
  'gpt-5.3-codex',
]

/** @type {string[]} */
export const REAL_API_IMAGE_MODELS = [
  'gpt-image-2.6-sunburst',
  'gpt-image-2.6-flare',
  'gpt-image-2.5-sunburst',
  'gpt-image-2.5-flare',
  'mai-image-2.7',
  'mai-image-2.7-flash',
  'nano-banana-2',
  'nano-banana-pro',
]

/** @type {string[]} */
export const REAL_API_VIDEO_MODELS = [
  'seedance-2-6-flash',
  'doubao-seedance-2.5',
  'seedance-2.5-flash',
  'wan3.0-video',
  'happywan',
  'happywan-prime',
  'gemini-omni-1.2-flash',
  'grok-imagine-video-1.5',
  'MiniMax-H3-Lite',
  'MiniMax-H3',
  'kling-v4',
]

/** Real-API 已下线的视频模型：存量用户合并时同步移除 */
export const REAL_API_REMOVED_VIDEO_MODELS = [
  'seedance-2.0-fast',
  'seedance-2-0-fast',
  'seedance-2-6',
  'seedance-2.6',
]

/** 旧模型名 / 大厅 model_id → 当前配置用 name（合并时先归一，避免重复条目） */
export const REAL_API_MODEL_ALIASES = {
  'seedance-2.6': 'seedance-2-6',
  'doubao-seedance-2-6': 'seedance-2-6',
  'doubao-seedance-2.6': 'seedance-2-6',
  'seedance-2.6-flash': 'seedance-2-6-flash',
  'doubao-seedance-2-6-flash': 'seedance-2-6-flash',
  'doubao-seedance-2.6-flash': 'seedance-2-6-flash',
  'seedance-2-5-flash': 'seedance-2.5-flash',
  'seedance-2-0-fast': 'seedance-2.0-fast',
  'doubao-seedance-2-5': 'doubao-seedance-2.5',
  'doubao-seedance-2.5-flash': 'seedance-2.5-flash',
  'wan3-video': 'wan3.0-video',
  // 文本：大厅 model_id → 展示/调用名
  'deepseek-flash': 'deepseek-v4.1-flash',
  'claude-fable-5.2': 'claude fable 5.2',
  'claude-opus-5-5': 'claude opus 5.5',
  'claude-sonnet-5': 'claude sonnet 5',
  'gpt-5.6-sol': 'gpt-5.6',
}

/**
 * 合并推荐模型与存量列表：
 * - 推荐模型按官方顺序排在前面
 * - removed 中已下线的官方模型同步移除
 * - 用户额外模型（不在推荐且不在 removed 里）保留在后面
 * - 已知别名归一，避免新旧名并存
 * @param {string[]} existing
 * @param {string[]} recommended
 * @param {string[]} [removed]
 * @returns {{ next: string[], changed: boolean }}
 */
export function mergeRealApiModels(existing, recommended, removed = []) {
  const alias = REAL_API_MODEL_ALIASES
  const removedSet = new Set((removed || []).map((m) => String(m || '').trim().toLowerCase()).filter(Boolean))
  const normalize = (m) => {
    const raw = String(m || '').trim()
    if (!raw) return ''
    return alias[raw] || alias[raw.toLowerCase()] || raw
  }

  const prevNorm = []
  const prevSeen = new Set()
  const extras = []
  for (const raw of existing || []) {
    const m = normalize(raw)
    if (!m || prevSeen.has(m)) continue
    prevSeen.add(m)
    prevNorm.push(m)
    if (!recommended.includes(m) && !removedSet.has(m.toLowerCase())) extras.push(m)
  }

  const out = []
  const outSeen = new Set()
  for (const m of recommended) {
    if (!m || outSeen.has(m)) continue
    out.push(m)
    outSeen.add(m)
  }
  for (const m of extras) {
    if (outSeen.has(m)) continue
    out.push(m)
    outSeen.add(m)
  }

  const changed = out.length !== prevNorm.length || out.some((m, i) => m !== prevNorm[i])
  return { next: out, changed }
}
