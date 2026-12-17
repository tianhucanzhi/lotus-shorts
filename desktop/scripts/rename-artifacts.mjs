/**
 * productName 为「Lotus-AI短剧」时，electron-builder 默认产物文件名也带中文。
 * 发布/COS/更新清单仍约定 LotusShorts-*，此处统一改回 ASCII 前缀。
 */
import fs from 'fs'
import path from 'path'

const FROM = 'Lotus-AI短剧'
const TO = 'LotusShorts'

export default function afterAllArtifactBuild(result) {
  const next = []
  for (const file of result.artifactPaths) {
    const dir = path.dirname(file)
    const base = path.basename(file)
    if (!base.startsWith(FROM)) {
      next.push(file)
      continue
    }
    const dest = path.join(dir, `${TO}${base.slice(FROM.length)}`)
    if (fs.existsSync(dest)) fs.rmSync(dest, { force: true })
    fs.renameSync(file, dest)
    console.log(`[rename-artifacts] ${base} → ${path.basename(dest)}`)
    next.push(dest)
  }
  return next
}
