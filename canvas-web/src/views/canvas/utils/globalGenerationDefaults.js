import { CANVAS_NODE_TYPES } from '../constants/nodeTypes'

export const GLOBAL_GENERATION_DEFAULTS_KEY = 'chatfire.canvas.globalGenerationDefaults'

export const IMAGE_ASPECT_OPTIONS = ['9:16', '16:9', '1:1']
export const VIDEO_ASPECT_OPTIONS = ['9:16', '16:9', '1:1']
export const VIDEO_RESOLUTION_OPTIONS = ['480p', '720p', '1080p']

export const FALLBACK_GLOBAL_GENERATION_DEFAULTS = Object.freeze({
  imageAspectRatio: '1:1',
  videoResolution: '720p',
  videoAspectRatio: '9:16',
})

function pickAllowed(value, allowed, fallback) {
  const next = String(value || '').trim()
  return allowed.includes(next) ? next : fallback
}

export function normalizeGlobalGenerationDefaults(raw = {}) {
  const source = raw && typeof raw === 'object' ? raw : {}
  return {
    imageAspectRatio: pickAllowed(
      source.imageAspectRatio,
      IMAGE_ASPECT_OPTIONS,
      FALLBACK_GLOBAL_GENERATION_DEFAULTS.imageAspectRatio,
    ),
    videoResolution: pickAllowed(
      source.videoResolution,
      VIDEO_RESOLUTION_OPTIONS,
      FALLBACK_GLOBAL_GENERATION_DEFAULTS.videoResolution,
    ),
    videoAspectRatio: pickAllowed(
      source.videoAspectRatio,
      VIDEO_ASPECT_OPTIONS,
      FALLBACK_GLOBAL_GENERATION_DEFAULTS.videoAspectRatio,
    ),
  }
}

export function readGlobalGenerationDefaults() {
  try {
    const raw = localStorage.getItem(GLOBAL_GENERATION_DEFAULTS_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    return normalizeGlobalGenerationDefaults(parsed)
  } catch {
    return { ...FALLBACK_GLOBAL_GENERATION_DEFAULTS }
  }
}

export function writeGlobalGenerationDefaults(patch = {}) {
  const next = normalizeGlobalGenerationDefaults({
    ...readGlobalGenerationDefaults(),
    ...patch,
  })
  try {
    localStorage.setItem(GLOBAL_GENERATION_DEFAULTS_KEY, JSON.stringify(next))
  } catch {}
  return next
}

/** 新建图片/视频节点写入 payload.params 的全局默认（显式 params 可覆盖） */
export function buildGlobalParamsForNodeType(type, defaults = readGlobalGenerationDefaults()) {
  const values = normalizeGlobalGenerationDefaults(defaults)
  if (type === CANVAS_NODE_TYPES.IMAGE) {
    return { size: values.imageAspectRatio }
  }
  if (type === CANVAS_NODE_TYPES.VIDEO) {
    return {
      resolution: values.videoResolution,
      aspect_ratio: values.videoAspectRatio,
    }
  }
  return {}
}
