/**
 * 画布路由：projects / graphs（整图快照，客户端权威）
 * SaaS：经 X-Lotus-User-Id 按 ownerUserId 隔离；独立版无该头则不隔离。
 */
import { sendJson, readJson, HttpError } from '../http.js'
import {
  assertProjectAccess,
  parseProjectMeta,
  readLotusUserId,
  serializeProjectMeta,
} from '../user-scope.js'

function mapProject(row) {
  if (!row) return null
  const meta = parseProjectMeta(row.meta)
  return {
    id: row.id,
    name: row.name,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    ownerUserId: row.ownerUserId || null,
    meta,
    isSample: meta.is_sample === true || Boolean(meta.sample_key),
    sampleKey: typeof meta.sample_key === 'string' ? meta.sample_key : null,
  }
}

export function canvasRoutes({ statements: q, transaction }) {
  return [
    {
      method: 'GET',
      pattern: /^\/api\/projects$/,
      async handler(req, res) {
        const userId = readLotusUserId(req)
        const rows = userId ? q.listProjectsByOwner.all(userId) : q.listProjects.all()
        const counts = new Map()
        for (const row of q.graphNodeCounts.all()) {
          try { counts.set(row.projectId, JSON.parse(row.data)?.nodes?.length || 0) } catch { counts.set(row.projectId, 0) }
        }
        sendJson(res, 200, rows.map((p) => ({
          ...mapProject(p),
          nodeCount: counts.get(p.id) || 0,
        })))
      },
    },
    {
      method: 'POST',
      pattern: /^\/api\/projects$/,
      async handler(req, res) {
        const body = await readJson(req)
        if (!body.id || !body.name) throw new HttpError(400, '缺少 id / name')
        const userId = readLotusUserId(req)
        const existing = q.getProject.get(String(body.id))
        if (existing) {
          const access = assertProjectAccess(existing, userId, { write: true })
          if (!access.ok) throw new HttpError(access.status, access.message)
        }
        const ts = new Date().toISOString()
        const owner = body.ownerUserId != null && body.ownerUserId !== ''
          ? String(body.ownerUserId)
          : (userId || null)
        // SaaS 下禁止冒充他人 owner
        const safeOwner = userId ? userId : owner
        const meta = body.meta && typeof body.meta === 'object'
          ? serializeProjectMeta(body.meta)
          : (existing?.meta || null)
        q.putProject.run(
          String(body.id),
          String(body.name),
          String(body.createdAt || existing?.createdAt || ts),
          String(body.updatedAt || ts),
          safeOwner,
          meta,
        )
        sendJson(res, 200, mapProject(q.getProject.get(String(body.id))))
      },
    },
    {
      method: 'POST',
      pattern: /^\/api\/projects\/claim-unowned$/,
      async handler(req, res) {
        const userId = readLotusUserId(req)
        if (!userId) throw new HttpError(400, '缺少用户')
        const result = q.claimUnownedProjects.run(userId)
        sendJson(res, 200, { ok: true, claimed: Number(result?.changes || 0) })
      },
    },
    {
      method: 'GET',
      pattern: /^\/api\/projects\/([^/]+)$/,
      async handler(req, res, { params: [id] }) {
        const userId = readLotusUserId(req)
        const project = q.getProject.get(id)
        const access = assertProjectAccess(project, userId)
        if (!access.ok) throw new HttpError(access.status, access.message)
        sendJson(res, 200, mapProject(project))
      },
    },
    {
      method: 'PUT',
      pattern: /^\/api\/projects\/([^/]+)$/,
      async handler(req, res, { params: [id] }) {
        const userId = readLotusUserId(req)
        const existing = q.getProject.get(id)
        const access = assertProjectAccess(existing, userId, { write: true })
        if (!access.ok) throw new HttpError(access.status, access.message)
        const body = await readJson(req)
        const meta = body.meta && typeof body.meta === 'object'
          ? serializeProjectMeta({ ...parseProjectMeta(existing.meta), ...body.meta })
          : null
        q.patchProject.run(
          body.name != null ? String(body.name) : null,
          body.updatedAt != null ? String(body.updatedAt) : null,
          meta,
          id,
        )
        const project = q.getProject.get(id)
        if (!project) throw new HttpError(404, '画布不存在')
        sendJson(res, 200, mapProject(project))
      },
    },
    {
      method: 'DELETE',
      pattern: /^\/api\/projects\/([^/]+)$/,
      async handler(req, res, { params: [id] }) {
        const userId = readLotusUserId(req)
        const existing = q.getProject.get(id)
        const access = assertProjectAccess(existing, userId, { write: true })
        if (!access.ok) throw new HttpError(access.status, access.message)
        transaction(() => {
          q.deleteProject.run(id)
          q.deleteGraph.run(id)
        })
        sendJson(res, 200, {
          ok: true,
          sampleKey: parseProjectMeta(existing?.meta).sample_key || null,
        })
      },
    },
    {
      method: 'GET',
      pattern: /^\/api\/graphs\/([^/]+)$/,
      async handler(req, res, { params: [projectId] }) {
        const userId = readLotusUserId(req)
        const project = q.getProject.get(projectId)
        const access = assertProjectAccess(project, userId)
        if (!access.ok) throw new HttpError(access.status, access.message)
        const row = q.getGraph.get(projectId)
        if (!row) throw new HttpError(404, '图不存在')
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Access-Control-Allow-Origin': '*',
        })
        res.end(row.data)
      },
    },
    {
      method: 'PUT',
      pattern: /^\/api\/graphs\/([^/]+)$/,
      async handler(req, res, { params: [projectId] }) {
        const userId = readLotusUserId(req)
        const project = q.getProject.get(projectId)
        // 允许先 PUT graph 再 POST project 的客户端：无项目时在 SaaS 下自动建壳
        if (!project) {
          if (!userId) throw new HttpError(404, '画布不存在')
        } else {
          const access = assertProjectAccess(project, userId, { write: true })
          if (!access.ok) throw new HttpError(access.status, access.message)
        }
        const graph = await readJson(req)
        if (typeof graph !== 'object' || graph === null || Array.isArray(graph)) {
          throw new HttpError(400, '图快照必须是 JSON 对象')
        }
        const nodes = Array.isArray(graph.nodes) ? graph.nodes : []
        const byId = new Map(nodes.map((n) => [n.id, n]))
        const shotHasVideo = new Set()
        for (const edge of graph.edges || []) {
          const source = byId.get(edge.source)
          const target = byId.get(edge.target)
          if (source?.data?.payload?.shotKind === 'shot' && target?.type === 'videoNode') {
            shotHasVideo.add(source.id)
          }
        }
        const edges = (graph.edges || []).filter((edge) => {
          const source = byId.get(edge.source)
          const target = byId.get(edge.target)
          if (!source || !target) return false
          const targetIsShot = target?.data?.payload?.shotKind === 'shot'
          const redundantRef = targetIsShot && shotHasVideo.has(target.id) && (
            source.type === 'imageNode' || !!source?.data?.payload?.assetKind
          )
          if (redundantRef) return false
          return true
        })
        const next = { ...graph, projectId, nodes, edges }
        const ts = String(next.updatedAt || new Date().toISOString())
        transaction(() => {
          if (!project && userId) {
            q.putProject.run(
              projectId,
              String(graph.title || graph.name || '未命名画布'),
              ts,
              ts,
              userId,
              null,
            )
          }
          q.putGraph.run(projectId, JSON.stringify(next), ts)
        })
        sendJson(res, 200, { ok: true })
      },
    },
  ]
}
