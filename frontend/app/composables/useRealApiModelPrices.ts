/**
 * Real-API 模型大厅单价（公开接口，按 model_id / name 匹配）
 * 视频：$/秒；图片：$/张
 */
import { computed, ref, type ComputedRef } from 'vue'

const HALL_URL = 'https://real-api.yunfm.cn/api/modelHall/list'

const priceByKey = ref<Map<string, string>>(new Map())
let loadPromise: Promise<void> | null = null

function normalizeKey(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[_]+/g, '-')
    .replace(/\s+/g, ' ')
}

function formatUsdPrice(price: number, kind: 'image' | 'video'): string {
  const n = Number(price)
  if (!Number.isFinite(n) || n < 0) return ''
  const digits = n >= 0.1 ? 2 : n >= 0.01 ? 3 : 4
  const unit = kind === 'video' ? '/秒' : '/张'
  return `$${n.toFixed(digits)}${unit}`
}

function remember(map: Map<string, string>, raw: string, label: string) {
  const key = normalizeKey(raw)
  if (!key || !label) return
  map.set(key, label)
  map.set(key.replace(/\s+/g, '-'), label)
  map.set(key.replace(/-/g, ' '), label)
}

async function fetchHallPrices(): Promise<void> {
  if (priceByKey.value.size) return
  if (loadPromise) return loadPromise

  loadPromise = (async () => {
    try {
      const resp = await fetch(HALL_URL, { headers: { Accept: 'application/json' } })
      if (!resp.ok) return
      const json = await resp.json().catch(() => null)
      const list = Array.isArray(json?.data) ? json.data : []
      const next = new Map<string, string>()
      for (const row of list) {
        const typeName = String(row?.model_type_name || '')
        const kind: 'image' | 'video' | null = typeName.includes('视频')
          ? 'video'
          : typeName.includes('图片')
            ? 'image'
            : null
        if (!kind) continue
        const unit = row?.price_per_unit
        if (unit == null || unit === '') continue
        const label = formatUsdPrice(Number(unit), kind)
        if (!label) continue
        remember(next, String(row?.model_id || ''), label)
        remember(next, String(row?.name || ''), label)
      }
      priceByKey.value = next
    } catch {
      /* 拉价失败不影响选模型 */
    } finally {
      loadPromise = null
    }
  })()

  return loadPromise
}

export function priceLabelOfModel(modelName: string): string {
  const key = normalizeKey(modelName)
  if (!key) return ''
  return priceByKey.value.get(key)
    || priceByKey.value.get(key.replace(/\s+/g, '-'))
    || priceByKey.value.get(key.replace(/-/g, ' '))
    || ''
}

export function useRealApiModelPrices(): {
  ensureLoaded: () => Promise<void>
  priceLabelOf: (modelName: string) => string
  ready: ComputedRef<boolean>
} {
  return {
    ensureLoaded: fetchHallPrices,
    priceLabelOf: priceLabelOfModel,
    ready: computed(() => priceByKey.value.size > 0),
  }
}
