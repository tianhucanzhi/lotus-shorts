/**
 * Real-API 模型大厅单价（公开接口，按 model_id / name 匹配）
 * 视频：$/秒；图片：$/张
 */
import { computed, ref, type ComputedRef } from 'vue'

const HALL_URL = 'https://real-api.yunfm.cn/api/modelHall/list'
/** 大厅会加新模型，价格表不能永久缓存 */
const CACHE_TTL_MS = 60_000

const priceByKey = ref<Map<string, string>>(new Map())
let loadPromise: Promise<void> | null = null
let loadedAt = 0
/** 已为「查无」触发过补拉的模型键，避免 computed 内死循环请求 */
const missRefreshedKeys = new Set<string>()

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

function lookupPrice(map: Map<string, string>, modelName: string): string {
  const key = normalizeKey(modelName)
  if (!key) return ''
  return map.get(key)
    || map.get(key.replace(/\s+/g, '-'))
    || map.get(key.replace(/-/g, ' '))
    || ''
}

async function fetchHallPrices(force = false): Promise<void> {
  const fresh = priceByKey.value.size > 0 && Date.now() - loadedAt < CACHE_TTL_MS
  if (!force && fresh) return
  if (loadPromise) return loadPromise

  loadPromise = (async () => {
    try {
      const resp = await fetch(HALL_URL, {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      })
      if (!resp.ok) return
      const json = await resp.json().catch(() => null)
      const list = Array.isArray(json?.data) ? json.data : []
      const next = new Map<string, string>()
      for (const row of list) {
        const typeName = String(row?.model_type_name || '')
        const typeId = Number(row?.model_type_id)
        const kind: 'image' | 'video' | null = typeName.includes('视频') || typeId === 2
          ? 'video'
          : typeName.includes('图片') || typeId === 1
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
      if (next.size) {
        priceByKey.value = next
        loadedAt = Date.now()
        missRefreshedKeys.clear()
      }
    } catch {
      /* 拉价失败不影响选模型 */
    } finally {
      loadPromise = null
    }
  })()

  return loadPromise
}

export function priceLabelOfModel(modelName: string): string {
  // 读取 ref，保证 computed 在价格表更新后重算
  const map = priceByKey.value
  const label = lookupPrice(map, modelName)
  if (label || !modelName) return label

  const key = normalizeKey(modelName)
  // 表已有数据但缺这一条：多半是缓存早于大厅上新，补拉一次
  if (map.size > 0 && key && !missRefreshedKeys.has(key)) {
    missRefreshedKeys.add(key)
    void fetchHallPrices(true)
  } else if (map.size === 0) {
    void fetchHallPrices(false)
  }
  return ''
}

export function useRealApiModelPrices(): {
  ensureLoaded: (force?: boolean) => Promise<void>
  priceLabelOf: (modelName: string) => string
  ready: ComputedRef<boolean>
} {
  return {
    ensureLoaded: (force = false) => fetchHallPrices(force),
    priceLabelOf: priceLabelOfModel,
    ready: computed(() => priceByKey.value.size > 0),
  }
}
