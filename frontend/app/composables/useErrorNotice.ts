/**
 * 全局友好错误弹框（额度不足 / 请求过频等），由 app.vue 挂载 ErrorNoticeDialog。
 */
import { navigateTo } from '#app'
import { aiConfigAPI } from '~/composables/useApi'

const DEFAULT_REAL_API_SITE = 'https://real-api.yunfm.cn'

/** 直接在新标签页打开 Real-API 充值页（不离开当前工作台页面） */
export async function openRealApiRecharge(): Promise<void> {
  if (typeof window === 'undefined') return
  // 同步先占新标签页，避免异步拿票据后被浏览器拦截弹窗
  const popup = window.open('about:blank', '_blank')
  const openUrl = (url: string) => {
    if (popup && !popup.closed) {
      popup.location.href = url
    } else {
      window.open(url, '_blank', 'noopener,noreferrer')
    }
  }
  try {
    const account = await aiConfigAPI.getRealApiAccount().catch(() => null)
    const site = (account?.site_url || DEFAULT_REAL_API_SITE).replace(/\/+$/, '')
    const fallback = `${site}/console/recharge`
    const code = account?.activation_code
    if (!code) {
      openUrl(fallback)
      return
    }
    const ticket = await aiConfigAPI.realApiLoginTicket(code, '/console/recharge')
    openUrl(ticket?.login_url || fallback)
  } catch {
    openUrl(`${DEFAULT_REAL_API_SITE}/console/recharge`)
  }
}

export type ErrorNoticeKind = 'balance' | 'rateLimit' | 'info'

export type ErrorNoticeState = {
  open: boolean
  kind: ErrorNoticeKind
  title: string
  message: string
  primaryText: string
  secondaryText: string
  primaryAction: 'dismiss' | 'settings' | 'recharge'
}

const state = reactive<ErrorNoticeState>({
  open: false,
  kind: 'info',
  title: '',
  message: '',
  primaryText: '',
  secondaryText: '',
  primaryAction: 'dismiss',
})

export function useErrorNotice() {
  return state
}

export function showErrorNotice( partial: Omit<Partial<ErrorNoticeState>, 'open'> & Pick<ErrorNoticeState, 'title' | 'message'>): void {
  state.kind = partial.kind || 'info'
  state.title = partial.title
  state.message = partial.message
  state.primaryText = partial.primaryText || ''
  state.secondaryText = partial.secondaryText || ''
  state.primaryAction = partial.primaryAction || 'dismiss'
  state.open = true
}

export function closeErrorNotice(): void {
  state.open = false
}

export async function runErrorNoticePrimary(): Promise<void> {
  const action = state.primaryAction
  state.open = false
  if (action === 'settings') {
    await navigateTo('/settings')
    return
  }
  if (action === 'recharge') {
    await openRealApiRecharge()
  }
}
