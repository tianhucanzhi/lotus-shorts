/**
 * SaaS 画布示例：每账号发一份「案例-持械入宋」私有副本。
 * 底板为 backend/assets/canvas-samples/<key>/（只读），用户改动永不回写模板。
 */
import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import { eq } from 'drizzle-orm'
import { isSaas } from '../config/mode.js'
import { db, schema } from '../db/index.js'
import { settingsKeyForUser } from './auth.js'
import {
  CANVAS_SERVER_HOST,
  CANVAS_SERVER_PORT,
  ensureCanvasServer,
} from './canvas-embed.js'
import { PROJECT_ROOT, DATA_ROOT } from '../utils/paths.js'
import { now } from '../utils/response.js'

export const CANVAS_SAMPLE_KEY = 'chi-xie-rusong'
export const CANVAS_SAMPLE_TITLE = '案例-持械入宋'
export const CANVAS_SAMPLE_PACK_VERSION = 1

const STATE_KEY = 'canvas_sample_state'
const ensuringUsers = new Set<number>()

type SampleState = {
  [key: string]: {
    status: 'ready' | 'retired'
    projectId?: string
    version?: number
  }
}

function packDir(key: string) {
  return path.join(PROJECT_ROOT, 'backend', 'assets', 'canvas-samples', key)
}

/**
 * 将模板包 media/ 落到 DATA_ROOT（如 media/static/merged/xxx.mp4 → data/static/merged/xxx.mp4）。
 * 桌面版 / 新机器无本地合成文件时，拼接成片预览依赖此步骤。
 */
export function materializeSamplePackMedia(key: string = CANVAS_SAMPLE_KEY): number {
  const mediaRoot = path.join(packDir(key), 'media')
  if (!fs.existsSync(mediaRoot)) return 0
  let copied = 0
  const walk = (dir: string, rel = '') => {
    for (const name of fs.readdirSync(dir)) {
      const abs = path.join(dir, name)
      const st = fs.statSync(abs)
      const relPath = rel ? path.join(rel, name) : name
      if (st.isDirectory()) {
        walk(abs, relPath)
        continue
      }
      const dest = path.join(DATA_ROOT, relPath)
      fs.mkdirSync(path.dirname(dest), { recursive: true })
      if (!fs.existsSync(dest) || fs.statSync(dest).size !== st.size) {
        fs.copyFileSync(abs, dest)
        copied += 1
      }
    }
  }
  walk(mediaRoot)
  if (copied > 0) {
    console.log(`[sample-canvas] materialized ${copied} media file(s) for ${key} → ${DATA_ROOT}`)
  }
  return copied
}

function loadPack(key: string): { manifest: any; graph: any } | null {
  const dir = packDir(key)
  const manifestPath = path.join(dir, 'manifest.json')
  const graphPath = path.join(dir, 'graph.json')
  if (!fs.existsSync(manifestPath) || !fs.existsSync(graphPath)) return null
  try {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    const graph = JSON.parse(fs.readFileSync(graphPath, 'utf8'))
    if (!manifest?.key || !graph || typeof graph !== 'object') return null
    return { manifest, graph }
  } catch (err) {
    console.warn('[sample-canvas] 读取模板失败', key, err)
    return null
  }
}

function readState(userId: number): SampleState {
  const key = settingsKeyForUser(STATE_KEY, userId)
  const row = db.select().from(schema.appSettings).where(eq(schema.appSettings.key, key)).get()
  if (!row?.value) return {}
  try {
    const v = JSON.parse(row.value)
    return v && typeof v === 'object' && !Array.isArray(v) ? v as SampleState : {}
  } catch {
    return {}
  }
}

function writeState(userId: number, state: SampleState) {
  const key = settingsKeyForUser(STATE_KEY, userId)
  const value = JSON.stringify(state)
  db.insert(schema.appSettings)
    .values({ key, value, updatedAt: now() })
    .onConflictDoUpdate({
      target: schema.appSettings.key,
      set: { value, updatedAt: now() },
    })
    .run()
}

function sampleProjectId(userId: number, key: string) {
  return `canvas_sample_${key.replace(/[^a-z0-9_-]/gi, '_')}_${userId}`
}

async function canvasFetch(
  apiPath: string,
  opts: { method?: string; body?: unknown; userId: number },
) {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Lotus-User-Id': String(opts.userId),
  }
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json'
  const resp = await fetch(`http://${CANVAS_SERVER_HOST}:${CANVAS_SERVER_PORT}${apiPath}`, {
    method: opts.method || 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    signal: AbortSignal.timeout(30_000),
  })
  const text = await resp.text()
  let data: any = null
  try { data = text ? JSON.parse(text) : null } catch { data = text }
  return { ok: resp.ok, status: resp.status, data }
}

async function claimUnownedIfFirstUser(userId: number) {
  // 仅 id 最小的账号（通常为首位管理员）认领历史无主画布
  const rows = await db.select({ id: schema.users.id }).from(schema.users)
  if (!rows.length) return
  const firstId = Math.min(...rows.map((r) => Number(r.id)))
  if (Number(userId) !== firstId) return
  await canvasFetch('/api/projects/claim-unowned', { method: 'POST', userId })
}

/**
 * 为用户确保私有示例画布存在。
 * - 已删除（retired）不再下发
 * - 模板只读复制；用户保存只写自己的 projectId
 */
export async function ensureSampleCanvasForUser(userId: number): Promise<{ projectId: string | null }> {
  if (!isSaas() || !userId) return { projectId: null }
  if (ensuringUsers.has(userId)) return { projectId: null }
  ensuringUsers.add(userId)

  try {
    await ensureCanvasServer({ projectRoot: PROJECT_ROOT, dataRoot: DATA_ROOT })
    materializeSamplePackMedia(CANVAS_SAMPLE_KEY)
    await claimUnownedIfFirstUser(userId)

    const pack = loadPack(CANVAS_SAMPLE_KEY)
    if (!pack) {
      console.warn('[sample-canvas] 缺少模板包', packDir(CANVAS_SAMPLE_KEY))
      return { projectId: null }
    }

    const state = readState(userId)
    const entry = state[CANVAS_SAMPLE_KEY]
    if (entry?.status === 'retired') return { projectId: null }

    const title = String(pack.manifest.projectName || pack.manifest.title || CANVAS_SAMPLE_TITLE)
    const meta = {
      is_sample: true,
      sample_key: CANVAS_SAMPLE_KEY,
      pack_version: Number(pack.manifest.version) || CANVAS_SAMPLE_PACK_VERSION,
      sample_title: title,
    }

    const markReady = (projectId: string) => {
      state[CANVAS_SAMPLE_KEY] = {
        status: 'ready',
        projectId,
        version: CANVAS_SAMPLE_PACK_VERSION,
      }
      writeState(userId, state)
      return { projectId }
    }

    const listResp = await canvasFetch('/api/projects', { userId })
    const owned = Array.isArray(listResp.data) ? listResp.data : []
    const already = owned.find((p: any) => (
      p?.sampleKey === CANVAS_SAMPLE_KEY
      || p?.meta?.sample_key === CANVAS_SAMPLE_KEY
      || String(p?.name || '').includes('持械入宋')
    ))
    if (already?.id) {
      // 认领来的旧案例：盖上示例 meta，避免再克隆一份
      await canvasFetch(`/api/projects/${encodeURIComponent(already.id)}`, {
        method: 'PUT',
        userId,
        body: { meta, updatedAt: new Date().toISOString() },
      })
      return markReady(String(already.id))
    }

    const projectId = entry?.projectId || sampleProjectId(userId, CANVAS_SAMPLE_KEY)
    const existing = await canvasFetch(`/api/projects/${encodeURIComponent(projectId)}`, { userId })
    if (existing.ok && existing.data?.id) {
      return markReady(projectId)
    }

    // 曾标记 ready 但项目没了 → 视为用户删除，不再打扰
    if (entry?.status === 'ready') {
      state[CANVAS_SAMPLE_KEY] = { status: 'retired', projectId }
      writeState(userId, state)
      return { projectId: null }
    }

    const ts = new Date().toISOString()
    const created = await canvasFetch('/api/projects', {
      method: 'POST',
      userId,
      body: {
        id: projectId,
        name: title,
        createdAt: ts,
        updatedAt: ts,
        ownerUserId: String(userId),
        meta,
      },
    })
    if (!created.ok) {
      console.warn('[sample-canvas] 创建项目失败', created.status, created.data)
      return { projectId: null }
    }

    const graph = {
      ...pack.graph,
      projectId,
      updatedAt: ts,
    }
    const put = await canvasFetch(`/api/graphs/${encodeURIComponent(projectId)}`, {
      method: 'PUT',
      userId,
      body: graph,
    })
    if (!put.ok) {
      console.warn('[sample-canvas] 写入图失败', put.status, put.data)
      return { projectId: null }
    }

    return markReady(projectId)
  } catch (err: any) {
    console.warn('[sample-canvas] ensure 失败', err?.message || err)
    return { projectId: null }
  } finally {
    ensuringUsers.delete(userId)
  }
}

/**
 * 独立版：直接写入 DATA_ROOT/canvas/canvas.db（不依赖 HTTP / 端口上是否已有陌生 canvas-server）。
 * 必须在 canvas-server 打开该库之前调用，或在其未占用写锁时调用。
 */
function seedStandaloneSampleToLocalDb(pack: { manifest: any; graph: any }): string | null {
  const projectId = `canvas_sample_${CANVAS_SAMPLE_KEY}`
  const title = String(pack.manifest.projectName || CANVAS_SAMPLE_TITLE)
  const canvasDir = path.join(DATA_ROOT, 'canvas')
  fs.mkdirSync(canvasDir, { recursive: true })
  const dbPath = path.join(canvasDir, 'canvas.db')
  const canvasDb = new Database(dbPath)
  try {
    canvasDb.exec(`
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        createdAt TEXT,
        updatedAt TEXT
      );
      CREATE TABLE IF NOT EXISTS graphs (
        projectId TEXT PRIMARY KEY,
        data TEXT NOT NULL,
        updatedAt TEXT
      );
    `)
    const cols = canvasDb.prepare(`PRAGMA table_info(projects)`).all() as Array<{ name: string }>
    const colNames = new Set(cols.map((c) => c.name))
    if (!colNames.has('ownerUserId')) canvasDb.exec(`ALTER TABLE projects ADD COLUMN ownerUserId TEXT`)
    if (!colNames.has('meta')) canvasDb.exec(`ALTER TABLE projects ADD COLUMN meta TEXT`)

    const rows = canvasDb.prepare(
      `SELECT id, name, meta FROM projects`,
    ).all() as Array<{ id: string; name: string; meta: string | null }>
    const already = rows.find((p) => {
      if (p.id === projectId) return true
      if (String(p.name || '').includes('持械入宋')) return true
      try {
        const meta = p.meta ? JSON.parse(p.meta) : null
        return meta?.sample_key === CANVAS_SAMPLE_KEY || meta?.is_sample === true
      } catch {
        return false
      }
    })
    if (already) return already.id

    const ts = new Date().toISOString()
    const meta = JSON.stringify({
      is_sample: true,
      sample_key: CANVAS_SAMPLE_KEY,
      pack_version: CANVAS_SAMPLE_PACK_VERSION,
    })
    const graphJson = JSON.stringify({ ...pack.graph, projectId, updatedAt: ts })
    const tx = canvasDb.transaction(() => {
      canvasDb.prepare(
        `INSERT INTO projects (id, name, createdAt, updatedAt, ownerUserId, meta) VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(projectId, title, ts, ts, null, meta)
      canvasDb.prepare(
        `INSERT INTO graphs (projectId, data, updatedAt) VALUES (?, ?, ?)`,
      ).run(projectId, graphJson, ts)
    })
    tx()
    console.log('[sample-canvas] standalone 已直写示例画布', projectId, `→ ${dbPath}`)
    return projectId
  } finally {
    canvasDb.close()
  }
}

/** 独立版：若本地还没有示例画布，从底板复制一份（单机可改，不影响模板文件） */
export async function ensureStandaloneSampleCanvas(): Promise<{ projectId: string | null }> {
  if (isSaas()) return { projectId: null }
  const packPath = packDir(CANVAS_SAMPLE_KEY)
  const pack = loadPack(CANVAS_SAMPLE_KEY)
  if (!pack) {
    console.warn(
      '[sample-canvas] 缺少模板包，无法发放「案例-持械入宋」',
      packPath,
      `(PROJECT_ROOT=${PROJECT_ROOT})`,
    )
    return { projectId: null }
  }
  try {
    // 已有示例项目也要落盘媒体（否则拼接成片 /static/merged 为空）
    materializeSamplePackMedia(CANVAS_SAMPLE_KEY)

    // 先直写本地库，再拉起 canvas-server（避免端口被陌生进程占用时种到别处）
    let projectId: string | null = null
    try {
      projectId = seedStandaloneSampleToLocalDb(pack)
    } catch (err: any) {
      console.warn('[sample-canvas] standalone 直写失败，回退 HTTP', err?.message || err)
    }

    await ensureCanvasServer({ projectRoot: PROJECT_ROOT, dataRoot: DATA_ROOT })
    if (projectId) return { projectId }

    // 直写失败时（例如库已被 canvas-server 占用），走 HTTP
    const fallbackId = `canvas_sample_${CANVAS_SAMPLE_KEY}`
    const listResp = await fetch(`http://${CANVAS_SERVER_HOST}:${CANVAS_SERVER_PORT}/api/projects`, {
      signal: AbortSignal.timeout(8_000),
    })
    if (!listResp.ok) {
      console.warn('[sample-canvas] standalone 列项目失败', listResp.status)
      return { projectId: null }
    }
    const list = await listResp.json()
    const rows = Array.isArray(list) ? list : []
    if (rows.some((p: any) => p?.id === fallbackId || p?.sampleKey === CANVAS_SAMPLE_KEY || p?.meta?.sample_key === CANVAS_SAMPLE_KEY)) {
      return { projectId: fallbackId }
    }
    if (rows.some((p: any) => String(p?.name || '').includes('持械入宋'))) {
      return { projectId: rows.find((p: any) => String(p?.name || '').includes('持械入宋'))?.id || null }
    }

    const ts = new Date().toISOString()
    const title = String(pack.manifest.projectName || CANVAS_SAMPLE_TITLE)
    const meta = {
      is_sample: true,
      sample_key: CANVAS_SAMPLE_KEY,
      pack_version: CANVAS_SAMPLE_PACK_VERSION,
    }
    const created = await fetch(`http://${CANVAS_SERVER_HOST}:${CANVAS_SERVER_PORT}/api/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: fallbackId,
        name: title,
        createdAt: ts,
        updatedAt: ts,
        meta,
      }),
      signal: AbortSignal.timeout(15_000),
    })
    if (!created.ok) {
      const text = await created.text().catch(() => '')
      console.warn('[sample-canvas] standalone 创建项目失败', created.status, text.slice(0, 200))
      return { projectId: null }
    }
    const put = await fetch(`http://${CANVAS_SERVER_HOST}:${CANVAS_SERVER_PORT}/api/graphs/${encodeURIComponent(fallbackId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...pack.graph, projectId: fallbackId, updatedAt: ts }),
      signal: AbortSignal.timeout(30_000),
    })
    if (!put.ok) {
      const text = await put.text().catch(() => '')
      console.warn('[sample-canvas] standalone 写入图失败', put.status, text.slice(0, 200))
      return { projectId: null }
    }
    console.log('[sample-canvas] standalone 已发放示例画布', fallbackId)
    return { projectId: fallbackId }
  } catch (err: any) {
    console.warn('[sample-canvas] standalone ensure 失败', err?.message || err)
    return { projectId: null }
  }
}
