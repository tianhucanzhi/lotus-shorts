/**
 * 莲花画布嵌入：启动 canvas-server 子进程，并提供同源反代辅助。
 *
 * canvas-server 仅监听 127.0.0.1；浏览器经 lotus `/canvas-api`、`/v1`、`/official/*` 转发。
 */
import { execSync, spawn, type ChildProcess } from 'node:child_process'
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

async function isCanvasPortHealthy() {
  try {
    const resp = await fetch(`http://${CANVAS_SERVER_HOST}:${CANVAS_SERVER_PORT}/api/healthz`, {
      signal: AbortSignal.timeout(600),
    })
    return resp.ok
  } catch {
    return false
  }
}

/** 桌面版：清掉占用固定端口、但不属于本进程 child 的残留（可能指向别的 DATA_DIR） */
function freeCanvasPortForDesktop() {
  if (process.env.LOTUS_DESKTOP !== '1') return
  if (process.platform === 'win32') {
    try {
      const out = execSync(`netstat -ano | findstr :${CANVAS_SERVER_PORT}`, {
        encoding: 'utf8',
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore'],
      })
      const pids = new Set<string>()
      for (const line of out.split(/\r?\n/)) {
        if (!/LISTENING/i.test(line)) continue
        const m = line.trim().match(/(\d+)\s*$/)
        if (m?.[1] && m[1] !== '0') pids.add(m[1])
      }
      for (const pid of pids) {
        if (pid === String(process.pid)) continue
        try {
          execSync(`taskkill /PID ${pid} /F`, { windowsHide: true, stdio: 'ignore' })
          console.warn(`[canvas] 已结束占用 ${CANVAS_SERVER_PORT} 的残留进程 pid=${pid}`)
        } catch {
          /* ignore */
        }
      }
    } catch {
      /* 端口空闲或 netstat 无匹配 */
    }
    return
  }
  try {
    execSync(`lsof -ti tcp:${CANVAS_SERVER_PORT} -sTCP:LISTEN | xargs -r kill -9`, {
      stdio: 'ignore',
    })
  } catch {
    /* ignore */
  }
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

  const dataDir = path.join(opts.dataRoot, 'canvas')
  // 无论能否拉起服务，先保证数据目录存在（示例种子直写 canvas.db 依赖此路径）
  mkdirSync(dataDir, { recursive: true })

  // 仅复用「本进程拉起」的实例。端口上的陌生健康进程可能 DATA_DIR 不同，
  // 复用会导致用户目录永远没有 data/canvas、示例种到别处。
  if (await isCanvasPortHealthy()) {
    if (process.env.LOTUS_DESKTOP === '1') {
      console.warn('[canvas] 端口已被占用且非本进程 child，桌面版将回收后按本机 DATA_DIR 重启')
      freeCanvasPortForDesktop()
      await new Promise((r) => setTimeout(r, 300))
    } else {
      console.warn(`[canvas] 复用已有 canvas-server（非本进程 child），请确认 DATA_DIR=${dataDir}`)
      return
    }
  }

  starting = (async () => {
    const entry = canvasServerEntry(opts.projectRoot)
    if (!existsSync(entry)) {
      console.warn(`[canvas] 未找到 ${entry}，跳过画布服务`)
      return
    }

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
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })

    const logChunk = (chunk: Buffer | string, isErr = false) => {
      const text = String(chunk || '').trimEnd()
      if (!text) return
      for (const line of text.split(/\r?\n/)) {
        if (isErr) console.error(`[canvas-server] ${line}`)
        else console.log(`[canvas-server] ${line}`)
      }
    }
    child.stdout?.on('data', (chunk) => logChunk(chunk, false))
    child.stderr?.on('data', (chunk) => logChunk(chunk, true))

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
