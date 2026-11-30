/**
 * 轻量 Markdown → HTML（画布文本节点预览 / 浮层用）
 * 先转义再替换，避免 XSS；覆盖剧本/分镜常见语法（含 GFM 表格）。
 */

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function renderInline(text) {
  return text
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/__(.+?)__/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/_([^_]+)_/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
}

function flushList(items, ordered) {
  if (!items.length) return ''
  const tag = ordered ? 'ol' : 'ul'
  return `<${tag}>${items.map((item) => `<li>${renderInline(item)}</li>`).join('')}</${tag}>`
}

function isTableSeparator(line) {
  const trimmed = String(line || '').trim()
  if (!trimmed.includes('-')) return false
  // |---|---|  /  :---|:---:|---:  /  ---|---
  return /^\|?[\s:]*-{3,}[\s:]*(?:\|[\s:]*-{3,}[\s:]*)+\|?$/.test(trimmed)
}

function isTableRow(line) {
  const trimmed = String(line || '').trim()
  if (!trimmed || !trimmed.includes('|')) return false
  if (isTableSeparator(trimmed)) return false
  return true
}

function splitTableCells(line) {
  let value = String(line || '').trim()
  if (value.startsWith('|')) value = value.slice(1)
  if (value.endsWith('|')) value = value.slice(0, -1)
  return value.split('|').map((cell) => cell.trim())
}

function renderTable(headerLine, bodyLines) {
  const headers = splitTableCells(headerLine)
  if (!headers.length) return ''
  const thead = `<thead><tr>${headers.map((cell) => `<th>${renderInline(cell)}</th>`).join('')}</tr></thead>`
  const tbody = bodyLines.map((row) => {
    const cells = splitTableCells(row)
    while (cells.length < headers.length) cells.push('')
    return `<tr>${cells.slice(0, headers.length).map((cell) => `<td>${renderInline(cell)}</td>`).join('')}</tr>`
  }).join('')
  return `<div class="md-table-wrap"><table>${thead}<tbody>${tbody}</tbody></table></div>`
}

export function renderMarkdown(source) {
  const raw = String(source || '')
  if (!raw.trim()) return ''

  // 代码块先抽出，避免内部被其它规则改写
  const fences = []
  let text = escapeHtml(raw).replace(/```[\w+-]*\n([\s\S]*?)```/g, (_, code) => {
    const token = `\u0000FENCE${fences.length}\u0000`
    fences.push(`<pre><code>${code.replace(/^\n+|\n+$/g, '')}</code></pre>`)
    return token
  })

  const lines = text.split('\n')
  const out = []
  let ulItems = []
  let olItems = []
  let quoteLines = []

  const flushQuotes = () => {
    if (!quoteLines.length) return
    out.push(`<blockquote>${quoteLines.map((line) => renderInline(line)).join('<br>')}</blockquote>`)
    quoteLines = []
  }
  const flushUl = () => {
    if (!ulItems.length) return
    out.push(flushList(ulItems, false))
    ulItems = []
  }
  const flushOl = () => {
    if (!olItems.length) return
    out.push(flushList(olItems, true))
    olItems = []
  }
  const flushAll = () => {
    flushQuotes()
    flushUl()
    flushOl()
  }

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]

    const fenceMatch = line.match(/^\u0000FENCE(\d+)\u0000$/)
    if (fenceMatch) {
      flushAll()
      out.push(fences[Number(fenceMatch[1])] || '')
      continue
    }

    // GFM 表格：表头 + 分隔行 + 数据行
    if (isTableRow(line) && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      flushAll()
      const header = line
      i += 2
      const body = []
      while (i < lines.length && isTableRow(lines[i])) {
        body.push(lines[i])
        i += 1
      }
      i -= 1
      out.push(renderTable(header, body))
      continue
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
      flushAll()
      out.push('<hr>')
      continue
    }

    const heading = line.match(/^(#{1,4})\s+(.+)$/)
    if (heading) {
      flushAll()
      const level = heading[1].length
      out.push(`<h${level}>${renderInline(heading[2])}</h${level}>`)
      continue
    }

    // 转义后的 >
    const quote = line.match(/^&gt;\s?(.*)$/)
    if (quote) {
      flushUl()
      flushOl()
      quoteLines.push(quote[1])
      continue
    }

    const ul = line.match(/^[-*+]\s+(.+)$/)
    if (ul) {
      flushQuotes()
      flushOl()
      ulItems.push(ul[1])
      continue
    }

    const ol = line.match(/^\d+\.\s+(.+)$/)
    if (ol) {
      flushQuotes()
      flushUl()
      olItems.push(ol[1])
      continue
    }

    if (!line.trim()) {
      flushAll()
      continue
    }

    flushAll()
    out.push(`<p>${renderInline(line)}</p>`)
  }

  flushAll()
  return out.join('')
}
