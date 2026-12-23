export const REAL_API_TEXT_MODELS: string[]
export const REAL_API_REMOVED_TEXT_MODELS: string[]
export const REAL_API_IMAGE_MODELS: string[]
export const REAL_API_VIDEO_MODELS: string[]
export const REAL_API_REMOVED_VIDEO_MODELS: string[]
export const REAL_API_MODEL_ALIASES: Record<string, string>
export function mergeRealApiModels(
  existing: string[],
  recommended: string[],
  removed?: string[],
): { next: string[]; changed: boolean }
