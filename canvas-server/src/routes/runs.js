/**
 * 运行队列路由：runs（全量服务端执行的模型调用）+ 厂商连通测试
 */
import { sendJson, readJson, HttpError } from '../http.js'
import { readLotusUserId } from '../user-scope.js'

export function runsRoutes({ engine }) {
  return [
    {
      method: 'GET',
      pattern: /^\/api\/catalog$/,
      async handler(req, res) {
        sendJson(res, 200, engine.getCatalog())
      },
    },
    {
      method: 'POST',
      pattern: /^\/api\/runs$/,
      async handler(req, res) {
        const body = await readJson(req)
        if (!body.model || !body.endpointPath) throw new HttpError(400, '缺少 model / endpointPath')
        const ownerUserId = readLotusUserId(req)
        const runId = await engine.submitRun({
          ...body,
          ownerUserId,
          apiKey: String(body.apiKey || '').trim(),
        })
        sendJson(res, 202, { runId })
      },
    },
    {
      method: 'GET',
      pattern: /^\/api\/runs$/,
      async handler(req, res, { query }) {
        const rows = query.get('active') === '1' ? engine.listActiveRuns() : []
        sendJson(res, 200, rows)
      },
    },
    {
      method: 'GET',
      pattern: /^\/api\/runs\/([^/]+)$/,
      async handler(req, res, { params: [id] }) {
        const run = engine.getRun(id)
        if (!run) throw new HttpError(404, '运行不存在')
        sendJson(res, 200, engine.presentRun(run))
      },
    },
    {
      method: 'DELETE',
      pattern: /^\/api\/runs\/([^/]+)$/,
      async handler(req, res, { params: [id] }) {
        sendJson(res, 200, { ok: engine.cancelRun(id) })
      },
    },
    {
      // 误取消后的恢复：cancelled + 仍有厂商 taskLink → 重回 waiting 供 ticker 续轮询
      method: 'POST',
      pattern: /^\/api\/runs\/([^/]+)\/revive$/,
      async handler(req, res, { params: [id] }) {
        const row = engine.reviveCancelledRun(id)
        if (!row) throw new HttpError(409, '无法恢复该运行（非 cancelled 或缺少厂商任务）')
        sendJson(res, 200, engine.presentRun(row))
      },
    },
    {
      method: 'POST',
      pattern: /^\/api\/providers\/([a-z0-9-]+)\/test$/,
      async handler(req, res, { params: [providerId] }) {
        sendJson(res, 200, await engine.testProvider(providerId))
      },
    },
  ]
}
