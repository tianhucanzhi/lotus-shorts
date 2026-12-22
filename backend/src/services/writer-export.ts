/**
 * 标准剧本导出服务（Markdown / 可打印 HTML(PDF) / 原生 Word .docx）
 * 零外部依赖：内置最小合规 OOXML ZIP 打包器，Microsoft Word / WPS / Pages 均可直接打开
 */
import type { StoryBiblePayload } from './writer-ai.js'

export interface ExportEpisodeItem {
  episodeNumber: number
  title: string
  hook?: string | null
  cliffhanger?: string | null
  script: string
}

export interface ExportDramaInput {
  title: string
  style?: string | null
  bible?: StoryBiblePayload | null
  episodes: ExportEpisodeItem[]
}

function escapeXml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function escapeHtml(s: string): string {
  return escapeXml(s)
}

/** 1. 导出标准 Markdown 剧本 */
export function buildMarkdownExport(input: ExportDramaInput): string {
  const lines: string[] = []
  lines.push(`# 《${input.title}》标准剧本`)
  lines.push('')
  if (input.bible?.genreTrack || input.style) {
    lines.push(`> 赛道：${input.bible?.genreTrack || '短剧'} ｜ 视觉风格：${input.style || '默认'} ｜ 共 ${input.episodes.length} 集`)
    lines.push('')
  }
  if (input.bible?.logline) {
    lines.push(`## 一句话卖点`)
    lines.push(input.bible.logline)
    lines.push('')
  }
  if (input.bible?.worldview) {
    lines.push(`## 世界观设定`)
    lines.push(input.bible.worldview)
    lines.push('')
  }
  if (input.bible?.characters?.length) {
    lines.push(`## 人物小传`)
    for (const c of input.bible.characters) {
      lines.push(`- **${c.name}**（${c.role}）：${[c.personality, c.motivation, c.catchphrase ? `口癖「${c.catchphrase}」` : ''].filter(Boolean).join('；')}`)
    }
    lines.push('')
  }
  lines.push('---')
  lines.push('')

  for (const ep of input.episodes) {
    lines.push(`# 第 ${ep.episodeNumber} 集 · ${ep.title}`)
    lines.push('')
    if (ep.hook) lines.push(`> **前3秒钩子**：${ep.hook}`)
    if (ep.cliffhanger) lines.push(`> **集尾卡点**：${ep.cliffhanger}`)
    if (ep.hook || ep.cliffhanger) lines.push('')
    lines.push((ep.script || '（本集剧本待撰写）').trim())
    lines.push('')
    lines.push('---')
    lines.push('')
  }
  return lines.join('\n')
}

/** 2. 导出可打印专业排版 HTML（浏览器 Ctrl+P 另存为 PDF 效果极佳） */
export function buildPrintableHtmlExport(input: ExportDramaInput): string {
  const renderScriptLines = (script: string) => {
    return String(script || '（本集剧本待撰写）')
      .split(/\r?\n/)
      .map((raw) => {
        const line = raw.trim()
        if (!line) return '<div class="sp-blank"></div>'
        if (/^#{1,3}\s+/.test(line)) {
          return `<h3 class="sp-scene">${escapeHtml(line.replace(/^#{1,3}\s+/, ''))}</h3>`
        }
        const dlg = line.match(/^([^：:]{1,16})[：:](.*)$/)
        if (dlg) {
          return `<p class="sp-dialogue"><span class="sp-speaker">${escapeHtml(dlg[1])}：</span>${escapeHtml(dlg[2])}</p>`
        }
        return `<p class="sp-action">${escapeHtml(line)}</p>`
      })
      .join('\n')
  }

  const charsHtml = input.bible?.characters?.length
    ? `<section class="sp-bible"><h2>人物小传</h2><ul>${input.bible.characters.map(c =>
      `<li><strong>${escapeHtml(c.name)}</strong>（${escapeHtml(c.role)}）：${escapeHtml([c.personality, c.motivation].filter(Boolean).join('；'))}</li>`,
    ).join('')}</ul></section>`
    : ''

  const episodesHtml = input.episodes.map(ep => `
    <article class="sp-episode">
      <div class="sp-ep-head">
        <h2>第 ${ep.episodeNumber} 集 · ${escapeHtml(ep.title)}</h2>
      </div>
      ${ep.hook ? `<div class="sp-note"><strong>前3秒钩子：</strong>${escapeHtml(ep.hook)}</div>` : ''}
      <div class="sp-body">${renderScriptLines(ep.script)}</div>
      ${ep.cliffhanger ? `<div class="sp-note is-cliff"><strong>集尾卡点：</strong>${escapeHtml(ep.cliffhanger)}</div>` : ''}
    </article>
  `).join('\n')

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>《${escapeHtml(input.title)}》标准剧本</title>
  <style>
    @page { size: A4; margin: 20mm 18mm; }
    * { box-sizing: border-box; }
    body { font-family: "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif; color: #1c1917; background: #faf8f4; margin: 0; padding: 32px 20px; line-height: 1.75; }
    .sheet { max-width: 820px; margin: 0 auto; background: #fff; padding: 48px 56px; border-radius: 12px; box-shadow: 0 8px 30px rgba(28,25,23,0.08); }
    .cover { text-align: center; padding-bottom: 28px; border-bottom: 2px solid #e7e2d8; margin-bottom: 28px; }
    .cover h1 { margin: 0 0 8px; font-size: 28px; letter-spacing: 0.04em; }
    .cover .meta { color: #78716c; font-size: 13px; }
    .cover .logline { margin: 16px auto 0; max-width: 620px; font-size: 14px; color: #44403c; background: #f8f5ef; padding: 12px 16px; border-radius: 8px; text-align: left; }
    .sp-bible { margin-bottom: 28px; padding: 16px 20px; background: #faf8f4; border-radius: 8px; }
    .sp-bible h2 { margin: 0 0 10px; font-size: 16px; }
    .sp-bible ul { margin: 0; padding-left: 18px; font-size: 13.5px; }
    .sp-episode { page-break-before: always; padding-top: 8px; }
    .sp-episode:first-of-type { page-break-before: auto; }
    .sp-ep-head { border-bottom: 1.5px solid #292524; padding-bottom: 6px; margin-bottom: 14px; }
    .sp-ep-head h2 { margin: 0; font-size: 20px; }
    .sp-note { font-size: 12.5px; color: #57534e; background: #f5f2eb; padding: 8px 12px; border-left: 3px solid #c45a48; border-radius: 4px; margin: 10px 0 14px; }
    .sp-note.is-cliff { border-left-color: #d97706; }
    .sp-scene { font-size: 14.5px; font-weight: 700; color: #1c1917; background: #f3efe6; padding: 5px 10px; border-radius: 4px; margin: 18px 0 10px; }
    .sp-action { margin: 6px 0; font-size: 14px; color: #292524; }
    .sp-dialogue { margin: 6px 0 6px 14px; font-size: 14px; }
    .sp-speaker { font-weight: 700; color: #9a3412; }
    .sp-blank { height: 6px; }
    @media print {
      body { background: #fff; padding: 0; }
      .sheet { box-shadow: none; padding: 0; max-width: none; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="cover">
      <h1>《${escapeHtml(input.title)}》</h1>
      <div class="meta">${escapeHtml(input.bible?.genreTrack || '商业短剧')} · 共 ${input.episodes.length} 集 · 莲花短剧 AI 编剧室导出</div>
      ${input.bible?.logline ? `<div class="logline"><strong>核心卖点：</strong>${escapeHtml(input.bible.logline)}</div>` : ''}
    </div>
    ${charsHtml}
    ${episodesHtml}
  </div>
</body>
</html>`
}

/** 3. 最小无压缩 ZIP 打包器（STORE 方法，CRC32 标准实现），用于生成原生 .docx */
const crcTable = (() => {
  const t = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
    t[i] = c >>> 0
  }
  return t
})()

function crc32(buf: Buffer): number {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function buildZipStore(files: Array<{ name: string; content: Buffer }>): Buffer {
  const localParts: Buffer[] = []
  const centralParts: Buffer[] = []
  let offset = 0

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, 'utf8')
    const data = file.content
    const crc = crc32(data)

    const local = Buffer.alloc(30 + nameBuf.length)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6) // UTF-8
    local.writeUInt16LE(0, 8)      // STORE
    local.writeUInt16LE(0, 10)
    local.writeUInt16LE(0, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    local.writeUInt16LE(0, 28)
    nameBuf.copy(local, 30)

    localParts.push(local, data)

    const central = Buffer.alloc(46 + nameBuf.length)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt16LE(0, 10)
    central.writeUInt16LE(0, 12)
    central.writeUInt16LE(0, 14)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(data.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(nameBuf.length, 28)
    central.writeUInt16LE(0, 30)
    central.writeUInt16LE(0, 32)
    central.writeUInt16LE(0, 34)
    central.writeUInt16LE(0, 36)
    central.writeUInt32LE(0, 38)
    central.writeUInt32LE(offset, 42)
    nameBuf.copy(central, 46)
    centralParts.push(central)

    offset += local.length + data.length
  }

  const centralBuf = Buffer.concat(centralParts)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(files.length, 8)
  eocd.writeUInt16LE(files.length, 10)
  eocd.writeUInt32LE(centralBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)

  return Buffer.concat([...localParts, centralBuf, eocd])
}

function docxParagraph(text: string, opts?: { bold?: boolean; size?: number; color?: string; pageBreakBefore?: boolean }): string {
  const rPr: string[] = []
  if (opts?.bold) rPr.push('<w:b/>')
  if (opts?.size) rPr.push(`<w:sz w:val="${opts.size}"/><w:szCs w:val="${opts.size}"/>`)
  if (opts?.color) rPr.push(`<w:color w:val="${opts.color}"/>`)
  const pPr = opts?.pageBreakBefore ? '<w:pPr><w:pageBreakBefore/></w:pPr>' : ''
  const rPrXml = rPr.length ? `<w:rPr>${rPr.join('')}</w:rPr>` : ''
  return `<w:p>${pPr}<w:r>${rPrXml}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`
}

/** 导出原生 Word (.docx) Buffer */
export function buildDocxExport(input: ExportDramaInput): Buffer {
  const paras: string[] = []
  paras.push(docxParagraph(`《${input.title}》标准剧本`, { bold: true, size: 36, color: '1C1917' }))
  paras.push(docxParagraph(`${input.bible?.genreTrack || '商业短剧'} · 共 ${input.episodes.length} 集 · 莲花短剧 AI 编剧室导出`, { size: 20, color: '78716C' }))
  if (input.bible?.logline) {
    paras.push(docxParagraph(`核心卖点：${input.bible.logline}`, { size: 22, color: '44403C' }))
  }
  if (input.bible?.characters?.length) {
    paras.push(docxParagraph('人物小传', { bold: true, size: 26, color: '1C1917' }))
    for (const c of input.bible.characters) {
      paras.push(docxParagraph(`• ${c.name}（${c.role}）：${[c.personality, c.motivation].filter(Boolean).join('；')}`, { size: 21 }))
    }
  }

  input.episodes.forEach((ep, idx) => {
    paras.push(docxParagraph(`第 ${ep.episodeNumber} 集 · ${ep.title}`, { bold: true, size: 28, color: '9A3412', pageBreakBefore: idx > 0 }))
    if (ep.hook) paras.push(docxParagraph(`【前3秒钩子】${ep.hook}`, { size: 20, color: '57534E' }))
    for (const raw of String(ep.script || '（本集剧本待撰写）').split(/\r?\n/)) {
      const line = raw.trim()
      if (!line) {
        paras.push('<w:p/>')
      } else if (/^#{1,3}\s+/.test(line)) {
        paras.push(docxParagraph(line.replace(/^#{1,3}\s+/, ''), { bold: true, size: 24, color: '1C1917' }))
      } else {
        paras.push(docxParagraph(line, { size: 22 }))
      }
    }
    if (ep.cliffhanger) paras.push(docxParagraph(`【集尾卡点】${ep.cliffhanger}`, { size: 20, color: 'B45309' }))
  })

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>${paras.join('')}<w:sectPr/></w:body>
</w:document>`

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`

  return buildZipStore([
    { name: '[Content_Types].xml', content: Buffer.from(contentTypesXml, 'utf8') },
    { name: '_rels/.rels', content: Buffer.from(relsXml, 'utf8') },
    { name: 'word/document.xml', content: Buffer.from(documentXml, 'utf8') },
  ])
}
