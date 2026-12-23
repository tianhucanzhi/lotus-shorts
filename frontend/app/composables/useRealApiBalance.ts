/**
 * 全局 Real-API 账户余额状态（供顶栏用户名旁展示 + 每次 AI 消耗后自动防抖刷新）
 */
import { ref } from 'vue'
import { aiConfigAPI } from '~/composables/useApi'

const balanceUsd = ref<number | null>(null)
const loading = ref(false)
const hasAccount = ref(false)

let cachedAccount: { user_id?: number | null; username?: string; password?: string } | null = null
let lastFetchedAt = 0
let inFlight: Promise<number | null> | null = null
let debounceTimer: ReturnType<typeof setTimeout> | null = null
let accountChecked = false

const MIN_INTERVAL_MS = 2500

export function resetBalanceCache() {
  balanceUsd.value = null
  hasAccount.value = false
  cachedAccount = null
  accountChecked = false
  lastFetchedAt = 0
  if (debounceTimer) {
    clearTimeout(debounceTimer)
    debounceTimer = null
  }
}

export async function refreshBalance(force = false): Promise<number | null> {
  if (typeof window === 'undefined') return balanceUsd.value
  const nowMs = Date.now()
  if (!force && nowMs - lastFetchedAt < MIN_INTERVAL_MS) return balanceUsd.value
  if (inFlight) return inFlight

  inFlight = (async () => {
    loading.value = true
    try {
      if (!cachedAccount || force || !accountChecked) {
        const acc = await aiConfigAPI.getRealApiAccount().catch(() => null)
        accountChecked = true
        if (!acc || (!acc.user_id && !acc.username && !acc.api_key)) {
          hasAccount.value = false
          cachedAccount = null
          balanceUsd.value = null
          return null
        }
        hasAccount.value = true
        cachedAccount = {
          user_id: acc.user_id ?? null,
          username: acc.username || '',
          password: acc.password || '',
        }
        if (acc.balance_usd != null && balanceUsd.value == null) {
          balanceUsd.value = Number(acc.balance_usd)
        }
      }

      if (!cachedAccount) return null
      const res = await aiConfigAPI.realApiBalance({
        user_id: cachedAccount.user_id ?? undefined,
        username: cachedAccount.username || undefined,
        password: cachedAccount.password || undefined,
      })
      lastFetchedAt = Date.now()
      if (res?.balance_usd != null && Number.isFinite(Number(res.balance_usd))) {
        balanceUsd.value = Number(res.balance_usd)
      }
      return balanceUsd.value
    } catch {
      return balanceUsd.value
    } finally {
      loading.value = false
      inFlight = null
    }
  })()

  return inFlight
}

/** 每次 AI 调用或异步任务完成后触发：防抖合并短时间内的多次消耗，只发一次余额刷新 */
export function scheduleBalanceRefresh(delayMs = 1800) {
  if (typeof window === 'undefined') return
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => {
    debounceTimer = null
    void refreshBalance(false)
  }, delayMs)
}

export function useRealApiBalance() {
  return {
    balanceUsd,
    loading,
    hasAccount,
    refreshBalance,
    scheduleBalanceRefresh,
    resetBalanceCache,
  }
}
