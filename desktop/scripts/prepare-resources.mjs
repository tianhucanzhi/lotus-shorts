/**
 * 打包资源准备 — 组装 desktop/resources/（electron-builder extraResources 的来源）
 *
 * 1. frontend/           ← nuxt generate 产物（.output/public，含 index.html）
 * 2. canvas-web/         ← canvas-web/dist（后端托管 /canvas）
 * 3. canvas-server/      ← 零依赖画布服务源码
 * 4. backend/assets/...  ← 画布示例底板（持械入宋等）
 * 5. workspace-template/ ← backend/workspace（skills + prompts，首启动拷入 userData）
 * 6. bin-<os>-<arch>/    ← ffmpeg/ffprobe 按平台与架构分目录
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { createRequire } from 'module'
import { prepareMacMedia } from './prepare-mac-media.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DESKTOP = path.resolve(__dirname, '..')
const REPO = path.resolve(DESKTOP, '..')
const RES = path.join(DESKTOP, 'resources')

fs.rmSync(RES, { recursive: true, force: true })
fs.mkdirSync(RES, { recursive: true })

// 1. 前端静态产物
const frontendSrc = path.join(REPO, 'frontend', '.output', 'public')
if (!fs.existsSync(path.join(frontendSrc, 'index.html'))) {
  console.error('缺少前端产物：请先在 frontend/ 执行 npm run generate')
  process.exit(1)
}
fs.cpSync(frontendSrc, path.join(RES, 'frontend'), { recursive: true })
console.log('resources/frontend ✓')

// 2. 画布前端（SPA dist）+ canvas-server 运行时依赖的 src
// canvas-server/engine.js、agent 路由通过相对路径 import ../../canvas-web/src/...
// 只拷 dist 会导致桌面版 canvas-server 启动即 MODULE_NOT_FOUND，新建画布 fetch failed
const canvasWebDist = path.join(REPO, 'canvas-web', 'dist')
const canvasWebSrcDir = path.join(REPO, 'canvas-web', 'src')
if (!fs.existsSync(path.join(canvasWebDist, 'index.html'))) {
  console.error('缺少画布前端产物：请先在 canvas-web/ 执行 npm run build')
  process.exit(1)
}
if (!fs.existsSync(path.join(canvasWebSrcDir, 'config', 'providers', 'index.js'))) {
  console.error('缺少 canvas-web/src（canvas-server 运行依赖）')
  process.exit(1)
}
fs.cpSync(canvasWebDist, path.join(RES, 'canvas-web'), { recursive: true })
fs.cpSync(canvasWebSrcDir, path.join(RES, 'canvas-web', 'src'), { recursive: true })
// 覆盖为 Node 安全 locales（无 vue-i18n），供 canvas-server 引擎 import
const nodeLocales = path.join(canvasWebSrcDir, 'locales', 'index.node.js')
if (!fs.existsSync(nodeLocales)) {
  console.error('缺少 canvas-web/src/locales/index.node.js')
  process.exit(1)
}
fs.copyFileSync(nodeLocales, path.join(RES, 'canvas-web', 'src', 'locales', 'index.js'))
fs.writeFileSync(
  path.join(RES, 'canvas-web', 'package.json'),
  JSON.stringify({ name: 'chatfire-canvas-web', private: true, type: 'module' }, null, 2),
)
console.log('resources/canvas-web ✓ (dist + src/node-locales)')

// 3. 画布服务（零依赖，拷源码即可）
const canvasServerSrc = path.join(REPO, 'canvas-server')
const canvasServerEntry = path.join(canvasServerSrc, 'src', 'index.js')
if (!fs.existsSync(canvasServerEntry)) {
  console.error('缺少画布服务：canvas-server/src/index.js')
  process.exit(1)
}
fs.cpSync(canvasServerSrc, path.join(RES, 'canvas-server'), {
  recursive: true,
  filter: (p) => !p.includes(`${path.sep}node_modules${path.sep}`) && !p.endsWith(`${path.sep}node_modules`),
})
console.log('resources/canvas-server ✓')

// 4. 画布示例底板（LOTUS_PROJECT_ROOT/backend/assets/canvas-samples）
// 桌面独立版靠此包发放「案例-持械入宋」；缺失则安装包里永远种不出示例
const samplesSrc = path.join(REPO, 'backend', 'assets', 'canvas-samples')
const samplesDest = path.join(RES, 'backend', 'assets', 'canvas-samples')
const sampleGraph = path.join(samplesSrc, 'chi-xie-rusong', 'graph.json')
const sampleManifest = path.join(samplesSrc, 'chi-xie-rusong', 'manifest.json')
if (!fs.existsSync(sampleGraph) || !fs.existsSync(sampleManifest)) {
  console.error('缺少画布示例底板：backend/assets/canvas-samples/chi-xie-rusong/{manifest,graph}.json')
  process.exit(1)
}
fs.mkdirSync(path.dirname(samplesDest), { recursive: true })
fs.cpSync(samplesSrc, samplesDest, { recursive: true })
console.log('resources/backend/assets/canvas-samples ✓')

// 5. workspace 模板（skills 技能 + prompts 提示词）
const workspaceSrc = path.join(REPO, 'backend', 'workspace')
fs.cpSync(workspaceSrc, path.join(RES, 'workspace-template'), { recursive: true })
console.log('resources/workspace-template ✓')

// 6. macOS 两种架构独立准备；ffprobe-static 的 arm64 目录实际可能含 x64 二进制，
//    因此两种媒体工具统一使用 ffmpeg-static 对应版本的官方发布产物。
const req = createRequire(import.meta.url)
if (process.platform === 'darwin') await prepareMacMedia(DESKTOP, RES)
const binWin = path.join(RES, 'bin-win-x64')
fs.mkdirSync(binWin, { recursive: true })

// 6b. Windows 二进制（打 win 包用；不打 win 包时缺失不报错，仅提示）
const winBinDir = path.join(DESKTOP, 'build', 'win-bin')
const ffmpegWin = path.join(winBinDir, 'ffmpeg.exe')
const ffprobeWinSrc = path.join(path.dirname(req.resolve('ffprobe-static/package.json')), 'bin', 'win32', 'x64', 'ffprobe.exe')
if (!fs.existsSync(ffmpegWin)) {
  console.warn('提示: 缺少 build/win-bin/ffmpeg.exe，Windows 包将无法内置 ffmpeg。' +
    '获取: https://github.com/eugeneware/ffmpeg-static/releases/download/b6.0/ffmpeg-win32-x64')
}
if (fs.existsSync(ffmpegWin) && fs.existsSync(ffprobeWinSrc)) {
  fs.copyFileSync(ffmpegWin, path.join(binWin, 'ffmpeg.exe'))
  fs.copyFileSync(ffprobeWinSrc, path.join(binWin, 'ffprobe.exe'))
  console.log('resources/bin-win-x64 ✓')
}
