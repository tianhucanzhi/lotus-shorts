/**
 * 桌面客户端（独立版）授权状态单例
 * - 启动时拉取 /api/v1/license/status
 * - 试用期间每分钟刷新本地剩余倒计时，到期自动锁定主体功能
 * - 激活/续期后自动触发余额刷新
 */
import { computed, ref } from 'vue'
import { licenseAPI } from '~/composables/useApi'
import { refreshBalance } from '~/composables/useRealApiBalance'

export interface DesktopLicenseState {
  enabled: boolean
  machine_id: string
  machine_name: string
  app_version: string
  activated: boolean
  valid: boolean
  expired: boolean
  disabled: boolean
  is_permanent: boolean
  reason: string
  code: string | null
  status: 'unactivated' | 'active' | 'expired' | 'disabled'
  expires_at: string | null
  remaining_ms: number | null
  remaining_text: string
  type: number | null
  type_label: string
  note: string
  activated_at: string | null
  last_heartbeat_at: string | null
  invite_code: string | null
  user_invite_code: string | null
  real_api_username: string | null
  support_wechat_qr: string
}

const license = ref<DesktopLicenseState | null>(null)
const loading = ref(false)
const loaded = ref(false)
let tickTimer: ReturnType<typeof setInterval> | null = null

function ensureCountdownTicker() {
  if (typeof window === 'undefined' || tickTimer) return
  tickTimer = setInterval(() => {
    const cur = license.value
    if (!cur?.enabled || !cur.activated || cur.is_permanent || !cur.valid) return
    if (cur.remaining_ms != null) {
      const nextMs = Math.max(0, cur.remaining_ms - 60_000)
      if (nextMs <= 0) {
        void loadLicense(true)
      } else {
        const totalMin = Math.floor(nextMs / 60_000)
        const days = Math.floor(totalMin / (60 * 24))
        const hours = Math.floor((totalMin % (60 * 24)) / 60)
        const mins = totalMin % 60
        const text = days > 0
          ? `剩余 ${days} 天 ${hours} 小时 ${mins} 分钟`
          : hours > 0
            ? `剩余 ${hours} 小时 ${mins} 分钟`
            : `剩余 ${Math.max(1, mins)} 分钟`
        license.value = { ...cur, remaining_ms: nextMs, remaining_text: text }
      }
    }
  }, 60_000)
}

export async function loadLicense(refresh = false): Promise<DesktopLicenseState | null> {
  if (typeof window === 'undefined') return null
  loading.value = true
  try {
    const data = await licenseAPI.status(refresh)
    license.value = data || null
    loaded.value = true
    if (data?.enabled) ensureCountdownTicker()
    return license.value
  } catch {
    loaded.value = true
    return license.value
  } finally {
    loading.value = false
  }
}

export async function registerTrialByInvite(inviteCode: string): Promise<DesktopLicenseState> {
  const data = await licenseAPI.registerByInvite(inviteCode)
  license.value = data
  loaded.value = true
  ensureCountdownTicker()
  void refreshBalance(true)
  return data
}

export async function activateLicenseByCode(code: string): Promise<DesktopLicenseState> {
  const data = await licenseAPI.activate(code)
  license.value = data
  loaded.value = true
  ensureCountdownTicker()
  void refreshBalance(true)
  return data
}

export async function heartbeatLicense(): Promise<DesktopLicenseState> {
  const data = await licenseAPI.heartbeat()
  license.value = data
  loaded.value = true
  return data
}

const isLocked = computed(() => Boolean(license.value?.enabled && !license.value?.valid))

export function useDesktopLicense() {
  return {
    license,
    loading,
    loaded,
    isLocked,
    loadLicense,
    registerTrialByInvite,
    activateLicenseByCode,
    heartbeatLicense,
  }
}
