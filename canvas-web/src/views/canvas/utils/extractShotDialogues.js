/**
 * 从分镜画面描述 / 镜头正文中抽取对白句，供合成烧录字幕。
 * 粗规则，不追求完美；无对白返回空数组。
 */

const SPEAKER = '([\\u4e00-\\u9fffA-Za-z0-9_·•]{1,16})'
const QUOTE_LINE = new RegExp(
  `${SPEAKER}\\s*(?:（[^）]*）|\\([^)]*\\))?\\s*说[道]?\\s*[：:]\\s*[「『""](.+?)[」』""]`,
  'gs',
)
const COLON_QUOTE = new RegExp(
  `${SPEAKER}\\s*[：:]\\s*[「『""](.+?)[」』""]`,
  'gs',
)
// 角色名：（状态）台词…… —— 剧本改写常见行
const STAGE_LINE = new RegExp(
  `^\\s*${SPEAKER}\\s*[：:]\\s*(?:（[^）]*）|\\([^)]*\\))?\\s*(.+?)\\s*$`,
  'gm',
)

function cleanLine(speaker, text) {
  const name = String(speaker || '').trim()
  let body = String(text || '')
    .replace(/\s+/g, ' ')
    .replace(/^[「『""]+|[」』""]+$/g, '')
    .trim()
  if (!body) return ''
  // 过滤明显不是台词的描述句
  if (/^(画面|镜头|特写|全景|中景|近景|运镜)/.test(body)) return ''
  if (body.length > 80) body = `${body.slice(0, 78)}…`
  if (name && !/^(旁白|画外音|VO|os)$/i.test(name)) return `${name}：${body}`
  return body
}

function pushUnique(list, line) {
  if (!line) return
  if (list.includes(line)) return
  list.push(line)
}

/**
 * @param {string} source
 * @returns {string[]}
 */
export function extractShotDialogues(source) {
  const text = String(source || '')
  if (!text.trim()) return []
  const lines = []

  for (const re of [QUOTE_LINE, COLON_QUOTE]) {
    re.lastIndex = 0
    let match = re.exec(text)
    while (match) {
      pushUnique(lines, cleanLine(match[1], match[2]))
      match = re.exec(text)
    }
  }

  if (!lines.length) {
    STAGE_LINE.lastIndex = 0
    let match = STAGE_LINE.exec(text)
    while (match) {
      const body = String(match[2] || '').trim()
      // 跳过字段行、纯动作描述
      if (body && !/^\*\*/.test(body) && !/^(时长|景别|地点|出场|场景|画面|视频)/.test(body)) {
        // 需要有一定口语感：含逗号/句号/问号或较短
        if (/[，。！？、]/.test(body) || (body.length >= 2 && body.length <= 40)) {
          pushUnique(lines, cleanLine(match[1], body))
        }
      }
      match = STAGE_LINE.exec(text)
    }
  }

  return lines
}

/**
 * 从镜头节点 payload 汇总可抽取文本
 * @param {object} shotNode
 * @returns {string[]}
 */
export function extractDialoguesFromShotNode(shotNode) {
  const payload = shotNode?.data?.payload || {}
  const chunks = [
    payload.shotDescription,
    payload.videoPrompt,
    payload.result,
    Array.isArray(payload.parsedResults) ? payload.parsedResults[0] : '',
  ]
  const merged = chunks
    .map((part) => (typeof part === 'string' ? part : ''))
    .filter(Boolean)
    .join('\n')
  return extractShotDialogues(merged)
}
