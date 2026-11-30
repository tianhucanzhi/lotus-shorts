/**
 * 厂商图标 — 双主题本地托管（app/public/icons/{light,dark}/）
 * 推断逻辑与画布共用 shared/model-picker/modelIcon.js
 */
import { computed } from 'vue'
import { modelIconUrl as sharedModelIconUrl, providerIconFile } from '@lotus/model-picker'
import { resolvedTheme } from '~/composables/useTheme'

/** provider → 当前主题下的图标 URL；未知厂商返回 undefined（调用方回退字母徽标） */
export function providerIconUrl(provider?: string | null): string | undefined {
  const file = providerIconFile(provider)
  return file ? `/icons/${resolvedTheme.value}/${file}` : undefined
}

/** 模型感知的图标：模型名可识别厂商时优先，否则回退 provider */
export function modelIconUrl(provider?: string | null, model?: string | null): string | undefined {
  const url = sharedModelIconUrl(provider, model, {
    theme: resolvedTheme.value === 'dark' ? 'dark' : 'light',
    iconBase: '/icons',
  })
  return url || undefined
}

/** 供模板直接订阅主题切换（少数场景） */
export const iconTheme = computed(() => resolvedTheme.value)
