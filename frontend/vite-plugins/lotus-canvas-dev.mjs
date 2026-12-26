/**
 * 把 canvas-web 挂进 Nuxt 的 Vite 开发服务器（同一端口 3013，不另起 8022）。
 * 浏览器访问 /canvas/* 由画布 SPA 处理；/canvas-api、/v1 等仍走 Nuxt proxy → 后端。
 */
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { existsSync } from 'node:fs'

export function lotusCanvasDevPlugin(repoRoot) {
  const canvasRoot = path.resolve(repoRoot, 'canvas-web')
  const vitePkg = path.join(canvasRoot, 'node_modules', 'vite', 'dist', 'node', 'index.js')

  return {
    name: 'lotus-canvas-dev',
    enforce: 'pre',
    async configureServer(nuxtVite) {
      if (!existsSync(vitePkg)) {
        console.warn('[canvas] 未找到 canvas-web/node_modules/vite，请先 cd canvas-web && npm install')
        return
      }

      const { createServer } = await import(pathToFileURL(vitePkg).href)
      const { createCanvasViteConfig } = await import(
        pathToFileURL(path.join(canvasRoot, 'vite.config.js')).href
      )

      const embedded = createCanvasViteConfig({ embed: true })
      const canvasVite = await createServer({
        ...embedded,
        configFile: false,
        root: canvasRoot,
        resolve: {
          ...(embedded.resolve || {}),
          alias: {
            ...(embedded.resolve?.alias || {}),
            '@': path.resolve(canvasRoot, 'src'),
            '@lotus/model-picker': path.resolve(repoRoot, 'shared/model-picker/index.js'),
          },
        },
        server: {
          middlewareMode: true,
          fs: {
            allow: [canvasRoot, path.resolve(repoRoot, 'shared')],
          },
          // 禁用嵌入式子 Vite 的 HMR WebSocket：
          // Nuxt 自身已在 nuxtVite.httpServer 上挂载了 HMR upgrade 监听，
          // 若子 Vite 再共用同一 httpServer 会触发双 WS upgrade 冲突，导致 /canvas/canvas 客户端不断重连并死循环刷新
          hmr: false,
        },
      })

      // 仅截获画布前端路径 /canvas 与 /canvas/*，绝不能匹配 /canvas-api（否则 API 会吃到 SPA HTML）
      nuxtVite.middlewares.use((req, res, next) => {
        const pathOnly = (req.url || '').split('?')[0]
        if (pathOnly !== '/canvas' && !pathOnly.startsWith('/canvas/')) return next()
        return canvasVite.middlewares(req, res, next)
      })

      const closeCanvas = () => {
        canvasVite.close().catch(() => {})
      }
      nuxtVite.httpServer?.once('close', closeCanvas)
      process.once('exit', closeCanvas)

      console.log('[canvas] 已嵌入 Nuxt 开发服务 → http://localhost:3013/canvas/')
    },
  }
}
