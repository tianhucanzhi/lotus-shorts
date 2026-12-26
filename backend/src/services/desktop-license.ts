/**
 * 桌面客户端（独立版）激活码与试用授权服务
 * 对接 Real-API License API（docs/jihuoma.md）与邀请码一键开户 API（docs/lotus-open-api.md）：
 * - 输入 6 位邀请码 → 自动创建 3 天试用激活码 + 绑定本机设备指纹 + 自动开通并写入 Real-API 三套 AI 配置
 * - 输入正式激活码 → 直接激活/升级为正式版或永久版
 * - 启动与定时心跳校验 → 检测后台禁用/延期/到期，到期后锁定主体功能
 */
import crypto from 'node:crypto'
import os from 'node:os'
import { eq } from 'drizzle-orm'
import { isSaas } from '../config/mode.js'
import { db, schema } from '../db/index.js'
import { now } from '../utils/response.js'
import { setRealApiAccount } from './app-settings.js'
import {
  REAL_API_IMAGE_MODELS,
  REAL_API_TEXT_MODELS,
  REAL_API_VIDEO_MODELS,
} from '../../../shared/real-api-models.mjs'
import { logTaskError, logTaskSuccess, logTaskWarn } from '../utils/task-logger.js'

const DEFAULT_BASE = 'https://real-api.yunfm.cn'
const DEFAULT_OPEN_TOKEN = 'v1_lotus_act_8Km2NpQ9xR4wY7cH3dJ6sU1aV5zE0bF9qM2tX7nP4kY8'
export const SUPPORT_WECHAT_QR = 'https://loutu.yunfm.cn/static/images/wx.png'

const MACHINE_ID_KEY = 'desktop_machine_id'
const LICENSE_KEY = 'desktop_license'
const INVITE_CODE_RE = /^[A-Za-z0-9]{4,16}$/

export interface StoredDesktopLicense {
  code: string
  machine_id: string
  status: 'active' | 'disabled' | 'expired'
  expires_at: string | null
  type: number
  type_label: string
  note: string
  activated_at: string | null
  last_seen_at: string | null
  last_heartbeat_at: string | null
  invite_code?: string | null
  user_invite_code?: string | null
  real_api_username?: string | null
}

export interface DesktopLicenseView {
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

function realApiBase(): string {
  return (process.env.REAL_API_BASE_URL || DEFAULT_BASE).replace(/\/+$/, '')
}

function openToken(): string {
  return (process.env.REAL_API_OPEN_TOKEN || DEFAULT_OPEN_TOKEN).trim()
}

function currentAppVersion(): string {
  return (process.env.LOTUS_VERSION || '4.2.0').trim()
}

/** 仅桌面/独立版启用客户端激活码门禁；Web SaaS 模式不启用 */
export function isDesktopLicenseRequired(): boolean {
  if (process.env.LOTUS_LICENSE_DISABLED === '1') return false
  return !isSaas()
}

function getSetting(key: string): string | null {
  const row = db.select().from(schema.appSettings).where(eq(schema.appSettings.key, key)).get()
  return row?.value ?? null
}

function setSetting(key: string, value: string): void {
  db.insert(schema.appSettings)
    .values({ key, value, updatedAt: now() })
    .onConflictDoUpdate({
      target: schema.appSettings.key,
      set: { value, updatedAt: now() },
    })
    .run()
}

/** 稳定设备指纹（同一台电脑长期不变，≤128 字符） */
export function getOrCreateMachineId(): string {
  const saved = getSetting(MACHINE_ID_KEY)?.trim()
  if (saved) return saved

  const macs: string[] = []
  const ifaces = os.networkInterfaces()
  for (const list of Object.values(ifaces)) {
    for (const item of list || []) {
      if (!item.internal && item.mac && item.mac !== '00:00:00:00:00:00') {
        macs.push(item.mac.toLowerCase())
      }
    }
  }
  macs.sort()
  const raw = [
    os.hostname(),
    os.platform(),
    os.arch(),
    os.cpus()[0]?.model || '',
    macs.join(','),
  ].join('|')
  const hash = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16).toUpperCase()
  const machineId = `LOTUS-PC-${hash}`
  setSetting(MACHINE_ID_KEY, machineId)
  return machineId
}

export function getStoredDesktopLicense(): StoredDesktopLicense | null {
  const raw = getSetting(LICENSE_KEY)
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || !parsed.code) return null
    return parsed as StoredDesktopLicense
  } catch {
    return null
  }
}

function saveStoredDesktopLicense(lic: StoredDesktopLicense): void {
  setSetting(LICENSE_KEY, JSON.stringify(lic))
}

function parseExpiresMs(expiresAt?: string | null): number | null {
  const s = String(expiresAt || '').trim()
  if (!s) return null
  // 文档格式 "YYYY-MM-DD HH:mm:ss"（北京时间 +08:00）
  const normalized = s.includes('T') ? s : s.replace(' ', 'T')
  const withTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized) ? normalized : `${normalized}+08:00`
  const t = Date.parse(withTz)
  return Number.isFinite(t) ? t : null
}

function isPermanentExpiry(expiresAt?: string | null): boolean {
  if (!expiresAt) return true
  const m = String(expiresAt).match(/^(\d{4})/)
  if (m && Number(m[1]) >= 2090) return true
  return false
}

function formatRemainingText(ms: number | null, isPermanent: boolean, expired: boolean, disabled: boolean): string {
  if (disabled) return '授权已禁用'
  if (isPermanent) return '永久正式版'
  if (expired || ms == null || ms <= 0) return '已到期'
  const totalMin = Math.floor(ms / 60_000)
  const days = Math.floor(totalMin / (60 * 24))
  const hours = Math.floor((totalMin % (60 * 24)) / 60)
  const mins = totalMin % 60
  if (days > 0) return `剩余 ${days} 天 ${hours} 小时 ${mins} 分钟`
  if (hours > 0) return `剩余 ${hours} 小时 ${mins} 分钟`
  return `剩余 ${Math.max(1, mins)} 分钟`
}

export function getDesktopLicenseView(): DesktopLicenseView {
  const enabled = isDesktopLicenseRequired()
  const machineId = getOrCreateMachineId()
  const machineName = os.hostname().slice(0, 128)
  const appVersion = currentAppVersion()
  const stored = getStoredDesktopLicense()

  if (!enabled) {
    return {
      enabled: false,
      machine_id: machineId,
      machine_name: machineName,
      app_version: appVersion,
      activated: true,
      valid: true,
      expired: false,
      disabled: false,
      is_permanent: true,
      reason: 'SaaS 模式无需本地激活码',
      code: null,
      status: 'active',
      expires_at: null,
      remaining_ms: null,
      remaining_text: 'SaaS 云端授权',
      type: null,
      type_label: '',
      note: '',
      activated_at: null,
      last_heartbeat_at: null,
      invite_code: null,
      user_invite_code: null,
      real_api_username: null,
      support_wechat_qr: SUPPORT_WECHAT_QR,
    }
  }

  if (!stored) {
    return {
      enabled: true,
      machine_id: machineId,
      machine_name: machineName,
      app_version: appVersion,
      activated: false,
      valid: false,
      expired: false,
      disabled: false,
      is_permanent: false,
      reason: '尚未激活，请输入邀请码免费试用 3 天或输入已有激活码',
      code: null,
      status: 'unactivated',
      expires_at: null,
      remaining_ms: null,
      remaining_text: '未激活',
      type: null,
      type_label: '',
      note: '',
      activated_at: null,
      last_heartbeat_at: null,
      invite_code: null,
      user_invite_code: null,
      real_api_username: null,
      support_wechat_qr: SUPPORT_WECHAT_QR,
    }
  }

  const isPermanent = isPermanentExpiry(stored.expires_at)
  const expMs = isPermanent ? null : parseExpiresMs(stored.expires_at)
  const remainingMs = expMs != null ? expMs - Date.now() : null
  const disabled = stored.status === 'disabled'
  const expired = !isPermanent && (stored.status === 'expired' || (remainingMs != null && remainingMs <= 0))
  const valid = !disabled && !expired

  const status: DesktopLicenseView['status'] = disabled ? 'disabled' : (expired ? 'expired' : 'active')
  const reason = disabled
    ? '当前激活码已被禁用，请联系客服处理'
    : expired
      ? '您的试用/授权已到期，请联系客服升级为永久正式版'
      : isPermanent
        ? '永久正式版已激活'
        : '授权有效'

  return {
    enabled: true,
    machine_id: machineId,
    machine_name: machineName,
    app_version: appVersion,
    activated: true,
    valid,
    expired,
    disabled,
    is_permanent: isPermanent,
    reason,
    code: stored.code,
    status,
    expires_at: stored.expires_at,
    remaining_ms: remainingMs != null ? Math.max(0, remainingMs) : null,
    remaining_text: formatRemainingText(remainingMs, isPermanent, expired, disabled),
    type: stored.type ?? 1,
    type_label: stored.type_label || (stored.type === 2 ? '企业版' : '个人版'),
    note: stored.note || (isPermanent ? '正式客户' : '试用客户'),
    activated_at: stored.activated_at,
    last_heartbeat_at: stored.last_heartbeat_at,
    invite_code: stored.invite_code ?? null,
    user_invite_code: stored.user_invite_code ?? null,
    real_api_username: stored.real_api_username ?? null,
    support_wechat_qr: SUPPORT_WECHAT_QR,
  }
}

async function fetchAccountByActivationCode(code: string): Promise<{ username?: string; user_invite_code?: string } | null> {
  try {
    const resp = await fetch(`${realApiBase()}/api/lotus/activationCode/openGetAccountByActivationCode`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${openToken()}`,
      },
      body: JSON.stringify({ code }),
      signal: AbortSignal.timeout(10_000),
    })
    const json = await resp.json().catch(() => null) as any
    if (resp.ok && json?.code === 1 && json.data) {
      return {
        username: json.data.username ? String(json.data.username) : undefined,
        user_invite_code: json.data.user_invite_code ? String(json.data.user_invite_code) : undefined,
      }
    }
  } catch { /* ignore */ }
  return null
}

/** 独立版写入 Real-API 文本 / 图片 / 视频三套默认 AI 配置（幂等） */
async function ensureStandaloneRealApiConfigs(apiKey: string, siteUrl: string) {
  if (!apiKey) return
  const base = (siteUrl || realApiBase()).replace(/\/+$/, '')
  const ts = now()
  const presets = [
    { serviceType: 'text', name: '莲花文本服务 · Real-API', models: REAL_API_TEXT_MODELS, priority: 101 },
    { serviceType: 'image', name: '莲花图片服务 · Real-API', models: REAL_API_IMAGE_MODELS, priority: 100 },
    { serviceType: 'video', name: '莲花视频服务 · Real-API', models: REAL_API_VIDEO_MODELS, priority: 99 },
  ] as const

  const existingRows = await db.select().from(schema.aiServiceConfigs)
  for (const item of presets) {
    const hit = existingRows.find((r) =>
      r.serviceType === item.serviceType
      && (/real-api\.yunfm\.cn|yunfm\.cn/.test(r.baseUrl || '') || /real-api/i.test(r.name || '')),
    )
    if (hit) {
      if (!hit.apiKey) {
        await db.update(schema.aiServiceConfigs)
          .set({ apiKey, baseUrl: base, isActive: true, updatedAt: ts })
          .where(eq(schema.aiServiceConfigs.id, hit.id))
      }
      continue
    }
    await db.insert(schema.aiServiceConfigs).values({
      userId: null,
      serviceType: item.serviceType,
      provider: 'openai',
      name: item.name,
      baseUrl: base,
      apiKey,
      model: JSON.stringify([...item.models]),
      priority: item.priority,
      isDefault: true,
      isActive: true,
      createdAt: ts,
      updatedAt: ts,
    })
  }
}

/** 使用已有激活码激活 / 升级本机 */
export async function activateDesktopLicenseByCode(
  rawCode: string,
  extra?: { invite_code?: string | null; user_invite_code?: string | null; real_api_username?: string | null },
): Promise<DesktopLicenseView> {
  const code = String(rawCode || '').trim()
  if (!code) throw new Error('请输入激活码')

  const machineId = getOrCreateMachineId()
  const machineName = os.hostname().slice(0, 128)
  const appVersion = currentAppVersion()

  const resp = await fetch(`${realApiBase()}/api/lotus/license/activate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      code,
      machine_id: machineId,
      machine_name: machineName,
      app_version: appVersion,
    }),
    signal: AbortSignal.timeout(20_000),
  })
  const json = await resp.json().catch(() => null) as any
  if (!resp.ok || !json || json.code !== 1 || json.data?.valid !== true) {
    const msg = json?.data?.reason || json?.msg || `激活失败 (${resp.status})`
    throw new Error(msg)
  }

  const data = json.data
  const prev = getStoredDesktopLicense()
  let realApiUsername = extra?.real_api_username ?? prev?.real_api_username ?? null
  let userInviteCode = extra?.user_invite_code ?? prev?.user_invite_code ?? null
  if (!realApiUsername || !userInviteCode) {
    const looked = await fetchAccountByActivationCode(data.code || code)
    if (looked?.username) realApiUsername = looked.username
    if (looked?.user_invite_code) userInviteCode = looked.user_invite_code
  }

  const stored: StoredDesktopLicense = {
    code: String(data.code || code),
    machine_id: machineId,
    status: data.status === 'disabled' ? 'disabled' : (data.is_expired ? 'expired' : 'active'),
    expires_at: data.expires_at ? String(data.expires_at) : null,
    type: Number(data.type || 1),
    type_label: String(data.type_label || (Number(data.type) === 2 ? '企业版' : '个人版')),
    note: String(data.note || ''),
    activated_at: data.activated_at ? String(data.activated_at) : now(),
    last_seen_at: data.last_seen_at ? String(data.last_seen_at) : now(),
    last_heartbeat_at: now(),
    invite_code: extra?.invite_code ?? prev?.invite_code ?? null,
    user_invite_code: userInviteCode,
    real_api_username: realApiUsername,
  }
  saveStoredDesktopLicense(stored)
  logTaskSuccess('DesktopLicense', 'activate', {
    code: stored.code,
    expiresAt: stored.expires_at,
    typeLabel: stored.type_label,
  })
  return getDesktopLicenseView()
}

/** 输入 6 位邀请码 → 自动生成 3 天试用激活码 + 绑定本机 + 开通并写入 Real-API 配置 */
export async function registerDesktopTrialByInvite(rawInviteCode: string): Promise<DesktopLicenseView> {
  const inviteCode = String(rawInviteCode || '').trim().toUpperCase()
  if (!INVITE_CODE_RE.test(inviteCode)) {
    throw new Error('请输入正确的邀请码（6 位字母或数字）')
  }

  const resp = await fetch(`${realApiBase()}/api/lotus/activationCode/openRegisterByInvite`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${openToken()}`,
    },
    body: JSON.stringify({
      invite_code: inviteCode,
      max_activations: 1,
      type: 1,
      source: 'lotus-shorts-desktop',
      remark: `莲花短剧桌面端3天试用 (${os.hostname().slice(0, 48)})`,
    }),
    signal: AbortSignal.timeout(25_000),
  })
  const json = await resp.json().catch(() => null) as any
  if (!resp.ok || !json || json.code !== 1 || !json.data?.activation_code) {
    throw new Error(json?.msg || `邀请码开户失败 (${resp.status})`)
  }

  const d = json.data
  const activationCode = String(d.activation_code).trim()

  // 写入 Real-API 账号与默认三套 AI 配置（开箱即用）
  try {
    if (d.api_key) {
      setRealApiAccount({
        username: String(d.username || ''),
        password: String(d.password || '123456'),
        api_key: String(d.api_key),
        site_url: String(d.site_url || realApiBase()),
        user_id: d.user_id != null ? Number(d.user_id) : null,
        activation_code: activationCode,
        user_invite_code: d.user_invite_code ? String(d.user_invite_code) : null,
        balance_usd: 1.0,
      }, null)
      await ensureStandaloneRealApiConfigs(String(d.api_key), String(d.site_url || realApiBase()))
    }
  } catch (err: any) {
    logTaskWarn('DesktopLicense', 'write-real-api-configs-warn', { error: err?.message })
  }

  // 立即调用 activate 绑定本机设备指纹
  return activateDesktopLicenseByCode(activationCode, {
    invite_code: inviteCode,
    user_invite_code: d.user_invite_code ? String(d.user_invite_code) : null,
    real_api_username: d.username ? String(d.username) : null,
  })
}

let lastHeartbeatTryAt = 0
const HEARTBEAT_MIN_GAP_MS = 3 * 60_000

/** 心跳校验：检测后台是否禁用、是否过期或是否已由客服延期/升级永久版 */
export async function heartbeatDesktopLicense(force = false): Promise<DesktopLicenseView> {
  if (!isDesktopLicenseRequired()) return getDesktopLicenseView()
  const stored = getStoredDesktopLicense()
  if (!stored?.code) return getDesktopLicenseView()

  const nowMs = Date.now()
  if (!force && nowMs - lastHeartbeatTryAt < HEARTBEAT_MIN_GAP_MS) {
    return getDesktopLicenseView()
  }
  lastHeartbeatTryAt = nowMs

  try {
    const resp = await fetch(`${realApiBase()}/api/lotus/license/heartbeat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: stored.code,
        machine_id: stored.machine_id || getOrCreateMachineId(),
        app_version: currentAppVersion(),
      }),
      signal: AbortSignal.timeout(15_000),
    })
    const json = await resp.json().catch(() => null) as any
    if (!json) return getDesktopLicenseView()

    if (json.code === 1 && json.data?.valid === true) {
      const data = json.data
      saveStoredDesktopLicense({
        ...stored,
        status: 'active',
        expires_at: data.expires_at ? String(data.expires_at) : null,
        type: Number(data.type || stored.type || 1),
        type_label: String(data.type_label || stored.type_label || '个人版'),
        note: String(data.note || stored.note || ''),
        last_seen_at: data.last_seen_at ? String(data.last_seen_at) : now(),
        last_heartbeat_at: now(),
      })
    } else if (json.code === 0) {
      const msg = String(json.msg || json.data?.reason || '')
      const isDisabled = /禁用/.test(msg) || json.data?.status === 'disabled'
      saveStoredDesktopLicense({
        ...stored,
        status: isDisabled ? 'disabled' : 'expired',
        expires_at: json.data?.expires_at ? String(json.data.expires_at) : stored.expires_at,
        last_heartbeat_at: now(),
      })
    }
  } catch (err: any) {
    logTaskError('DesktopLicense', 'heartbeat-network-error', { error: err?.message })
  }

  return getDesktopLicenseView()
}

let heartbeatInterval: ReturnType<typeof setInterval> | null = null

export function startDesktopLicenseHeartbeatLoop(): void {
  if (!isDesktopLicenseRequired() || heartbeatInterval) return
  void heartbeatDesktopLicense(true)
  heartbeatInterval = setInterval(() => {
    void heartbeatDesktopLicense(true)
  }, 30 * 60_000)
}
