import 'dotenv/config'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import path from 'path'
import { fileURLToPath } from 'url'

import { APP_MODE, isSaas } from './config/mode.js'
import dramas from './routes/dramas.js'
import episodes from './routes/episodes.js'
import storyboards from './routes/storyboards.js'
import scenes from './routes/scenes.js'
import characters from './routes/characters.js'
import tasks from './routes/tasks.js'
import upload from './routes/upload.js'
import aiConfigs, { aiProviders } from './routes/aiConfigs.js'
import stylePresets from './routes/stylePresets.js'
import prompts from './routes/prompts.js'
import agent from './routes/agent.js'
import merge from './routes/merge.js'
import canvasRoutes from './routes/canvas.js'
import skills from './routes/skills.js'
import comfyuiWorkflow from './routes/comfyuiWorkflow.js'
import props from './routes/props.js'
import settings from './routes/settings.js'
import storage from './routes/storage.js'
import serverUpdate from './routes/serverUpdate.js'
import auth from './routes/auth.js'
import admin from './routes/admin.js'
import writer from './routes/writer.js'
import licenseRoutes from './routes/license.js'
import { getDesktopLicenseView, isDesktopLicenseRequired, startDesktopLicenseHeartbeatLoop } from './services/desktop-license.js'
import { authContext, requireAuthIfSaas } from './middleware/auth.js'
import { requestLogger, errorHandler } from './middleware/logger.js'
import { ensureDefaultAdmin } from './services/auth.js'
import { ensureBuiltinVoiceAssets } from './services/voice-presets.js'
import { resumeInterruptedTasks } from './services/generation.js'
import {
  canvasWebReady,
  ensureCanvasServer,
  isCanvasGatewayPath,
  proxyToCanvasServer,
  resolveCanvasWebDist,
} from './services/canvas-embed.js'
import { ensureStandaloneSampleCanvas, materializeSamplePackMedia } from './services/sample-canvas.js'
import { DATA_ROOT, PROJECT_ROOT } from './utils/paths.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const projectRoot = PROJECT_ROOT || path.resolve(__dirname, '../..')

const app = new Hono()

// Middleware
app.use('*', cors({
  origin: [
    'http://localhost:3013',
    'http://localhost:5679',
    'http://localhost:8022',
  ],
  credentials: true,
}))
app.use('*', requestLogger)
app.use('*', errorHandler)
app.use('*', authContext)
app.use('/api/v1/*', requireAuthIfSaas)
app.use('/canvas-api/*', requireAuthIfSaas)

// 桌面独立版激活码门禁：未激活或授权已到期/禁用时，锁定核心创作与画布接口
const LICENSE_ALLOW_PREFIXES = [
  '/api/v1/health',
  '/api/v1/license',
  '/api/v1/auth',
  '/api/v1/settings',
  '/api/v1/ai-configs',
  '/api/v1/ai-providers',
  '/api/v1/storage',
  '/api/v1/server-update',
]
app.use('/api/v1/*', async (c, next) => {
  if (!isDesktopLicenseRequired()) return next()
  const pathname = new URL(c.req.url).pathname
  if (LICENSE_ALLOW_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return next()
  }
  const lic = getDesktopLicenseView()
  if (!lic.valid) {
    return c.json({ code: 40301, message: lic.reason || '软件未激活或授权已到期，请先激活' }, 403)
  }
  return next()
})
app.use('/canvas-api/*', async (c, next) => {
  if (!isDesktopLicenseRequired()) return next()
  const lic = getDesktopLicenseView()
  if (!lic.valid) {
    return c.json({ code: 40301, message: lic.reason || '软件未激活或授权已到期，请先激活' }, 403)
  }
  return next()
})

// Health check（version 供部署巡检/更新检查核对当前运行版本）
app.get('/api/v1/health', (c) => c.json({
  status: 'ok',
  mode: APP_MODE,
  version: process.env.LOTUS_VERSION || undefined,
  timestamp: new Date().toISOString(),
}))

// API routes
const api = new Hono()
api.route('/auth', auth)
api.route('/admin', admin)
api.route('/dramas', dramas)
api.route('/episodes', episodes)
api.route('/storyboards', storyboards)
api.route('/scenes', scenes)
api.route('/characters', characters)
api.route('/tasks', tasks)
api.route('/upload', upload)
api.route('/ai-configs', aiConfigs)
api.route('/ai-providers', aiProviders)
api.route('/style-presets', stylePresets)
api.route('/prompts', prompts)
api.route('/agent', agent)
api.route('/merge', merge)
api.route('/canvas', canvasRoutes)
api.route('/skills', skills)
api.route('/comfyui-workflow', comfyuiWorkflow)
api.route('/props', props)
api.route('/storage', storage)
api.route('/settings', settings)
api.route('/server-update', serverUpdate)
api.route('/writer', writer)
api.route('/license', licenseRoutes)

app.route('/api/v1', api)

// ── 莲花画布：/canvas-api → canvas-server /api；网关挂载透传 ──
app.all('/canvas-api', (c) => proxyToCanvasServer(c, '/api'))
app.all('/canvas-api/*', (c) => {
  const pathname = new URL(c.req.url).pathname
  const targetPath = pathname.replace(/^\/canvas-api/, '/api') || '/api'
  return proxyToCanvasServer(c, targetPath)
})

// 网关/厂商反代：Authorization 是上游 API Key，不能走莲花 JWT 校验。
// 登录态只约束 /canvas-api（画布数据与队列）；模型目录 /sys、/v1 等透传即可。
app.all('/official/*', (c) => {
  const pathname = new URL(c.req.url).pathname
  return proxyToCanvasServer(c, pathname)
})

for (const prefix of ['/v1beta', '/v1', '/sys', '/qwen', '/volcengine', '/vidu', '/minimax', '/zhipu'] as const) {
  app.all(prefix, (c) => {
    const pathname = new URL(c.req.url).pathname
    if (!isCanvasGatewayPath(pathname)) return c.notFound()
    return proxyToCanvasServer(c, pathname)
  })
  app.all(`${prefix}/*`, (c) => {
    const pathname = new URL(c.req.url).pathname
    return proxyToCanvasServer(c, pathname)
  })
}

// Serve static files (storage)
ensureBuiltinVoiceAssets()
app.use('/static/*', async (c, next) => {
  await next()
  if (c.res.ok) c.header('Cache-Control', 'public, max-age=31536000, immutable')
})
app.use('/static/*', serveStatic({ root: DATA_ROOT }))

// 画布前端静态（base=/canvas/）
// 开发：由 Nuxt 同一端口嵌入 canvas-web（见 frontend/vite-plugins/lotus-canvas-dev.mjs）
// 生产：托管 canvas-web/dist；可选 CANVAS_WEB_DEV_URL 反代调试
const canvasDist = resolveCanvasWebDist(projectRoot)
const canvasDevUrl = (process.env.CANVAS_WEB_DEV_URL || '').replace(/\/$/, '')

app.get('/canvas', (c) => c.redirect('/canvas/', 302))

if (canvasWebReady(projectRoot)) {
  // 与 FRONTEND_DIST 一致：优先绝对路径（桌面版 resources/canvas-web）
  const canvasRoot = path.isAbsolute(canvasDist)
    ? canvasDist
    : (path.relative(process.cwd(), canvasDist).replace(/\\/g, '/') || '.')
  app.use('/canvas/*', serveStatic({
    root: canvasRoot,
    rewriteRequestPath: (p) => {
      const stripped = p.replace(/^\/canvas\/?/, '/') || '/index.html'
      return stripped
    },
  }))
  app.get('/canvas/*', serveStatic({
    root: canvasRoot,
    path: 'index.html',
  }))
} else if (canvasDevUrl) {
  app.all('/canvas/*', async (c) => {
    const pathname = new URL(c.req.url).pathname
    const target = `${canvasDevUrl}${pathname}${new URL(c.req.url).search}`
    try {
      const incoming = c.req.raw
      const headers = new Headers(incoming.headers)
      headers.delete('host')
      const init: RequestInit = { method: incoming.method, headers }
      if (incoming.method !== 'GET' && incoming.method !== 'HEAD') {
        Object.assign(init, { body: incoming.body, duplex: 'half' })
      }
      const resp = await fetch(target, init)
      return new Response(resp.body, { status: resp.status, headers: resp.headers })
    } catch (err: any) {
      return c.json({ message: err?.message || '画布前端开发反代失败' }, 502)
    }
  })
} else {
  app.get('/canvas/*', (c) => c.json({
    message: '画布前端未构建。开发请用 frontend 的 npm run dev（/canvas 已嵌入 3013）；生产请先 cd canvas-web && npm run build',
  }, 503))
}

// Serve frontend (production build) — 桌面版由主进程注入 FRONTEND_DIST（resources/frontend）
const distPath = process.env.FRONTEND_DIST || path.join(projectRoot, 'frontend', 'dist')
app.use('*', serveStatic({ root: distPath }))
app.get('*', serveStatic({ root: distPath, path: 'index.html' }))

const port = Number(process.env.PORT || 5679)
console.log(`🚀 Lotus Shorts TS server on http://localhost:${port} (mode=${APP_MODE}${isSaas() ? ', saas auth enabled' : ''})`)

await ensureDefaultAdmin()
await resumeInterruptedTasks()
materializeSamplePackMedia()
startDesktopLicenseHeartbeatLoop()
// 桌面独立版：先直写 canvas.db 再拉起 canvas-server，避免端口被占用时示例种丢
if (!isSaas()) {
  await ensureStandaloneSampleCanvas().catch((err) => {
    console.warn('[sample-canvas] 启动发放失败', err?.message || err)
  })
} else {
  await ensureCanvasServer({ projectRoot, dataRoot: DATA_ROOT })
}

serve({ fetch: app.fetch, port })
