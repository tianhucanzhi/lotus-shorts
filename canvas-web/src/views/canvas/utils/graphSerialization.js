import { i18n } from '@/locales'
import { CANVAS_NODE_TYPES, NODE_STATUS } from '../constants/nodeTypes.js'

const t = (key) => i18n.global.t(key)

const SENSITIVE_KEYS = new Set([
  'apikey', 'xapikey', 'authorization', 'proxyauthorization',
  'providerapikey', 'accesstoken', 'refreshtoken', 'idtoken',
  'clientsecret', 'privatekey', 'credentials', 'password',
  'headers', 'requestheaders', 'responseheaders', 'requestbody', 'responsebody',
  'rawdata', 'rawbody', 'rawrequest', 'rawresponse', 'assetid', 'lastrunid',
])

const SAFE_TASK_KEYS = [
  'taskId',
  'runId',
  'providerId',
  'protocolKey',
  'query',
  'queryPath',
  'resultType',
  'modelName',
  'endpointPath',
]
const MEDIA_NODE_TYPES = new Set([
  CANVAS_NODE_TYPES.IMAGE,
  CANVAS_NODE_TYPES.VIDEO,
  CANVAS_NODE_TYPES.AUDIO,
  CANVAS_NODE_TYPES.MUSIC,
])
const RESULT_URL_KEYS = new Set([
  'url', 'image_url', 'imageUrl', 'video_url', 'videoUrl',
  'audio_url', 'audioUrl', 'output_url', 'outputUrl',
])
// 以下通知/错误文案写入节点 payload 持久化，按写入时的当前语言取词
const temporaryResultNotice = () => t('canvas.serialization.temporaryResult')
const unrecoverableTaskError = () => t('canvas.serialization.unrecoverableTask')
const unavailableResultNotice = () => t('canvas.serialization.unavailableResult')

const normalizeKey = (key) => String(key).toLowerCase().replace(/[-_]/g, '')
const SAFE_TOKEN_PARAMETER_KEYS = new Set([
  'maxtoken', 'maxtokens', 'maxoutputtoken', 'maxoutputtokens',
  'maxcompletiontoken', 'maxcompletiontokens',
  'mintoken', 'mintokens', 'inputtokens', 'outputtokens',
  'prompttokens', 'completiontokens', 'totaltokens', 'tokenusage',
])
const isSensitiveKey = (key) => {
  const normalized = normalizeKey(key)
  return SENSITIVE_KEYS.has(normalized) ||
    normalized.endsWith('apikey') || normalized.endsWith('apikeys') ||
    ((normalized.endsWith('token') || normalized.endsWith('tokens')) && !SAFE_TOKEN_PARAMETER_KEYS.has(normalized)) ||
    normalized.endsWith('secret') || normalized.endsWith('secrets') ||
    normalized.endsWith('secretkey') || normalized.endsWith('secretkeys') ||
    normalized.endsWith('password') || normalized.endsWith('passwords') ||
    normalized.endsWith('privatekey') || normalized.endsWith('privatekeys') ||
    normalized.endsWith('credentials') ||
    normalized.endsWith('header') || normalized.endsWith('headers') ||
    normalized.endsWith('cookie') || normalized.endsWith('cookies')
}

const isTransientString = (value) => (
  /^(blob|data):/i.test(value.trim())
)

const isRawMediaValue = (key, value, parentKey, parentValue) => {
  const normalizedKey = normalizeKey(key)
  if (
    typeof value === 'string' &&
    (normalizedKey === 'b64json' || normalizedKey === 'base64' || normalizedKey.endsWith('base64'))
  ) return true
  if (normalizedKey !== 'data') return false
  return normalizeKey(parentKey) === 'inlinedata' ||
    /^(image|video|audio|application)(\/|$)/.test(String(parentValue?.type || '').toLowerCase())
}

const sanitizeTaskLink = (value) => {
  if (!value || typeof value !== 'object') return undefined
  const task = {}
  for (const key of SAFE_TASK_KEYS) {
    const entry = value[key]
    // query 是厂商轮询配置对象（vendorQuery），taskId/runId 是字符串
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      task[key] = entry
    } else if (typeof entry === 'string' && entry.trim()) {
      task[key] = entry.trim()
    }
  }
  return (task.taskId || task.runId) ? task : undefined
}

function sanitizeValue(value, key = '', parentKey = '', parentValue = null) {
  if (isSensitiveKey(key)) return undefined
  if (normalizeKey(key) === 'task' && normalizeKey(parentKey) === 'payload') return sanitizeTaskLink(value)
  if (isRawMediaValue(key, value, parentKey, parentValue)) return undefined
  if (typeof File !== 'undefined' && value instanceof File) return undefined
  if (typeof Blob !== 'undefined' && value instanceof Blob) return undefined
  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return undefined
  if (typeof value === 'string' && isTransientString(value)) return undefined
  if (Array.isArray(value)) return value.map((item) => sanitizeValue(item)).filter((item) => item !== undefined)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value)
    .map(([childKey, childValue]) => [childKey, sanitizeValue(childValue, childKey, key, value)])
    .filter(([, childValue]) => childValue !== undefined))
}

/** 可跨刷新保留的媒体地址：公网 http(s)，或本机落盘的 /static、/canvas-api/files、/api/files */
const isPersistentMediaUrl = (value) => {
  if (typeof value !== 'string' || !value.trim()) return false
  const trimmed = value.trim()
  if (/^(blob|data):/i.test(trimmed)) return false
  // 莲花本地静态成片、画布 files 落盘（拼接结果多为 /static/merged/...）
  if (/^\/(?:static|canvas-api\/files|api\/files)\//i.test(trimmed)) return true
  try {
    const url = new URL(trimmed)
    if (!['http:', 'https:'].includes(url.protocol)) return false
    // 同源相对路径被拼成绝对地址时同样视为持久
    if (/^\/(?:static|canvas-api\/files|api\/files)\//i.test(url.pathname)) return true
    return true
  } catch {
    return false
  }
}

const hasPersistentMediaResult = (payload = {}) => {
  if (isPersistentMediaUrl(payload.url)) return true
  const seen = new WeakSet()
  const visit = (value) => {
    if (typeof value === 'string') return isPersistentMediaUrl(value)
    if (!value || typeof value !== 'object' || seen.has(value)) return false
    seen.add(value)
    return Object.entries(value).some(([key, child]) => (
      (RESULT_URL_KEYS.has(key) && isPersistentMediaUrl(child)) || visit(child)
    ))
  }
  const parsedResults = Array.isArray(payload.parsedResults)
    ? payload.parsedResults
    : [payload.parsedResults]
  return parsedResults.some((result) => isPersistentMediaUrl(result) || visit(result)) || visit(payload.result)
}

const expireTransientMediaResult = (node) => {
  if (!MEDIA_NODE_TYPES.has(node?.type) || node?.data?.status !== NODE_STATUS.SUCCESS) return node
  const payload = node.data?.payload || {}
  if (hasPersistentMediaResult(payload)) return node
  const nextPayload = {
    ...payload,
    url: '',
    result: null,
    parsedResults: [],
    notice: temporaryResultNotice(),
  }
  delete nextPayload.requestMeta
  return {
    ...node,
    data: {
      ...node.data,
      status: NODE_STATUS.EXPIRED,
      payload: nextPayload,
    },
  }
}

export function sanitizeCanvasGraph(graph = {}) {
  return {
    nodes: (graph.nodes || []).map((node) => {
      const clean = sanitizeValue(node)
      delete clean.selected
      delete clean.dragging
      return expireTransientMediaResult(clean)
    }),
    edges: (graph.edges || []).map((edge) => {
      const clean = sanitizeValue(edge)
      delete clean.selected
      return clean
    }),
    viewport: sanitizeValue(graph.viewport || { x: 0, y: 0, zoom: 1 }),
  }
}

/** 镜头已有下游视频时，去掉形象图→镜头文本的重复参考边（减蜘蛛网、减边重绘闪烁） */
export function pruneRedundantAssetShotEdges(graph = {}) {
  const nodes = Array.isArray(graph.nodes) ? graph.nodes : []
  const edges = Array.isArray(graph.edges) ? graph.edges : []
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const shotHasVideo = new Set()
  for (const edge of edges) {
    const source = byId.get(edge.source)
    const target = byId.get(edge.target)
    if (source?.data?.payload?.shotKind === 'shot' && target?.type === CANVAS_NODE_TYPES.VIDEO) {
      shotHasVideo.add(source.id)
    }
  }
  return {
    ...graph,
    nodes,
    edges: edges.filter((edge) => {
      const source = byId.get(edge.source)
      const target = byId.get(edge.target)
      if (!source || !target) return false
      const targetIsShot = target?.data?.payload?.shotKind === 'shot'
      const redundantRef = targetIsShot && shotHasVideo.has(target.id) && (
        source.type === CANVAS_NODE_TYPES.IMAGE || !!source?.data?.payload?.assetKind
      )
      if (redundantRef) return false
      return true
    }),
  }
}

export function repairCanvasGraphForLoad(graph = {}) {
  const clean = pruneRedundantAssetShotEdges(sanitizeCanvasGraph(graph))
  const parentIds = new Set(clean.nodes
    .filter((node) => node.type === CANVAS_NODE_TYPES.GROUP)
    .map((node) => node.id))
  return {
    ...clean,
    nodes: clean.nodes.map((node) => {
      // 孤儿节点：parentNode 指向已删除的分组——剥离父子关系，
      // 否则 Vue Flow 反复报 missing parent 并陷入变更循环
      if (node.parentNode && !parentIds.has(node.parentNode)) {
        node = { ...node, parentNode: undefined, extent: undefined }
      }
      if (parentIds.has(node.parentNode) && (node.position?.x < 0 || node.position?.y < 0)) {
        const recovered = node.computedPosition
        if (recovered?.x >= 0 && recovered?.y >= 0) {
          node = { ...node, position: { x: recovered.x, y: recovered.y } }
        }
      }
      const status = node?.data?.status
      if (status === NODE_STATUS.UNAVAILABLE) {
        const payload = {
          ...(node.data?.payload || {}),
          url: '',
          result: null,
          parsedResults: [],
          notice: unavailableResultNotice(),
        }
        delete payload.requestMeta
        delete payload.task
        return {
          ...node,
          data: { ...node.data, payload },
        }
      }
      if (![NODE_STATUS.RUNNING, NODE_STATUS.WAITING].includes(status)) return node
      const task = node.data?.payload?.task
      if (task?.taskId || task?.runId) {
        return {
          ...node,
          data: { ...node.data, status: NODE_STATUS.WAITING },
        }
      }
      return {
        ...node,
        data: {
          ...node.data,
          status: NODE_STATUS.ERROR,
          payload: {
            ...(node.data?.payload || {}),
            error: unrecoverableTaskError(),
          },
        },
      }
    }),
  }
}
