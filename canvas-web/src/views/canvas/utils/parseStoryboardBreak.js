/**
 * 解析分镜拆解 Markdown → 独立镜头列表
 * 主格式：## 分镜 + ### 镜N · 标题 + 列表字段
 */

const FIELD_MAP = [
  { key: 'duration', re: /^(时长|duration|seconds?)$/i },
  { key: 'camera', re: /^(景别\/?运镜|景别|运镜|camera|shot)$/i },
  { key: 'location', re: /^(地点|location|place)$/i },
  { key: 'cast', re: /^(出场|角色|人物|cast|characters?)$/i },
  { key: 'scene', re: /^(场景|scene)$/i },
  { key: 'description', re: /^(画面描述|描述|description|visual)$/i },
  { key: 'videoPrompt', re: /^(视频提示词|提示词|video\s*prompt|prompt)$/i },
]

function normalizeHeading(raw) {
  return String(raw || '')
    .replace(/[#*\s]+/g, ' ')
    .replace(/[（(].*?[）)]/g, '')
    .trim()
}

function parseShotHeading(title) {
  const raw = normalizeHeading(title)
  const match = raw.match(/^镜\s*(\d+)\s*[·.\-—–|]?\s*(.*)$/i)
    || raw.match(/^shot\s*(\d+)\s*[·.\-—–|]?\s*(.*)$/i)
    || raw.match(/^#?\s*(\d+)\s*[·.\-—–|]\s*(.+)$/)
  if (match) {
    return {
      shotNumber: Number(match[1]) || 0,
      title: String(match[2] || '').trim() || `镜${match[1]}`,
    }
  }
  return { shotNumber: 0, title: raw || '镜头' }
}

function parseFieldLine(line) {
  const text = String(line || '').trim()
  const match = text.match(/^[-*]\s*\*\*(.+?)\*\*\s*[:：]\s*(.*)$/)
    || text.match(/^[-*]\s*(.+?)\s*[:：]\s*(.*)$/)
  if (!match) return null
  const label = match[1].replace(/\*+/g, '').trim()
  const value = match[2].replace(/\*+/g, '').trim()
  for (const field of FIELD_MAP) {
    if (field.re.test(label)) return { key: field.key, value }
  }
  return null
}

function splitNames(raw) {
  return String(raw || '')
    .split(/[,，、;/|]+/)
    .map((part) => part.trim())
    .filter((part) => part && part !== '无' && part.toLowerCase() !== 'none')
}

function parseDuration(raw) {
  const match = String(raw || '').match(/(\d+(?:\.\d+)?)/)
  if (!match) return 10
  const n = Math.round(Number(match[1]))
  if (!Number.isFinite(n)) return 10
  return Math.min(30, Math.max(2, n))
}

function collectFields(body) {
  const fields = {
    duration: '',
    camera: '',
    location: '',
    cast: '',
    scene: '',
    description: '',
    videoPrompt: '',
  }
  const lines = String(body || '').split('\n')
  let currentKey = ''
  const buffers = Object.create(null)

  for (const line of lines) {
    const field = parseFieldLine(line)
    if (field) {
      currentKey = field.key
      buffers[currentKey] = field.value
      continue
    }
    if (currentKey && String(line || '').trim()) {
      buffers[currentKey] = `${buffers[currentKey] || ''}\n${line}`.trim()
    }
  }

  for (const key of Object.keys(fields)) {
    if (buffers[key]) fields[key] = buffers[key]
  }
  return fields
}

function splitByH3(source) {
  const text = String(source || '').trim()
  if (!text) return []
  const chunks = text.split(/^#{3}\s+/m).filter((part) => part.trim())
  // 若全文不以 ### 开头，split 第一段可能是前言，丢掉不含镜头标题的块
  return chunks.map((chunk) => {
    const nl = chunk.indexOf('\n')
    const title = (nl === -1 ? chunk : chunk.slice(0, nl)).trim()
    const rest = (nl === -1 ? '' : chunk.slice(nl + 1)).trim()
    const markdown = rest ? `### ${title}\n${rest}` : `### ${title}`
    return { title, body: rest, markdown }
  }).filter((block) => /镜\s*\d+|shot\s*\d+|^\d+\s*[·.\-—–|]/i.test(normalizeHeading(block.title)))
}

function extractStoryboardSection(source) {
  const raw = String(source || '').trim()
  if (!raw) return ''
  const lines = raw.split('\n')
  const sectionLines = []
  let inSection = false
  let sawH2 = false

  for (const line of lines) {
    const h2 = line.match(/^##\s+(.+)$/)
    if (h2) {
      sawH2 = true
      const name = normalizeHeading(h2[1])
      if (/^(分镜|storyboards?|shots?)$/i.test(name)) {
        inSection = true
        continue
      }
      if (inSection) break
      continue
    }
    if (inSection) sectionLines.push(line)
  }

  if (sectionLines.length) return sectionLines.join('\n')
  // 没有 ## 分镜 时，尝试整篇按 ### 镜N 拆
  if (!sawH2 || /^#{3}\s+/m.test(raw)) return raw
  return ''
}

/**
 * @param {string} source
 * @returns {Array<{
 *   shotNumber: number,
 *   title: string,
 *   duration: number,
 *   camera: string,
 *   location: string,
 *   cast: string[],
 *   scene: string,
 *   description: string,
 *   videoPrompt: string,
 *   markdown: string,
 *   key: string,
 * }>}
 */
export function parseStoryboardBreakMarkdown(source) {
  const section = extractStoryboardSection(source)
  const blocks = splitByH3(section)
  if (!blocks.length) return []

  const shots = []
  const usedKeys = new Set()

  blocks.forEach((block, index) => {
    const heading = parseShotHeading(block.title)
    const fields = collectFields(block.body)
    const shotNumber = heading.shotNumber || (index + 1)
    const title = heading.title || `镜${shotNumber}`
    let keyBase = `shot:${shotNumber}:${title}`
    let key = keyBase
    let n = 2
    while (usedKeys.has(key)) {
      key = `${keyBase}:${n}`
      n += 1
    }
    usedKeys.add(key)

    shots.push({
      shotNumber,
      title,
      duration: parseDuration(fields.duration),
      camera: fields.camera || '',
      location: fields.location || '',
      cast: splitNames(fields.cast),
      scene: splitNames(fields.scene)[0] || String(fields.scene || '').trim(),
      description: fields.description || '',
      videoPrompt: fields.videoPrompt || '',
      markdown: block.markdown.trim(),
      key,
    })
  })

  return shots.sort((a, b) => a.shotNumber - b.shotNumber)
}

export function buildShotVideoPrompt(shot) {
  if (!shot) return ''
  const ready = String(shot.videoPrompt || '').trim()
  if (ready) return ready

  const parts = []
  const title = shot.title ? `镜${shot.shotNumber || ''} ${shot.title}`.trim() : ''
  if (title) parts.push(title)
  if (shot.duration) parts.push(`时长约 ${shot.duration} 秒`)
  if (shot.camera) parts.push(`景别/运镜：${shot.camera}`)
  if (shot.location) parts.push(`地点：${shot.location}`)
  if (shot.scene) parts.push(`场景：@${shot.scene}`)
  if (shot.cast?.length) parts.push(`出场：${shot.cast.map((name) => `@${name}`).join('、')}`)
  if (shot.description) parts.push(shot.description)
  return parts.filter(Boolean).join('\n')
}

export function getShotAccent() {
  return '#f59e0b'
}
