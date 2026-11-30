/**
 * 解析资产提取 Markdown → 独立资产列表（角色 / 场景 / 道具）
 * 兼容常见标题与字段写法，尽量容错。
 */

const SECTION_RULES = [
  { kind: 'character', re: /^(角色|人物|characters?)$/i },
  { kind: 'scene', re: /^(场景|scenes?)$/i },
  { kind: 'prop', re: /^(道具|props?|items?)$/i },
]

const NAME_FIELDS = {
  character: '姓名|名字|角色名|name',
  scene: '地点|场景名|场景|location|place',
  prop: '名称|名字|道具名|name',
}

const KIND_LABEL = {
  character: '角色',
  scene: '场景',
  prop: '道具',
}

function normalizeHeading(raw) {
  return String(raw || '')
    .replace(/[#*\s]/g, ' ')
    .replace(/[（(].*?[）)]/g, '')
    .trim()
}

function detectSectionKind(heading) {
  const name = normalizeHeading(heading)
  if (!name) return null
  for (const rule of SECTION_RULES) {
    if (rule.re.test(name)) return rule.kind
  }
  return null
}

function extractNameFromLine(line, kind) {
  const fields = NAME_FIELDS[kind] || NAME_FIELDS.character
  const re = new RegExp(`^\\s*-?\\s*\\*\\*(?:${fields})\\*\\*\\s*[:：]\\s*(.+?)\\s*$`, 'i')
  const match = String(line || '').match(re)
  if (!match) return ''
  return match[1].replace(/\*+/g, '').trim()
}

function guessNameFromBlock(body, kind, index) {
  const lines = String(body || '').split('\n').map((line) => line.trim()).filter(Boolean)
  for (const line of lines) {
    const fromField = extractNameFromLine(line, kind)
    if (fromField) return fromField
  }
  for (const line of lines) {
    const heading = line.match(/^#{1,4}\s+(.+)$/)
    if (heading) return normalizeHeading(heading[1])
    const bold = line.match(/^\*\*(.+?)\*\*/)
    if (bold) return bold[1].trim()
  }
  return `${KIND_LABEL[kind] || '资产'}${index + 1}`
}

function splitByH3(body) {
  const text = String(body || '').trim()
  if (!text || !/^#{3}\s+/m.test(text)) return null
  const chunks = text.split(/^#{3}\s+/m).filter((part) => part.trim())
  return chunks.map((chunk) => {
    const nl = chunk.indexOf('\n')
    const title = (nl === -1 ? chunk : chunk.slice(0, nl)).trim()
    const rest = (nl === -1 ? '' : chunk.slice(nl + 1)).trim()
    const bodyMd = rest ? `### ${title}\n${rest}` : `### ${title}`
    return { title, body: bodyMd }
  })
}

function splitByNameField(body, kind) {
  const fields = NAME_FIELDS[kind] || NAME_FIELDS.character
  const startRe = new RegExp(`^\\s*-\\s*\\*\\*(?:${fields})\\*\\*\\s*[:：]`, 'i')
  const lines = String(body || '').split('\n')
  const blocks = []
  let current = null

  for (const line of lines) {
    if (startRe.test(line)) {
      if (current?.length) blocks.push(current.join('\n').trim())
      current = [line]
      continue
    }
    if (current) current.push(line)
  }
  if (current?.length) blocks.push(current.join('\n').trim())
  return blocks.filter(Boolean)
}

function splitSectionAssets(kind, sectionBody) {
  const body = String(sectionBody || '').trim()
  if (!body) return []

  const h3Blocks = splitByH3(body)
  if (h3Blocks?.length) {
    return h3Blocks.map((block, index) => ({
      kind,
      name: normalizeHeading(block.title) || guessNameFromBlock(block.body, kind, index),
      markdown: block.body.trim(),
    }))
  }

  const fieldBlocks = splitByNameField(body, kind)
  if (fieldBlocks.length) {
    return fieldBlocks.map((block, index) => ({
      kind,
      name: guessNameFromBlock(block, kind, index),
      markdown: block.trim(),
    }))
  }

  // 整段当作一条（模型没按条目拆时）
  return [{
    kind,
    name: guessNameFromBlock(body, kind, 0),
    markdown: body,
  }]
}

/**
 * @param {string} source
 * @returns {Array<{ kind: 'character'|'scene'|'prop', name: string, markdown: string, key: string }>}
 */
export function parseAssetExtractMarkdown(source) {
  const raw = String(source || '').trim()
  if (!raw) return []

  const lines = raw.split('\n')
  const sections = []
  let current = null

  for (const line of lines) {
    const heading = line.match(/^##\s+(.+)$/)
    if (heading) {
      const kind = detectSectionKind(heading[1])
      if (kind) {
        current = { kind, lines: [] }
        sections.push(current)
        continue
      }
      // 其它二级标题：结束当前分段
      current = null
      continue
    }
    if (current) current.lines.push(line)
  }

  // 没有识别到分类标题时，不盲目整篇拆开
  if (!sections.length) return []

  const assets = []
  const usedKeys = new Set()

  for (const section of sections) {
    const items = splitSectionAssets(section.kind, section.lines.join('\n'))
    for (const item of items) {
      if (!item.markdown?.trim()) continue
      let keyBase = `${item.kind}:${item.name}`
      let key = keyBase
      let n = 2
      while (usedKeys.has(key)) {
        key = `${keyBase}:${n}`
        n += 1
      }
      usedKeys.add(key)
      assets.push({
        kind: item.kind,
        name: item.name,
        markdown: item.markdown.trim(),
        key,
      })
    }
  }

  return assets
}

export function getAssetKindLabelKey(kind) {
  if (kind === 'character') return 'canvas.assets.character'
  if (kind === 'scene') return 'canvas.assets.scene'
  if (kind === 'prop') return 'canvas.assets.prop'
  return ''
}

export function getAssetKindAccent(kind) {
  if (kind === 'character') return '#06b6d4'
  if (kind === 'scene') return '#84cc16'
  if (kind === 'prop') return '#f97316'
  return '#94a3b8'
}
