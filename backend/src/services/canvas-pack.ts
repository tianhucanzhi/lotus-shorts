/**
 * 画布导入/导出包：manifest.json + graph.json + media/（相对 DATA_ROOT）
 */
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import {
  CANVAS_SERVER_HOST,
  CANVAS_SERVER_PORT,
  ensureCanvasServer,
} from './canvas-embed.js'
import { DATA_ROOT, PROJECT_ROOT } from '../utils/paths.js'
import { zipStore, unzipStore } from '../utils/zip-store.js'

export const CANVAS_PACK_VERSION = 1
export const MAX_CANVAS_PROJECTS = 50

export type CanvasPackManifest = {
  version: number
  title: string
  exportedAt: string
  sourceProjectId: string
  stats: { nodes: number; edges: number; mediaFiles: number; externalUrls: number }
}

export type ExportCanvasPackResult = {
  filename: string
  zip: Buffer
  manifest: CanvasPackManifest
}

export type ImportCanvasPackResult = {
  projectId: string
  name: string
  mediaFiles: number
  externalUrls: number
}

function isSafeRelPath(rel: string) {
  if (!rel || rel.includes('\0')) return false
  const norm = rel.replace(/\\/g, '/')
  if (norm.startsWith('/') || /^[a-zA-Z]:/.test(norm)) return false
  const parts = norm.split('/')
  return !parts.some((p) => p === '..')
}

/** 把画布 URL 解析为 DATA_ROOT 下相对路径（posix） */
export function resolveLocalMediaRel(rawUrl: string): string | null {
  const url = String(rawUrl || '').trim()
  if (!url) return null

  const staticMatch = url.match(/(?:^|\/)(static\/[^\s?#]+)/i)
  if (staticMatch) {
    const rel = staticMatch[1].replace(/^\/+/, '').replace(/\\/g, '/')
    const abs = path.join(DATA_ROOT, ...rel.split('/'))
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) return rel
    return null
  }

  const fileMatch = url.match(/\/(?:canvas-api|api)\/files\/([A-Za-z0-9._-]+)/)
  if (fileMatch) {
    const rel = `canvas/files/${fileMatch[1]}`
    const abs = path.join(DATA_ROOT, 'canvas', 'files', fileMatch[1])
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) return rel
    return null
  }

  try {
    const u = new URL(url)
    if (u.pathname.startsWith('/static/')) {
      const rel = u.pathname.replace(/^\//, '')
      const abs = path.join(DATA_ROOT, ...rel.split('/'))
      if (fs.existsSync(abs) && fs.statSync(abs).isFile()) return rel
    }
    const m = u.pathname.match(/\/(?:canvas-api|api)\/files\/([A-Za-z0-9._-]+)/)
    if (m) {
      const rel = `canvas/files/${m[1]}`
      const abs = path.join(DATA_ROOT, 'canvas', 'files', m[1])
      if (fs.existsSync(abs) && fs.statSync(abs).isFile()) return rel
    }
  } catch {
    /* ignore */
  }

  return null
}

function walkStrings(value: unknown, visit: (s: string) => void) {
  if (typeof value === 'string') {
    visit(value)
    return
  }
  if (!value || typeof value !== 'object') return
  if (Array.isArray(value)) {
    for (const item of value) walkStrings(item, visit)
    return
  }
  for (const v of Object.values(value as Record<string, unknown>)) {
    walkStrings(v, visit)
  }
}

function collectMediaFromGraph(graph: unknown): {
  mediaRels: string[]
  externalUrls: number
} {
  const found = new Set<string>()
  let externalUrls = 0
  walkStrings(graph, (s) => {
    const looksMedia =
      /\/static\//i.test(s)
      || /\/(?:canvas-api|api)\/files\//i.test(s)
      || /^https?:\/\//i.test(s)
      || /\.(png|jpe?g|webp|gif|mp4|webm|mov|m4v)(\?|#|$)/i.test(s)
    if (!looksMedia) return
    const rel = resolveLocalMediaRel(s)
    if (rel) {
      found.add(rel)
      return
    }
    if (/^https?:\/\//i.test(s) || /\/static\//i.test(s) || /\/files\//i.test(s)) {
      externalUrls += 1
    }
  })
  return { mediaRels: [...found], externalUrls }
}

async function canvasApi<T = any>(
  apiPath: string,
  opts: { method?: string; body?: unknown; userId?: number | null } = {},
): Promise<{ ok: boolean; status: number; data: T }> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json'
  if (opts.userId != null && Number(opts.userId) > 0) {
    headers['X-Lotus-User-Id'] = String(opts.userId)
  }
  const resp = await fetch(`http://${CANVAS_SERVER_HOST}:${CANVAS_SERVER_PORT}${apiPath}`, {
    method: opts.method || 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    signal: AbortSignal.timeout(60_000),
  })
  const text = await resp.text()
  let data: any = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = text
  }
  return { ok: resp.ok, status: resp.status, data }
}

function sanitizeFilename(name: string) {
  const base = String(name || 'canvas')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
  return `${base || 'canvas'}.lotus-canvas.zip`
}

function newProjectId() {
  return `canvas_${Date.now()}_${randomUUID().slice(0, 8)}`
}

export async function exportCanvasProjectPack(
  projectId: string,
  opts: { userId?: number | null } = {},
): Promise<ExportCanvasPackResult> {
  await ensureCanvasServer({ projectRoot: PROJECT_ROOT, dataRoot: DATA_ROOT })
  const id = String(projectId || '').trim()
  if (!id) throw new Error('缺少项目 id')

  const projectResp = await canvasApi(`/api/projects/${encodeURIComponent(id)}`, {
    userId: opts.userId,
  })
  if (!projectResp.ok) throw new Error(projectResp.data?.message || '画布不存在或无权导出')

  const graphResp = await canvasApi(`/api/graphs/${encodeURIComponent(id)}`, {
    userId: opts.userId,
  })
  if (!graphResp.ok) throw new Error(graphResp.data?.message || '读取画布图失败')

  const project = projectResp.data as { id?: string; name?: string }
  const graph = graphResp.data
  if (!graph || typeof graph !== 'object' || Array.isArray(graph)) {
    throw new Error('画布图数据无效')
  }

  const { mediaRels, externalUrls } = collectMediaFromGraph(graph)
  const entries: { name: string; data: Buffer }[] = []
  let mediaFiles = 0
  for (const rel of mediaRels) {
    if (!isSafeRelPath(rel)) continue
    const abs = path.join(DATA_ROOT, ...rel.split('/'))
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) continue
    entries.push({
      name: `media/${rel}`,
      data: fs.readFileSync(abs),
    })
    mediaFiles += 1
  }

  const title = String(project?.name || id)
  const manifest: CanvasPackManifest = {
    version: CANVAS_PACK_VERSION,
    title,
    exportedAt: new Date().toISOString(),
    sourceProjectId: id,
    stats: {
      nodes: Array.isArray((graph as any).nodes) ? (graph as any).nodes.length : 0,
      edges: Array.isArray((graph as any).edges) ? (graph as any).edges.length : 0,
      mediaFiles,
      externalUrls,
    },
  }

  entries.unshift(
    { name: 'manifest.json', data: Buffer.from(JSON.stringify(manifest, null, 2), 'utf8') },
    { name: 'graph.json', data: Buffer.from(JSON.stringify(graph, null, 2), 'utf8') },
  )

  return {
    filename: sanitizeFilename(title),
    zip: zipStore(entries),
    manifest,
  }
}

function findZipEntry(entries: { name: string; data: Buffer }[], baseName: string) {
  const want = baseName.toLowerCase()
  return entries.find((e) => {
    const n = e.name.replace(/\\/g, '/').toLowerCase()
    return n === want || n.endsWith(`/${want}`)
  })
}

export async function importCanvasProjectPack(
  zipBuf: Buffer,
  opts: { userId?: number | null; preferredName?: string | null } = {},
): Promise<ImportCanvasPackResult> {
  await ensureCanvasServer({ projectRoot: PROJECT_ROOT, dataRoot: DATA_ROOT })

  const listResp = await canvasApi<any[]>('/api/projects', { userId: opts.userId })
  if (!listResp.ok) throw new Error('无法读取画布列表')
  const rows = Array.isArray(listResp.data) ? listResp.data : []
  if (rows.length >= MAX_CANVAS_PROJECTS) {
    throw new Error(`最多创建 ${MAX_CANVAS_PROJECTS} 个画布`)
  }

  const entries = unzipStore(zipBuf)
  const manifestEntry = findZipEntry(entries, 'manifest.json')
  const graphEntry = findZipEntry(entries, 'graph.json')
  if (!manifestEntry || !graphEntry) {
    throw new Error('无效的画布包：缺少 manifest.json 或 graph.json')
  }

  let manifest: any
  let graph: any
  try {
    manifest = JSON.parse(manifestEntry.data.toString('utf8'))
    graph = JSON.parse(graphEntry.data.toString('utf8'))
  } catch {
    throw new Error('画布包 JSON 解析失败')
  }
  if (!graph || typeof graph !== 'object' || Array.isArray(graph)) {
    throw new Error('graph.json 必须是对象')
  }
  if (!Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) {
    throw new Error('graph.json 需包含 nodes / edges 数组')
  }

  let mediaFiles = 0
  for (const entry of entries) {
    const name = entry.name.replace(/\\/g, '/')
    const m = name.match(/(?:^|\/)media\/(.+)$/i)
    if (!m) continue
    const rel = m[1]
    if (!isSafeRelPath(rel)) continue
    const abs = path.join(DATA_ROOT, ...rel.split('/'))
    fs.mkdirSync(path.dirname(abs), { recursive: true })
    if (!fs.existsSync(abs) || fs.statSync(abs).size !== entry.data.length) {
      fs.writeFileSync(abs, entry.data)
    }
    mediaFiles += 1
  }

  const { externalUrls } = collectMediaFromGraph(graph)
  const projectId = newProjectId()
  const ts = new Date().toISOString()
  const name = String(
    opts.preferredName
      || manifest?.title
      || manifest?.projectName
      || `导入画布 ${new Date().toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}`,
  ).trim().slice(0, 80) || `导入画布`

  const created = await canvasApi('/api/projects', {
    method: 'POST',
    userId: opts.userId,
    body: {
      id: projectId,
      name,
      createdAt: ts,
      updatedAt: ts,
      meta: {
        imported: true,
        pack_version: Number(manifest?.version) || CANVAS_PACK_VERSION,
        source_project_id: manifest?.sourceProjectId || null,
      },
    },
  })
  if (!created.ok) {
    throw new Error(created.data?.message || `创建画布失败 HTTP ${created.status}`)
  }

  const put = await canvasApi(`/api/graphs/${encodeURIComponent(projectId)}`, {
    method: 'PUT',
    userId: opts.userId,
    body: { ...graph, projectId, updatedAt: ts },
  })
  if (!put.ok) {
    throw new Error(put.data?.message || `写入画布图失败 HTTP ${put.status}`)
  }

  return { projectId, name, mediaFiles, externalUrls }
}
