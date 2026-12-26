import { Hono } from 'hono'
import { badRequest, success } from '../utils/response.js'
import {
  activateDesktopLicenseByCode,
  getDesktopLicenseView,
  heartbeatDesktopLicense,
  registerDesktopTrialByInvite,
} from '../services/desktop-license.js'

const app = new Hono()

// GET /api/v1/license/status — 获取桌面端授权状态（含激活码、到期时间、剩余时间、客服微信）
app.get('/status', async (c) => {
  const refresh = c.req.query('refresh') === '1'
  const view = refresh ? await heartbeatDesktopLicense(true) : getDesktopLicenseView()
  // 后台静默补跑一次节流心跳，不阻塞首屏返回
  if (!refresh && view.enabled && view.activated) {
    void heartbeatDesktopLicense(false)
  }
  return success(c, view)
})

// POST /api/v1/license/register-by-invite — 输入邀请码，自动生成 3 天试用激活码并绑定本机 + 写入 Real-API 配置
app.post('/register-by-invite', async (c) => {
  const body = await c.req.json().catch(() => ({}))
  try {
    const view = await registerDesktopTrialByInvite(String(body.invite_code || body.inviteCode || ''))
    return success(c, view)
  } catch (err: any) {
    return badRequest(c, err?.message || '邀请码验证失败')
  }
})

// POST /api/v1/license/activate — 使用已有激活码（试用/正式/永久版）激活或升级本机
app.post('/activate', async (c) => {
  const body = await c.req.json().catch(() => ({}))
  try {
    const view = await activateDesktopLicenseByCode(String(body.code || ''))
    return success(c, view)
  } catch (err: any) {
    return badRequest(c, err?.message || '激活失败')
  }
})

// POST /api/v1/license/heartbeat — 立即向服务端刷新授权状态（如客服后台延期/升级永久版后点一下即生效）
app.post('/heartbeat', async (c) => {
  try {
    const view = await heartbeatDesktopLicense(true)
    return success(c, view)
  } catch (err: any) {
    return badRequest(c, err?.message || '刷新授权状态失败')
  }
})

export default app
