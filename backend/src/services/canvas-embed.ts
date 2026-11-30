/**
 * 莲花画布嵌入：启动 canvas-server 子进程，并提供同源反代辅助。
 *
 * canvas-server 仅监听 127.0.0.1；浏览器经 lotus `/canvas-api`、`/v1`、`/official/*` 转发。
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import type { Context } from 'hono'

export const CANVAS_SERVER_PORT = Number(process.env.CANVAS_SERVER_PORT || 16812)
export const CANVAS_SERVER_HOST = process.env.CANVAS_SERVER_HOST || '127.0.0.1'

let child: ChildProcess | null = null
let starting: Promise<void> | null = null

function canvasServerEntry(projectRoot: string) {
  return path.join(projectRoot, 'canvas-server', 'src', 'index.js')
}

async function waitHealthy(timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const resp = await fetch(`http://${CANVAS_SERVER_HOST}:${CANVAS_SERVER_PORT}/api/healthz`, {
        signal: AbortSignal.timeout(800),
      })
      if (resp.ok) return
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 200))
  }
  throw new Error(`canvas-server 未在 ${timeoutMs}ms 内就绪`)
}

export async function ensureCanvasServer(opts: {
  projectRoot: string
  dataRoot: string
}) {
  if (process.env.CANVAS_SERVER_DISABLED === '1') {
    console.warn('[canvas] CANVAS_SERVER_DISABLED=1，跳过画布服务')
    return
  }
  if (child && !child.killed) return
  if (starting) return starting

  // 端口已被健康实例占用（例如上次 fork 失败后仍有残留进程）时直接复用
  try {
    const resp = await fetch(`http://${CANVAS_SERVER_HOST}:${CANVAS_SERVER_PORT}/api/healthz`, {
      signal: AbortSignal.timeout(600),
    })
    if (resp.ok) return
  } catch { /* 需要拉起 */ }

  starting = (async () => {
    const entry = canvasServerEntry(opts.projectRoot)
    if (!existsSync(entry)) {
      console.warn(`[canvas] 未找到 ${entry}，跳过画布服务`)
      return
    }

    const dataDir = path.join(opts.dataRoot, 'canvas')
    mkdirSync(dataDir, { recursive: true })

    const env = {
      ...process.env,
      PORT: String(CANVAS_SERVER_PORT),
      HOST: CANVAS_SERVER_HOST,
      DATA_DIR: dataDir,
      PUBLIC_API_PREFIX: '/canvas-api',
      UPSTREAM: process.env.CANVAS_UPSTREAM || process.env.UPSTREAM || 'https://real-api.yunfm.cn',
      FRONTEND_DIST: '',
      // 桌面版 backend 跑在 Electron utilityProcess 内，execPath 是 Electron；
      // 子进程需按 Node 解释 canvas-server 入口
      ELECTRON_RUN_AS_NODE: '1',
    }

    child = spawn(process.execPath, [entry], {
      env,
      stdio: ['ignore', 'inherit', 'inherit'],
      windowsHide: true,
    })

    child.on('exit', (code, signal) => {
      console.warn(`[canvas] canvas-server 退出 code=${code} signal=${signal}`)
      child = null
      starting = null
    })

    const killChild = () => {
      try { child?.kill() } catch { /* ignore */ }
    }
    process.once('exit', killChild)
    process.once('SIGINT', killChild)
    process.once('SIGTERM', killChild)

    await waitHealthy()
    console.log(`[canvas] canvas-server ready on http://${CANVAS_SERVER_HOST}:${CANVAS_SERVER_PORT}, data=${dataDir}`)
  })()

  try {
    await starting
  } catch (err) {
    console.error('[canvas] 启动失败:', err)
    try { child?.kill() } catch { /* ignore */ }
    child = null
    starting = null
  }
}

const HOP_BY_HOP = new Set([
  'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization',
  'te', 'trailers', 'transfer-encoding', 'upgrade', 'host', 'content-length',
])

/** 将当前 Hono 请求反代到本机 canvas-server */
export async function proxyToCanvasServer(c: Context, targetPath: string): Promise<Response> {
  const incoming = c.req.raw
  const url = new URL(incoming.url)
  const targetUrl = `http://${CANVAS_SERVER_HOST}:${CANVAS_SERVER_PORT}${targetPath}${url.search}`

  const headers: Record<string, string> = {}
  incoming.headers.forEach((value, key) => {
    if (!HOP_BY_HOP.has(key.toLowerCase())) headers[key] = value
  })
  // SaaS 多租户：把莲花用户 id 传给 canvas-server，按项目归属隔离
  const lotusUserId = c.get('userId')
  if (lotusUserId != null && Number(lotusUserId) > 0) {
    headers['X-Lotus-User-Id'] = String(lotusUserId)
  } else {
    delete headers['x-lotus-user-id']
    delete headers['X-Lotus-User-Id']
  }

  const method = incoming.method.toUpperCase()
  const hasBody = method !== 'GET' && method !== 'HEAD'
  const init: RequestInit = { method, headers }
  if (hasBody) {
    Object.assign(init, { body: incoming.body, duplex: 'half' })
  }

  try {
    const resp = await fetch(targetUrl, init)
    return new Response(resp.body, {
      status: resp.status,
      statusText: resp.statusText,
      headers: resp.headers,
    })
  } catch (err: any) {
    return new Response(JSON.stringify({ message: err?.message || '画布服务不可用' }), {
      status: 502,
      headers: { 'Content-Type': 'application/json' },
    })
  }
}

/** 网关挂载与官方直连前缀（与 canvas-server proxyRoutes 对齐） */
export const CANVAS_GATEWAY_PREFIXES = [
  '/v1beta',
  '/v1',
  '/sys',
  '/qwen',
  '/volcengine',
  '/vidu',
  '/minimax',
  '/zhipu',
] as const

export function isCanvasGatewayPath(pathname: string) {
  if (/^\/official\/[A-Za-z0-9_-]+(\/|$)/.test(pathname)) return true
  return CANVAS_GATEWAY_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))
}

export function resolveCanvasWebDist(projectRoot: string) {
  return process.env.CANVAS_WEB_DIST || path.join(projectRoot, 'canvas-web', 'dist')
}

export function canvasWebReady(projectRoot: string) {
  const dist = resolveCanvasWebDist(projectRoot)
  return existsSync(path.join(dist, 'index.html'))
}
