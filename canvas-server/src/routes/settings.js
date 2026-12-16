/**
 * 设置路由：API Key / baseUrl 覆盖 / 网关地址（整块 JSON 存取，前端镜像写入）
 * SaaS：按 X-Lotus-User-Id 隔离，禁止全局 Key 串号。
 */
import { sendJson, readJson, HttpError } from '../http.js'
import {
  readLotusUserId,
  settingsStorageName,
  stripSettingsStoragePrefix,
  USER_SCOPED_SETTING_NAMES,
} from '../user-scope.js'

function parseSettingValue(value) {
  try { return JSON.parse(value) } catch { return value }
}

export function settingsRoutes({ statements: q, transaction }) {
  return [
    {
      method: 'GET',
      pattern: /^\/api\/settings$/,
      async handler(req, res) {
        const userId = readLotusUserId(req)
        let rows
        if (userId) {
          // 只读本用户前缀；不回落全局 Key（避免串到别人的 Real-API）
          rows = q.listSettingsByPrefix.all(`u:${userId}:%`)
        } else {
          // 独立版：未加前缀的旧行；跳过遗留的 u:* 以免脏数据
          rows = q.listSettings.all().filter((row) => !String(row.name || '').startsWith('u:'))
        }
        const settings = {}
        for (const row of rows) {
          const name = stripSettingsStoragePrefix(row.name, userId)
          if (!name) continue
          if (userId && !USER_SCOPED_SETTING_NAMES.has(name)) continue
          settings[name] = parseSettingValue(row.value)
        }
        sendJson(res, 200, settings)
      },
    },
    {
      method: 'PUT',
      pattern: /^\/api\/settings$/,
      async handler(req, res) {
        const userId = readLotusUserId(req)
        const body = await readJson(req)
        if (typeof body !== 'object' || body === null || Array.isArray(body)) {
          throw new HttpError(400, 'settings 必须是 { name: value } 对象')
        }
        transaction(() => {
          for (const [name, value] of Object.entries(body)) {
            if (!name) continue
            // SaaS 只允许写入可隔离项；独立版保持原语义
            if (userId && !USER_SCOPED_SETTING_NAMES.has(name)) continue
            const storageName = settingsStorageName(name, userId)
            if (!storageName) continue
            q.putSetting.run(storageName, JSON.stringify(value ?? ''))
          }
        })
        sendJson(res, 200, { ok: true })
      },
    },
  ]
}
