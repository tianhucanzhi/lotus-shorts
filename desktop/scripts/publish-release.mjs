/**
 * 一键发布 — 腾讯 COS 通道
 *
 * 用法(在 desktop/ 下执行):
 *   npm run publish [-- --notes "更新说明"]
 *
 * 前置:
 *   - desktop/release/ 已有本版本产物(npm run dist / dist:win 之后)
 *   - desktop/.env.local 已配 TENCENT_SECRET_ID/KEY(上传 COS)
 *
 * 产物布局:
 *   COS: lotus-shorts/vX.Y.Z/<点号文件名> + lotus-shorts/latest.json(指向 COS 直链)
 *
 * 国内下载基址(COS_BASE_URL)与更新器默认源保持一致,将来绑自定义域名/加 CDN 只改这一处。
 */
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { fileURLToPath } from 'url'
import { cosPut } from './cos-upload.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DESKTOP = path.resolve(__dirname, '..')
const RELEASE = path.join(DESKTOP, 'release')

/** 下载基址:默认桶默认域名,可被 COS_BASE_URL 覆盖 */
const COS_BASE_URL = process.env.COS_BASE_URL || 'https://installer.chatfire.site/lotus-shorts'
const COS_KEY_PREFIX = 'lotus-shorts'

const pkg = JSON.parse(fs.readFileSync(path.join(DESKTOP, 'package.json'), 'utf8'))
const version = pkg.version
const tag = `v${version}`

const argv = process.argv.slice(2)
function argOf(flag) { const i = argv.indexOf(flag); return i >= 0 ? argv[i + 1] : undefined }
const notes = argOf('--notes') || ''

// 与 make-update-feed 相同的产物清单。NSIS 本地产物带空格，COS key/URL 归一化为点号
const assets = [
  `LotusShorts-${version}-arm64.dmg`,
  `LotusShorts-${version}.dmg`,
  `LotusShorts-${version}-arm64-mac.zip`,
  `LotusShorts-${version}-mac.zip`,
  `LotusShorts Setup ${version}.exe`,
]
const dotName = (f) => f.replace(/ /g, '.')
const existing = assets.filter(f => fs.existsSync(path.join(RELEASE, f)))
if (existing.length !== assets.length) {
  console.error(`发布需要全部平台产物，缺少: ${assets.filter(f => !existing.includes(f)).join(', ')}`)
  process.exit(1)
}

console.log('[1/2] 生成更新清单 latest.json …')
async function sha256(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256')
    fs.createReadStream(file).on('data', c => hash.update(c)).on('end', () => resolve(hash.digest('hex'))).on('error', reject)
  })
}
const buildFeed = async (baseUrl) => {
  const platforms = {}
  for (const f of existing) {
    const key = f.includes('Setup') ? 'win32-x64'
      : f.includes('-arm64') ? 'darwin-arm64'
      : 'darwin-x64'
    // 同一平台 dmg/zip 都存在时只取 zip(更新器用),dmg 是给手动安装的
    if (key !== 'win32-x64' && !f.endsWith('.zip')) continue
    platforms[key] = {
      url: `${baseUrl}/${encodeURIComponent(dotName(f))}`,
      sha256: await sha256(path.join(RELEASE, f)),
      size: fs.statSync(path.join(RELEASE, f)).size,
    }
  }
  return { version, notes, platforms }
}

const cosFeed = await buildFeed(`${COS_BASE_URL}/v${version}`)
fs.writeFileSync(path.join(RELEASE, 'latest.json'), JSON.stringify(cosFeed, null, 2))
fs.writeFileSync(path.join(RELEASE, 'latest.cos.json'), JSON.stringify(cosFeed, null, 2))
console.log(`  ✓ latest.json 平台: ${Object.keys(cosFeed.platforms).join(', ')}`)

console.log('[2/2] 上传腾讯 COS …')
for (const f of existing) {
  await cosPut(path.join(RELEASE, f), `${COS_KEY_PREFIX}/v${version}/${dotName(f)}`, {
    cacheControl: 'public, max-age=2592000',
  })
  console.log(`  ✓ v${version}/${dotName(f)}`)
}
await cosPut(path.join(RELEASE, 'latest.cos.json'), `${COS_KEY_PREFIX}/latest.json`, {
  cacheControl: 'no-cache',
})
console.log(`  ✓ latest.json (no-cache)`)

const websiteRelease = {
  version,
  downloads: {
    'darwin-arm64': `${COS_BASE_URL}/${tag}/LotusShorts-${version}-arm64.dmg`,
    'darwin-x64': `${COS_BASE_URL}/${tag}/LotusShorts-${version}.dmg`,
    'win32-x64': `${COS_BASE_URL}/${tag}/LotusShorts.Setup.${version}.exe`,
  },
}
const websiteFeedPath = path.join(RELEASE, 'latest.js')
fs.writeFileSync(websiteFeedPath, `window.lotusShortsRelease(${JSON.stringify(websiteRelease)});\n`)
await cosPut(websiteFeedPath, `${COS_KEY_PREFIX}/latest.js`, {
  cacheControl: 'no-cache',
  contentType: 'application/javascript; charset=utf-8',
})
console.log('  ✓ latest.js (官网自动下载清单)')

console.log(`
发布完成:
  ${COS_BASE_URL}/latest.json
`)
