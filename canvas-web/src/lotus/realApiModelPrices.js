/**
 * Real-API 模型大厅单价（与主站 useRealApiModelPrices 同源）
 * 视频：$/秒；图片：$/张
 */
import { computed, ref } from 'vue'

const HALL_URL = 'https://real-api.yunfm.cn/api/modelHall/list'
const CACHE_TTL_MS = 60_000

const priceByKey = ref(new Map())
let loadPromise = null
let loadedAt = 0
const missRefreshedKeys = new Set()

function normalizeKey(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[_]+/g, '-')
    .replace(/\s+/g, ' ')
}

function formatUsdPrice(price, kind) {
  const n = Number(price)
  if (!Number.isFinite(n) || n < 0) return ''
  const digits = n >= 0.1 ? 2 : n >= 0.01 ? 3 : 4
  const unit = kind === 'video' ? '/秒' : '/张'
  return `$${n.toFixed(digits)}${unit}`
}

function remember(map, raw, label) {
  const key = normalizeKey(raw)
  if (!key || !label) return
  map.set(key, label)
  map.set(key.replace(/\s+/g, '-'), label)
  map.set(key.replace(/-/g, ' '), label)
}

function lookupPrice(map, modelName) {
  const key = normalizeKey(modelName)
  if (!key) return ''
  return map.get(key)
    || map.get(key.replace(/\s+/g, '-'))
    || map.get(key.replace(/-/g, ' '))
    || ''
}

async function fetchHallPrices(force = false) {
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
      const next = new Map()
      for (const row of list) {
        const typeName = String(row?.model_type_name || '')
        const typeId = Number(row?.model_type_id)
        const kind = typeName.includes('视频') || typeId === 2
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

export function priceLabelOf(modelName) {
  const map = priceByKey.value
  const label = lookupPrice(map, modelName)
  if (label || !modelName) return label

  const key = normalizeKey(modelName)
  if (map.size > 0 && key && !missRefreshedKeys.has(key)) {
    missRefreshedKeys.add(key)
    void fetchHallPrices(true)
  } else if (map.size === 0) {
    void fetchHallPrices(false)
  }
  return ''
}

export function ensureRealApiPrices(force = false) {
  return fetchHallPrices(force)
}

export function useRealApiModelPrices() {
  return {
    ensureLoaded: ensureRealApiPrices,
    priceLabelOf,
    ready: computed(() => priceByKey.value.size > 0),
  }
}
