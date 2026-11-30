import { computed, nextTick, ref, shallowRef, toRaw } from 'vue'
import { useVueFlow } from '@vue-flow/core'
import { i18n } from '@/locales'
import {
  ACTIVE_CANVAS_NODE_TYPES,
  CANVAS_NODE_TYPES,
  NODE_STATUS,
  getNodeDefaults,
} from '../constants/nodeTypes.js'
import { buildGlobalParamsForNodeType } from '../utils/globalGenerationDefaults.js'
import { isConnectionAllowed } from '../utils/connectionRules.js'
import { computeGroupBounds, computeLayeredLayout } from '../utils/graphLayout.js'
import { sanitizeCanvasGraph } from '../utils/graphSerialization.js'
import {
  getAssetKindAccent,
  parseAssetExtractMarkdown,
} from '../utils/parseAssetExtract.js'
import {
  buildShotVideoPrompt,
  getShotAccent,
  parseStoryboardBreakMarkdown,
} from '../utils/parseStoryboardBreak.js'
import { buildAssetImagePrompt } from '../utils/assetImagePrompt.js'
import { WORKFLOW_IDS } from '../constants/workflowPresets.js'

const t = (key, args) => i18n.global.t(key, args)

// 节点身份一律 UUID：名称（data.title）允许用户自由修改/重复，身份与连线只靠 id
// （randomUUID 仅在安全上下文可用，http 局域网访问时回退时间戳+随机串）
const makeId = (prefix) => `${prefix}_${crypto.randomUUID?.() || `${Date.now()}_${Math.random().toString(36).slice(2)}`}`

/**
 * 系统生成名称唯一化：base 已被占用时取 `${base} 2`、`${base} 3`…（最小未占用序号）。
 * 仅约束系统默认名/副本名；用户手动改名不做唯一校验（重复与否是用户自由，身份有 UUID）。
 */
const uniqueNodeTitle = (nodeList, base) => {
  const taken = new Set(nodeList.map((node) => node.data?.title))
  if (!taken.has(base)) return base
  let index = 2
  while (taken.has(`${base} ${index}`)) index += 1
  return `${base} ${index}`
}
const RESULT_OWNERSHIP_KEYS = [
  'resultOwnerNodeId',
  'resultIndex',
  'resultBatchId',
  'batchId',
  'batchIndex',
]
const RESULT_URL_KEYS = [
  'url', 'image_url', 'imageUrl', 'video_url', 'videoUrl',
  'audio_url', 'audioUrl', 'output_url', 'outputUrl',
]

export const stripCanvasResultOwnership = (payload = {}, { clearTask = false } = {}) => {
  const next = { ...payload }
  for (const key of RESULT_OWNERSHIP_KEYS) delete next[key]
  if (clearTask) {
    delete next.task
    delete next.taskId
    delete next.sourceNodeId
    delete next.error
    delete next.notice
  }
  return next
}

const getCanvasResultUrl = (result) => {
  if (typeof result === 'string') return /^https?:\/\//.test(result) ? result : ''
  if (!result || typeof result !== 'object') return ''
  const key = RESULT_URL_KEYS.find((candidate) => typeof result[candidate] === 'string')
  return key ? result[key] : ''
}

const idValue = (value) => {
  if (value == null) return ''
  if (typeof value === 'string') return value
  return value.id || value.nodeId || ''
}

const normalizeConnection = (input) => {
  const connection = input?.connection || input?.params || input || {}
  const source = idValue(connection.source || connection.sourceNode || connection.sourceNodeId)
  const target = idValue(connection.target || connection.targetNode || connection.targetNodeId)
  return {
    source,
    target,
    sourceHandle: connection.sourceHandle || connection.sourceHandleId || null,
    targetHandle: connection.targetHandle || connection.targetHandleId || null,
  }
}

export const makeCanvasEdgeId = (source, target) => `edge_${source}_${target}`

export const isCanvasConnectionDirectionAllowed = (input) => {
  const connection = normalizeConnection(input)
  const sourceHandle = connection.sourceHandle || 'right'
  const targetHandle = connection.targetHandle || 'left'
  return (
    (sourceHandle === 'right' && targetHandle === 'left') ||
    (sourceHandle === 'left' && targetHandle === 'right')
  )
}

export const normalizeCanvasConnection = (input) => {
  const connection = normalizeConnection(input)
  if (connection.sourceHandle === 'left' && connection.targetHandle === 'right') {
    return {
      source: connection.target,
      target: connection.source,
      sourceHandle: 'right',
      targetHandle: 'left',
    }
  }

  return {
    source: connection.source,
    target: connection.target,
    sourceHandle: connection.sourceHandle || 'right',
    targetHandle: connection.targetHandle || 'left',
  }
}

export function useCanvasGraph() {
  const nodes = shallowRef([])
  const edges = shallowRef([])
  const selectedNodeId = ref('')
  const selectedEdgeId = ref('')
  const copiedGraph = ref(null)
  const { project, fitView, setViewport, getViewport } = useVueFlow()

  const selectedNode = computed(() => nodes.value.find((node) => node.id === selectedNodeId.value) || null)
  const selectedNodes = computed(() => nodes.value.filter((node) => node.selected))
  const selectedNodeIds = computed(() => selectedNodes.value.map((node) => node.id))
  const hasSelection = computed(() => Boolean(
    selectedNodeId.value ||
    selectedEdgeId.value ||
    selectedNodes.value.length,
  ))

  const setGraph = (graph = {}) => {
    const allowedTypes = new Set(ACTIVE_CANVAS_NODE_TYPES)
    const nextNodes = (Array.isArray(graph.nodes)
      ? graph.nodes.filter((node) => allowedTypes.has(node.type))
      : [])
    // 孤儿节点兜底（撤销/重做回放不经过 repairCanvasGraphForLoad）：
    // parentNode 指向不存在的分组时剥离父子关系，避免 Vue Flow 变更循环
    const nodeIds = new Set(nextNodes.map((node) => node.id))
    const safeNodes = nextNodes.map((node) => (
      node.parentNode && !nodeIds.has(node.parentNode)
        ? { ...node, parentNode: undefined, extent: undefined }
        : node
    ))
    const nextNodesById = new Map(safeNodes.map((node) => [node.id, node]))
    const seenEdgeIds = new Set()
    nodes.value = safeNodes
    edges.value = Array.isArray(graph.edges)
      ? graph.edges
        .filter((edge) => isCanvasConnectionDirectionAllowed(edge))
        .map((edge) => normalizeCanvasConnection(edge))
        .filter((edge) => {
          const sourceNode = nextNodesById.get(edge.source)
          const targetNode = nextNodesById.get(edge.target)
          if (!sourceNode || !targetNode || !isConnectionAllowed(sourceNode.type, targetNode.type)) {
            return false
          }
          const edgeId = makeCanvasEdgeId(edge.source, edge.target)
          if (seenEdgeIds.has(edgeId)) return false
          seenEdgeIds.add(edgeId)
          return true
        })
        .map((edge) => ({
          ...edge,
          id: makeCanvasEdgeId(edge.source, edge.target),
          type: 'canvas',
          data: {
            ...(edge.data || {}),
            mapping: edge.targetHandle || 'left',
          },
        }))
      : []
    // 恢复视口：历史 fit-view-on-init 常把 zoom 顶到 2，若只改 zoom 不重算 x/y，
    // 节点会落到可视区外。需纠正时用 maxZoom:1 的 fitView 重新框住内容。
    setTimeout(() => {
      const hasNodes = nodes.value.length > 0
      const zoom = Number(graph.viewport?.zoom)
      const needsRefit = !graph.viewport || !Number.isFinite(zoom) || zoom >= 2
      if (!hasNodes) {
        setViewport({ x: 0, y: 0, zoom: 1 })
        return
      }
      if (needsRefit) {
        fitView({ padding: 0.2, maxZoom: 1, duration: 0 })
        return
      }
      setViewport(graph.viewport)
    }, 0)
    selectedNodeId.value = ''
    selectedEdgeId.value = ''
  }

  const clonePlain = (value) => JSON.parse(JSON.stringify(toRaw(value)))

  const getNodeById = (nodeId) => nodes.value.find((node) => node.id === nodeId) || null

  const toGraph = () => sanitizeCanvasGraph({
    nodes: toRaw(nodes.value),
    edges: toRaw(edges.value),
    viewport: toRaw(getViewport()),
  })

  const addNode = (type, position, options = {}) => {
    const nodeType = ACTIVE_CANVAS_NODE_TYPES.includes(type) ? type : CANVAS_NODE_TYPES.TEXT
    const id = makeId(nodeType.replace(/Node$/, ''))
    const nextPosition = position || {
      x: 120 + nodes.value.length * 300,
      y: 120 + nodes.value.length * 40,
    }
    const data = options.data ? clonePlain(options.data) : getNodeDefaults(nodeType)
    // 短剧流水线预设：写入 payload.workflow，并覆盖默认标题
    if (options.workflow && !options.data) {
      data.payload = {
        ...(data.payload || {}),
        workflow: options.workflow,
      }
      if (options.title) data.title = options.title
    }
    // 新建图片/视频：注入导航「全局参数」（显式 params 优先覆盖）
    if (nodeType === CANVAS_NODE_TYPES.IMAGE || nodeType === CANVAS_NODE_TYPES.VIDEO) {
      data.payload = data.payload || {}
      data.payload.params = {
        ...buildGlobalParamsForNodeType(nodeType),
        ...(data.payload.params || {}),
      }
    }
    // 系统默认名按当前画布唯一化（图片 / 图片 2 / 图片 3…）；显式传入的 title 不动
    if (!options.data?.title) {
      data.title = uniqueNodeTitle(nodes.value, data.title || getNodeDefaults(nodeType).title || t('canvas.nodeTypes.node'))
    }
    const node = {
      id,
      type: nodeType,
      position: nextPosition,
      ...(options.parentNode ? { parentNode: options.parentNode } : {}),
      ...(options.extent ? { extent: options.extent } : {}),
      ...(options.dimensions ? { dimensions: options.dimensions } : {}),
      data,
    }
    nodes.value = [...nodes.value, node]
    if (options.select !== false) {
      selectedNodeId.value = id
      selectedEdgeId.value = ''
    }
    return node
  }

  const updateNodeData = (nodeId, patch, { userMutation = false } = {}) => {
    nodes.value = nodes.value.map((node) => {
      if (node.id !== nodeId) return node
      const currentPayload = userMutation
        ? stripCanvasResultOwnership(node.data?.payload || {})
        : (node.data?.payload || {})
      return {
        ...node,
        data: {
          ...node.data,
          ...patch,
          payload: {
            ...currentPayload,
            ...(patch.payload || {}),
          },
          updatedAt: Date.now(),
        },
      }
    })
  }

  const updateNodePayload = (nodeId, payloadPatch, options) => {
    updateNodeData(nodeId, { payload: payloadPatch }, options)
  }

  const updateNodeStatus = (nodeId, status, extraPayload = {}) => {
    updateNodeData(nodeId, {
      status,
      payload: extraPayload,
    })
  }

  const detachResultOwnership = (nodeId) => {
    let detached = false
    nodes.value = nodes.value.map((node) => {
      if (node.id !== nodeId || !node.data?.payload?.resultOwnerNodeId) return node
      detached = true
      return {
        ...node,
        data: {
          ...node.data,
          payload: stripCanvasResultOwnership(node.data.payload),
          updatedAt: Date.now(),
        },
      }
    })
    return detached
  }

  const selectNode = (nodeId) => {
    selectedNodeId.value = nodeId || ''
    selectedEdgeId.value = ''
    // 同步 vue-flow 的 selected 标记，避免多选残留导致工具条 length!==1 出不来
    nodes.value = nodes.value.map((node) => ({
      ...node,
      selected: Boolean(nodeId) && node.id === nodeId,
    }))
    edges.value = edges.value.map((edge) => ({ ...edge, selected: false }))
  }

  const selectEdge = (edgeId) => {
    selectedEdgeId.value = edgeId || ''
    selectedNodeId.value = ''
    nodes.value = nodes.value.map((node) => ({ ...node, selected: false }))
  }

  const clearSelection = () => {
    selectedNodeId.value = ''
    selectedEdgeId.value = ''
    nodes.value = nodes.value.map((node) => ({ ...node, selected: false }))
    edges.value = edges.value.map((edge) => ({ ...edge, selected: false }))
  }

  const selectAllNodes = () => {
    if (!nodes.value.length) return []
    nodes.value = nodes.value.map((node) => ({ ...node, selected: true }))
    selectedNodeId.value = nodes.value.at(-1)?.id || ''
    selectedEdgeId.value = ''
    return nodes.value
  }

  const detachGroupChildren = (group) => {
    nodes.value = nodes.value.map((node) => node.parentNode === group.id
      ? {
          ...node,
          parentNode: undefined,
          extent: undefined,
          position: {
            x: node.position.x + (group.position?.x ?? 0),
            y: node.position.y + (group.position?.y ?? 0),
          },
        }
      : node)
  }

  /** 沿出边收集选中节点的全部下游节点（不含种子本身） */
  const collectDownstreamNodeIds = (seedIds) => {
    const seeds = seedIds instanceof Set ? seedIds : new Set(seedIds)
    const outgoing = new Map()
    for (const edge of edges.value) {
      if (!outgoing.has(edge.source)) outgoing.set(edge.source, [])
      outgoing.get(edge.source).push(edge.target)
    }
    const result = new Set()
    const queue = [...seeds]
    while (queue.length) {
      const id = queue.shift()
      for (const target of outgoing.get(id) || []) {
        if (seeds.has(target) || result.has(target)) continue
        result.add(target)
        queue.push(target)
      }
    }
    return result
  }

  const deleteSelectedGraphItems = ({ includeDownstream = false } = {}) => {
    const ids = new Set(selectedNodeIds.value)
    if (selectedNodeId.value) ids.add(selectedNodeId.value)
    if (includeDownstream && ids.size) {
      for (const id of collectDownstreamNodeIds(ids)) ids.add(id)
    }

    if (ids.size) {
      const removedEdges = edges.value.filter((edge) => ids.has(edge.source) || ids.has(edge.target))
      for (const edge of removedEdges) {
        if (!ids.has(edge.source)) detachResultOwnership(edge.source)
        if (!ids.has(edge.target)) detachResultOwnership(edge.target)
      }
      nodes.value = nodes.value.map((node) => (
        !ids.has(node.id) && ids.has(node.data?.payload?.resultOwnerNodeId)
          ? {
              ...node,
              data: {
                ...node.data,
                payload: stripCanvasResultOwnership(node.data.payload),
              },
            }
          : node
      ))
      for (const id of ids) {
        const group = nodes.value.find((node) =>
          node.id === id && node.type === CANVAS_NODE_TYPES.GROUP,
        )
        if (group) detachGroupChildren(group)
      }
      nodes.value = nodes.value.filter((node) => !ids.has(node.id))
      edges.value = edges.value.filter((edge) => !ids.has(edge.source) && !ids.has(edge.target))
      selectedNodeId.value = ''
      selectedEdgeId.value = ''
      return
    }

    if (selectedEdgeId.value) {
      const edge = edges.value.find((item) => item.id === selectedEdgeId.value)
      if (edge) {
        detachResultOwnership(edge.source)
        detachResultOwnership(edge.target)
      }
      edges.value = edges.value.filter((edge) => edge.id !== selectedEdgeId.value)
      selectedEdgeId.value = ''
    }
  }

  /** 按 id 删除单个节点及其连线（分组则先剥离子节点），Agent op / 程序化删除用 */
  const deleteNodeById = (nodeId) => {
    const target = nodes.value.find((node) => node.id === nodeId)
    if (!target) return false
    const removedEdges = edges.value.filter((edge) => edge.source === nodeId || edge.target === nodeId)
    for (const edge of removedEdges) {
      if (edge.source !== nodeId) detachResultOwnership(edge.source)
      if (edge.target !== nodeId) detachResultOwnership(edge.target)
    }
    nodes.value = nodes.value.map((node) => (
      node.id !== nodeId && node.data?.payload?.resultOwnerNodeId === nodeId
        ? { ...node, data: { ...node.data, payload: stripCanvasResultOwnership(node.data.payload) } }
        : node
    ))
    if (target.type === CANVAS_NODE_TYPES.GROUP) detachGroupChildren(target)
    nodes.value = nodes.value.filter((node) => node.id !== nodeId)
    edges.value = edges.value.filter((edge) => edge.source !== nodeId && edge.target !== nodeId)
    if (selectedNodeId.value === nodeId) selectedNodeId.value = ''
    return true
  }

  /** 按 edgeId 断开一条连线 */
  const deleteEdgeById = (edgeId) => {
    const edge = edges.value.find((item) => item.id === edgeId)
    if (!edge) return false
    edges.value = edges.value.filter((item) => item.id !== edgeId)
    if (selectedEdgeId.value === edgeId) selectedEdgeId.value = ''
    return true
  }

  const groupSelectedNodes = () => {
    const children = selectedNodes.value.filter((node) => node.type !== CANVAS_NODE_TYPES.GROUP)
    if (children.length < 2 || children.some((node) => node.parentNode)) return ''

    const bounds = computeGroupBounds(children)
    const group = addNode(CANVAS_NODE_TYPES.GROUP, { x: bounds.x, y: bounds.y })
    const childIds = new Set(children.map((node) => node.id))
    const childPositions = new Map(children.map((node) => [node.id, {
      x: node.position.x - bounds.x,
      y: node.position.y - bounds.y,
    }]))
    group.style = { width: `${bounds.width}px`, height: `${bounds.height}px` }
    nodes.value = [
      group,
      ...nodes.value
        .filter((node) => node.id !== group.id)
        .map((node) => childIds.has(node.id)
          ? {
              ...node,
              parentNode: group.id,
              extent: 'parent',
              position: childPositions.get(node.id),
              selected: false,
            }
          : node),
    ]
    selectedNodeId.value = group.id
    nextTick(() => {
      if (!getNodeById(group.id)) return
      nodes.value = nodes.value.map((node) => childPositions.has(node.id)
        ? { ...node, position: childPositions.get(node.id) }
        : node)
    })
    return group.id
  }

  const ungroupNode = (groupId) => {
    const group = nodes.value.find((node) =>
      node.id === groupId && node.type === CANVAS_NODE_TYPES.GROUP,
    )
    if (!group) return false

    detachGroupChildren(group)
    nodes.value = nodes.value.filter((node) => node.id !== groupId)
    edges.value = edges.value.filter((edge) => edge.source !== groupId && edge.target !== groupId)
    if (selectedNodeId.value === groupId) selectedNodeId.value = ''
    if (selectedEdgeId.value && !edges.value.some((edge) => edge.id === selectedEdgeId.value)) {
      selectedEdgeId.value = ''
    }
    return true
  }

  const layoutGroup = (groupId, direction) => {
    if (direction !== 'horizontal' && direction !== 'vertical') return false
    const group = nodes.value.find((node) =>
      node.id === groupId && node.type === CANVAS_NODE_TYPES.GROUP,
    )
    if (!group) return false
    const children = nodes.value.filter((node) => node.parentNode === groupId)
    if (!children.length) return false

    let cursor = 40
    let crossSize = 0
    const positions = new Map()
    for (const child of children) {
      const width = child.dimensions?.width || 240
      const height = child.dimensions?.height || 160
      positions.set(child.id, direction === 'horizontal'
        ? { x: cursor, y: 40 }
        : { x: 40, y: cursor })
      cursor += (direction === 'horizontal' ? width : height) + 40
      crossSize = Math.max(crossSize, direction === 'horizontal' ? height : width)
    }
    const style = direction === 'horizontal'
      ? { width: `${cursor}px`, height: `${crossSize + 80}px` }
      : { width: `${crossSize + 80}px`, height: `${cursor}px` }
    nodes.value = nodes.value.map((node) => {
      if (node.id === groupId) return { ...node, style: { ...node.style, ...style } }
      const position = positions.get(node.id)
      return position ? { ...node, position } : node
    })
    return true
  }

  // applyAutoLayout 定义在 layoutAssetExtractBranch 之后，避免资产分支被压成单列
  let applyAutoLayout = () => false

  const clearCanvas = () => {
    nodes.value = []
    edges.value = []
    selectedNodeId.value = ''
    selectedEdgeId.value = ''
  }

  // 分组节点作为连接端点时，展开为组内所有可连线子节点的批量连接
  const expandGroupConnection = (connection) => {
    const sourceNode = getNodeById(connection.source)
    const targetNode = getNodeById(connection.target)
    if (!sourceNode || !targetNode) return [connection]

    const isSourceGroup = sourceNode.type === CANVAS_NODE_TYPES.GROUP
    const isTargetGroup = targetNode.type === CANVAS_NODE_TYPES.GROUP
    if (!isSourceGroup && !isTargetGroup) return [connection]

    if (isSourceGroup && isTargetGroup) return [] // 组→组不支持

    if (isSourceGroup) {
      // 组 → 节点：组内所有可与目标类型连线的子节点 → 目标
      const children = nodes.value.filter((node) =>
        node.parentNode === sourceNode.id &&
        node.type !== CANVAS_NODE_TYPES.GROUP &&
        isConnectionAllowed(node.type, targetNode.type),
      )
      return children.map((child) => ({
        source: child.id,
        target: connection.target,
        sourceHandle: 'right',
        targetHandle: connection.targetHandle || 'left',
      }))
    }

    // 节点 → 组：源 → 组内所有可与源类型连线的子节点
    const children = nodes.value.filter((node) =>
      node.parentNode === targetNode.id &&
      node.type !== CANVAS_NODE_TYPES.GROUP &&
      isConnectionAllowed(sourceNode.type, node.type),
    )
    return children.map((child) => ({
      source: connection.source,
      target: child.id,
      sourceHandle: connection.sourceHandle || 'right',
      targetHandle: 'left',
    }))
  }

  const isValidConnection = (rawConnection) => {
    if (!isCanvasConnectionDirectionAllowed(rawConnection)) return false

    const connection = normalizeCanvasConnection(rawConnection)
    const connectionId = rawConnection?.id || rawConnection?.connection?.id || rawConnection?.params?.id || ''
    if (!connection.source || !connection.target || connection.source === connection.target) return false

    const sourceNode = getNodeById(connection.source)
    const targetNode = getNodeById(connection.target)
    if (!sourceNode || !targetNode) return false

    // 分组节点参与连接时，只要组内有可连线的子节点即有效
    if (sourceNode.type === CANVAS_NODE_TYPES.GROUP || targetNode.type === CANVAS_NODE_TYPES.GROUP) {
      return expandGroupConnection(connection).length > 0
    }

    if (!isConnectionAllowed(sourceNode.type, targetNode.type)) return false

    return !edges.value.some((edge) =>
      edge.id !== connectionId &&
      edge.source === connection.source &&
      edge.target === connection.target,
    )
  }

  const appendEdge = (rawConnection, { source: mutationSource = 'user' } = {}) => {
    if (!isCanvasConnectionDirectionAllowed(rawConnection)) return null

    const connection = normalizeCanvasConnection(rawConnection)
    if (!isValidConnection(connection)) return null

    const exists = edges.value.some((edge) =>
      edge.source === connection.source &&
      edge.target === connection.target,
    )
    if (exists) return null

    const edge = {
      ...connection,
      id: makeCanvasEdgeId(connection.source, connection.target),
      type: 'canvas',
      data: {
        mapping: connection.targetHandle || 'left',
      },
    }
    const nextEdges = [...edges.value, edge]
    edges.value = nextEdges
    if (mutationSource === 'user') {
      detachResultOwnership(connection.source)
      detachResultOwnership(connection.target)
    }
    return edge
  }

  // 多选批量连接：选中多个节点时，从任一选中节点拉线 → 所有兼容的选中节点都连上
  const expandSelectionConnection = (connection) => {
    const selected = new Set(selectedNodeIds.value)
    if (selected.size < 2) return null // 单选不走批量

    const sourceNode = getNodeById(connection.source)
    const targetNode = getNodeById(connection.target)
    if (!sourceNode || !targetNode) return null

    // 组连接优先（expandGroupConnection 已处理）
    if (sourceNode.type === CANVAS_NODE_TYPES.GROUP || targetNode.type === CANVAS_NODE_TYPES.GROUP) return null

    // 源在多选中：所有兼容的选中节点 → 目标
    if (selected.has(connection.source)) {
      const compatible = [...selected]
        .filter((id) => id !== connection.target)
        .map((id) => getNodeById(id))
        .filter((node) => node && node.type !== CANVAS_NODE_TYPES.GROUP &&
          isConnectionAllowed(node.type, targetNode.type))
      if (compatible.length > 1) {
        return compatible.map((node) => ({
          source: node.id,
          target: connection.target,
          sourceHandle: 'right',
          targetHandle: connection.targetHandle || 'left',
        }))
      }
    }

    // 目标在多选中：源 → 所有兼容的选中节点
    if (selected.has(connection.target)) {
      const compatible = [...selected]
        .filter((id) => id !== connection.source)
        .map((id) => getNodeById(id))
        .filter((node) => node && node.type !== CANVAS_NODE_TYPES.GROUP &&
          isConnectionAllowed(sourceNode.type, node.type))
      if (compatible.length > 1) {
        return compatible.map((node) => ({
          source: connection.source,
          target: node.id,
          sourceHandle: connection.sourceHandle || 'right',
          targetHandle: 'left',
        }))
      }
    }

    return null
  }

  const onConnect = (connection) => {
    // 优先：多选批量连接
    const selectionExpanded = expandSelectionConnection(connection)
    if (selectionExpanded) {
      let first = null
      for (const conn of selectionExpanded) {
        const edge = appendEdge(conn)
        if (edge && !first) first = edge
      }
      return first
    }

    // 其次：分组展开连接
    const groupExpanded = expandGroupConnection(connection)
    if (!groupExpanded.length) return null
    if (groupExpanded.length === 1) return appendEdge(groupExpanded[0])
    let first = null
    for (const conn of groupExpanded) {
      const edge = appendEdge(conn)
      if (edge && !first) first = edge
    }
    return first
  }

  const addConnectedNode = ({ sourceNodeId, side = 'right', type, position, workflow, title }) => {
    const sourceNode = getNodeById(sourceNodeId)
    if (!sourceNode || !type) return null

    const nextNode = addNode(type, position, {
      ...(workflow ? { workflow, title } : {}),
    })
    const connection = side === 'left'
      ? {
          source: sourceNodeId,
          target: nextNode.id,
          sourceHandle: 'left',
          targetHandle: 'right',
        }
      : {
          source: sourceNodeId,
          target: nextNode.id,
          sourceHandle: 'right',
          targetHandle: 'left',
        }

    appendEdge(connection)
    return nextNode
  }

  const copySelected = () => {
    const ids = selectedNodeIds.value.length
      ? selectedNodeIds.value
      : selectedNodeId.value
        ? [selectedNodeId.value]
        : []
    const idSet = new Set(ids)
    const groupIds = new Set(nodes.value
      .filter((node) => idSet.has(node.id) && node.type === CANVAS_NODE_TYPES.GROUP)
      .map((node) => node.id))
    for (const node of nodes.value) {
      if (groupIds.has(node.parentNode)) idSet.add(node.id)
    }
    const copiedNodes = nodes.value.filter((node) => idSet.has(node.id)).map(clonePlain)
    const copiedEdges = edges.value
      .filter((edge) => idSet.has(edge.source) && idSet.has(edge.target))
      .map(clonePlain)
    copiedGraph.value = { nodes: copiedNodes, edges: copiedEdges }
    return copiedGraph.value
  }

  const pasteCopied = () => {
    const graph = copiedGraph.value
    if (!graph?.nodes?.length) return []

    const idMap = new Map(graph.nodes.map((node) => [
      node.id,
      makeId(node.type.replace(/Node$/, 'paste')),
    ]))
    const nextNodes = graph.nodes.map((node) => {
      const parentNode = idMap.get(node.parentNode)
      const copiedData = clonePlain(node.data || {})
      const copiedStatus = [NODE_STATUS.RUNNING, NODE_STATUS.WAITING].includes(copiedData.status)
        ? NODE_STATUS.IDLE
        : copiedData.status
      return {
        ...clonePlain(node),
        id: idMap.get(node.id),
        ...(parentNode ? { parentNode } : {}),
        position: parentNode
          ? { ...node.position }
          : {
              x: node.position.x + 42,
              y: node.position.y + 42,
            },
        selected: true,
        data: {
          ...copiedData,
          status: copiedStatus,
          title: uniqueNodeTitle(nodes.value, t('canvas.graph.copySuffix', { title: node.data?.title || t('canvas.nodeTypes.node') })),
          payload: stripCanvasResultOwnership(copiedData.payload || {}, { clearTask: true }),
          updatedAt: Date.now(),
        },
      }
    })

    const nextEdges = graph.edges
      .filter((edge) => idMap.has(edge.source) && idMap.has(edge.target))
      .map((edge) => {
        const source = idMap.get(edge.source)
        const target = idMap.get(edge.target)
        return {
          ...clonePlain(edge),
          id: makeCanvasEdgeId(source, target),
          source,
          target,
          selected: false,
        }
      })

    nodes.value = [
      ...nodes.value.map((node) => ({ ...node, selected: false })),
      ...nextNodes,
    ]
    edges.value = [...edges.value, ...nextEdges]
    selectedNodeId.value = nextNodes[0]?.id || ''
    selectedEdgeId.value = ''
    copiedGraph.value = { nodes: nextNodes, edges: nextEdges }
    return nextNodes
  }

  const duplicateSelected = () => {
    const graph = copySelected()
    if (!graph?.nodes?.length) return []
    return pasteCopied()
  }

  const getIncomingNodes = (nodeId) => {
    const incomingEdges = edges.value.filter((edge) => edge.target === nodeId)
    return incomingEdges
      .map((edge) => ({
        edge,
        node: nodes.value.find((node) => node.id === edge.source),
      }))
      .filter((item) => item.node)
  }

  const materializeCanvasResults = (ownerNodeId, runResult = {}) => {
    const owner = getNodeById(ownerNodeId)
    if (!owner) return []

    const attached = nodes.value.filter((node) =>
      node.data?.payload?.resultOwnerNodeId === ownerNodeId,
    )
    const removeAttached = (items) => {
      const ids = new Set(items.map((node) => node.id))
      if (!ids.size) return
      nodes.value = nodes.value.filter((node) => !ids.has(node.id))
      edges.value = edges.value.filter((edge) => !ids.has(edge.source) && !ids.has(edge.target))
    }
    const selectOwner = () => {
      nodes.value = nodes.value.map((node) => ({
        ...node,
        selected: node.id === ownerNodeId,
      }))
      selectedNodeId.value = ownerNodeId
      selectedEdgeId.value = ''
    }

    if (runResult.unavailableReason) {
      removeAttached(attached)
      nodes.value = nodes.value.map((node) => {
        if (node.id !== ownerNodeId) return node
        const payload = stripCanvasResultOwnership(node.data?.payload || {}, { clearTask: true })
        delete payload.requestMeta
        return {
          ...node,
          data: {
            ...node.data,
            status: NODE_STATUS.UNAVAILABLE,
            payload: {
              ...payload,
              url: '',
              result: null,
              parsedResults: [],
              notice: runResult.unavailableReason,
              error: '',
            },
            updatedAt: Date.now(),
          },
        }
      })
      selectOwner()
      return []
    }

    const results = Array.isArray(runResult.parsedResults) && runResult.parsedResults.length
      ? runResult.parsedResults
      : runResult.result == null
        ? []
        : [runResult.result]
    if (!results.length) return []

    const existingByIndex = new Map()
    const stale = []
    for (const sibling of attached) {
      const index = Number(sibling.data?.payload?.resultIndex)
      if (index < 1 || index >= results.length || existingByIndex.has(index)) stale.push(sibling)
      else existingByIndex.set(index, sibling)
    }
    removeAttached(stale)

    const ownerPayload = stripCanvasResultOwnership(owner.data?.payload || {}, { clearTask: true })
    delete ownerPayload.notice
    delete ownerPayload.error
    // 生成结果进 result/parsedResults；payload.prompt 必须保留用户原指令（Dock 绑定的是 prompt）
    const preservedPrompt = ownerPayload.prompt
    nodes.value = nodes.value.map((node) => node.id === ownerNodeId
      ? {
          ...node,
          data: {
            ...node.data,
            status: NODE_STATUS.SUCCESS,
            payload: {
              ...ownerPayload,
              prompt: preservedPrompt,
              resultType: runResult.resultType || ownerPayload.resultType,
              result: results[0],
              parsedResults: [results[0]],
              requestMeta: runResult.requestMeta,
              url: getCanvasResultUrl(results[0]),
              error: '',
            },
            updatedAt: Date.now(),
          },
        }
      : node)

    const ownerWidth = owner.dimensions?.width || 260
    const ownerHeight = owner.dimensions?.height || 160
    const parentNode = owner.parentNode
    const siblingIds = []
    for (let index = 1; index < results.length; index += 1) {
      const existing = existingByIndex.get(index)
      const result = results[index]
      const siblingPayload = stripCanvasResultOwnership(ownerPayload, { clearTask: true })
      delete siblingPayload.requestMeta
      delete siblingPayload.notice
      delete siblingPayload.error
      const data = {
        ...clonePlain(owner.data || {}),
        status: NODE_STATUS.SUCCESS,
        title: t('canvas.graph.resultTitle', { title: owner.data?.title || t('canvas.graph.resultFallback'), n: index + 1 }),
        payload: {
          ...siblingPayload,
          resultType: runResult.resultType || siblingPayload.resultType,
          result,
          parsedResults: [result],
          url: getCanvasResultUrl(result),
          resultOwnerNodeId: ownerNodeId,
          resultIndex: index,
          error: '',
        },
        updatedAt: Date.now(),
      }

      let sibling = existing ? getNodeById(existing.id) : null
      if (sibling) {
        nodes.value = nodes.value.map((node) => node.id === sibling.id
          ? { ...node, data }
          : node)
      } else {
        const sameSpaceNodes = () => nodes.value.filter((node) =>
          (node.parentNode || '') === (parentNode || ''),
        )
        let position = {
          x: owner.position?.x || 0,
          y: (owner.position?.y || 0) + index * (ownerHeight + 40),
        }
        const collides = (node) => {
          const width = node.dimensions?.width || 260
          const height = node.dimensions?.height || 160
          return position.x < (node.position?.x || 0) + width &&
            position.x + ownerWidth > (node.position?.x || 0) &&
            position.y < (node.position?.y || 0) + height &&
            position.y + ownerHeight > (node.position?.y || 0)
        }
        while (sameSpaceNodes().some(collides)) {
          position = { ...position, y: position.y + ownerHeight + 40 }
        }
        sibling = addNode(owner.type, position, {
          parentNode,
          extent: owner.extent,
          dimensions: owner.dimensions,
          data,
          select: false,
        })
      }
      siblingIds.push(sibling.id)
    }

    const ownerIncoming = edges.value.filter((edge) => edge.target === ownerNodeId)
    const siblingIdSet = new Set(siblingIds)
    edges.value = edges.value.filter((edge) => !siblingIdSet.has(edge.target))
    for (const siblingId of siblingIds) {
      for (const edge of ownerIncoming) {
        appendEdge({
          source: edge.source,
          target: siblingId,
          sourceHandle: edge.sourceHandle || 'right',
          targetHandle: edge.targetHandle || 'left',
        }, { source: 'system' })
      }
    }

    if (parentNode) {
      const group = getNodeById(parentNode)
      if (group) {
        const children = nodes.value.filter((node) => node.parentNode === parentNode)
        const neededWidth = Math.max(...children.map((node) =>
          (node.position?.x || 0) + (node.dimensions?.width || 260) + 40,
        ))
        const neededHeight = Math.max(...children.map((node) =>
          (node.position?.y || 0) + (node.dimensions?.height || 160) + 40,
        ))
        const currentWidth = Number.parseFloat(group.style?.width) || 0
        const currentHeight = Number.parseFloat(group.style?.height) || 0
        nodes.value = nodes.value.map((node) => node.id === parentNode
          ? {
              ...node,
              style: {
                ...node.style,
                width: `${Math.max(currentWidth, neededWidth)}px`,
                height: `${Math.max(currentHeight, neededHeight)}px`,
              },
            }
          : node)
      }
    }

    selectOwner()

    // 资产提取 / 分镜拆解成功后：拆成独立子节点
    const workflowId = normalizeWorkflowId(getNodeById(ownerNodeId)?.data?.payload?.workflow)
    if (workflowId === WORKFLOW_IDS.ASSET_EXTRACT) {
      expandAssetExtractNodes(ownerNodeId, { fit: true })
    } else if (workflowId === WORKFLOW_IDS.STORYBOARD_BREAK) {
      expandStoryboardNodes(ownerNodeId, { fit: true })
    }

    return [getNodeById(ownerNodeId), ...siblingIds.map(getNodeById)].filter(Boolean)
  }

  /**
   * 收集某资产提取 owner 下：资产文本 → 其全部形象图（含多图、结果变体、图→图衍生）。
   * 返回 Map<assetId, imageNode[]>
   */
  const collectImagesByAssetId = (ownerNodeId, assetNodesInput = null) => {
    const assetNodes = assetNodesInput || nodes.value.filter((node) => (
      node.data?.payload?.assetOwnerNodeId === ownerNodeId
      && node.data?.payload?.assetKind
    ))
    const assetIdSet = new Set(assetNodes.map((node) => node.id))
    const imagesByAssetId = new Map(assetNodes.map((asset) => [asset.id, []]))
    const imageToAsset = new Map()

    const assign = (assetId, image) => {
      if (!assetId || !image || !assetIdSet.has(assetId) || imageToAsset.has(image.id)) return false
      if (image.type !== CANVAS_NODE_TYPES.IMAGE) return false
      imagesByAssetId.get(assetId).push(image)
      imageToAsset.set(image.id, assetId)
      return true
    }

    // 1) 显式 assetSourceNodeId → 资产文本
    for (const node of nodes.value) {
      if (node.type !== CANVAS_NODE_TYPES.IMAGE) continue
      const sourceId = node.data?.payload?.assetSourceNodeId
      if (sourceId) assign(sourceId, node)
    }

    // 2) 资产文本 ↔ 图片 直连（方向不论：避免手拉线反了漏掉）
    for (const edge of edges.value) {
      if (assetIdSet.has(edge.source)) {
        const target = getNodeById(edge.target)
        if (target) assign(edge.source, target)
      }
      if (assetIdSet.has(edge.target)) {
        const source = getNodeById(edge.source)
        if (source) assign(edge.target, source)
      }
    }

    // 3) 传播：已归属图片的结果变体 / 上下游图片 / source 指向图片的节点
    let grew = true
    while (grew) {
      grew = false
      for (const node of nodes.value) {
        if (node.type !== CANVAS_NODE_TYPES.IMAGE || imageToAsset.has(node.id)) continue
        const payload = node.data?.payload || {}
        if (payload.resultOwnerNodeId && imageToAsset.has(payload.resultOwnerNodeId)) {
          if (assign(imageToAsset.get(payload.resultOwnerNodeId), node)) grew = true
          continue
        }
        if (payload.assetSourceNodeId && imageToAsset.has(payload.assetSourceNodeId)) {
          if (assign(imageToAsset.get(payload.assetSourceNodeId), node)) grew = true
        }
      }
      for (const edge of edges.value) {
        if (imageToAsset.has(edge.source)) {
          const target = getNodeById(edge.target)
          if (target && assign(imageToAsset.get(edge.source), target)) grew = true
        }
        if (imageToAsset.has(edge.target)) {
          const source = getNodeById(edge.source)
          if (source && assign(imageToAsset.get(edge.target), source)) grew = true
        }
      }
    }

    // 4) 标题兜底：未挂上的图名包含资产名（如「沈川睡衣形象」→ 沈川）
    const normTitle = (value) => String(value || '').replace(/\s+/g, '').toLowerCase()
    for (const node of nodes.value) {
      if (node.type !== CANVAS_NODE_TYPES.IMAGE || imageToAsset.has(node.id)) continue
      const imageTitle = normTitle(node.data?.title)
      if (!imageTitle) continue
      let best = null
      let bestLen = 0
      for (const asset of assetNodes) {
        const name = normTitle(asset.data?.title)
        if (!name || name.length < 2) continue
        if (imageTitle.includes(name) && name.length > bestLen) {
          best = asset.id
          bestLen = name.length
        }
      }
      if (best) assign(best, node)
    }

    for (const list of imagesByAssetId.values()) {
      list.sort((a, b) => {
        const ay = a.position?.y || 0
        const by = b.position?.y || 0
        if (ay !== by) return ay - by
        return (a.position?.x || 0) - (b.position?.x || 0)
      })
    }
    return imagesByAssetId
  }

  /**
   * 资产提取分支排布：角色 | 场景 | 道具 分列；
   * 若资产已挂图片，则在该列内做成「资产 → 图片」成对并排，下一列整体右移，避免盖住场景/道具。
   */
  const layoutAssetExtractBranch = (ownerNodeId, { fit = false } = {}) => {
    const owner = getNodeById(ownerNodeId)
    if (!owner) return []

    const kindOrder = ['character', 'scene', 'prop']
    const maxRowsPerCol = 5
    const gapFromOwner = 96
    const kindColGap = 56
    const pairGap = 72
    const rowGap = 28
    const fallbackAssetW = 260
    const fallbackAssetH = 160
    const fallbackImageW = 260
    const fallbackImageH = 200

    const assetNodes = nodes.value
      .filter((node) => (
        node.data?.payload?.assetOwnerNodeId === ownerNodeId
        && node.data?.payload?.assetKind
      ))
      .sort((a, b) => {
        const ay = a.position?.y || 0
        const by = b.position?.y || 0
        if (ay !== by) return ay - by
        return (a.position?.x || 0) - (b.position?.x || 0)
      })
    if (!assetNodes.length) return []

    // 同一资产可挂多张形象图（正装/睡衣/结果变体等），含「图→图」衍生，全部纳入
    const imagesByAssetId = collectImagesByAssetId(ownerNodeId, assetNodes)

    const grouped = new Map(kindOrder.map((kind) => [kind, []]))
    for (const node of assetNodes) {
      const kind = node.data?.payload?.assetKind || 'character'
      const list = grouped.get(kind) || grouped.get('character')
      list.push(node)
    }

    const columnSlots = []
    for (const kind of kindOrder) {
      const list = grouped.get(kind) || []
      if (!list.length) continue
      for (let start = 0; start < list.length; start += maxRowsPerCol) {
        columnSlots.push({
          kind,
          items: list.slice(start, start + maxRowsPerCol),
        })
      }
    }

    const ownerWidth = owner.dimensions?.width || fallbackAssetW
    let cursorX = (owner.position?.x || 0) + ownerWidth + gapFromOwner
    const originY = owner.position?.y || 0
    const nextPositions = new Map()
    const touchedIds = []

    for (const slot of columnSlots) {
      let colHasImage = false
      let maxAssetW = fallbackAssetW
      let maxImageW = 0
      let rowCursorY = originY

      for (const asset of slot.items) {
        const images = imagesByAssetId.get(asset.id) || []
        const assetW = asset.dimensions?.width || fallbackAssetW
        const assetH = asset.dimensions?.height || fallbackAssetH
        maxAssetW = Math.max(maxAssetW, assetW)
        let imagesStackH = 0
        for (let i = 0; i < images.length; i += 1) {
          const image = images[i]
          const imageW = image.dimensions?.width || fallbackImageW
          const imageH = image.dimensions?.height || fallbackImageH
          colHasImage = true
          maxImageW = Math.max(maxImageW, imageW)
          imagesStackH += imageH + (i > 0 ? rowGap : 0)
        }
        const rowH = Math.max(assetH, imagesStackH || 0)
        nextPositions.set(asset.id, { x: cursorX, y: rowCursorY })
        touchedIds.push(asset.id)

        let imageY = rowCursorY
        for (const image of images) {
          const imageH = image.dimensions?.height || fallbackImageH
          nextPositions.set(image.id, {
            x: cursorX + maxAssetW + pairGap,
            y: imageY,
          })
          touchedIds.push(image.id)
          imageY += imageH + rowGap
        }
        rowCursorY += rowH + rowGap
      }

      // 第二遍：用本列统一 asset 宽度对齐图片 X，避免左右参差
      if (colHasImage) {
        for (const asset of slot.items) {
          const images = imagesByAssetId.get(asset.id) || []
          const assetPos = nextPositions.get(asset.id)
          const imageX = (assetPos?.x || cursorX) + maxAssetW + pairGap
          for (const image of images) {
            const prev = nextPositions.get(image.id)
            if (!prev) continue
            nextPositions.set(image.id, { x: imageX, y: prev.y })
          }
        }
      }

      const colWidth = colHasImage ? maxAssetW + pairGap + maxImageW : maxAssetW
      cursorX += colWidth + kindColGap
    }

    nodes.value = nodes.value.map((node) => {
      const position = nextPositions.get(node.id)
      return position ? { ...node, position } : node
    })

    if (fit && touchedIds.length) {
      nextTick(() => {
        fitView({
          nodes: [ownerNodeId, ...touchedIds],
          padding: 0.22,
          duration: 240,
        })
      })
    }

    return touchedIds
  }

  /** 收集某分镜拆解节点下游应排除出主干分层的节点（镜头 / 分镜视频 / 拼接成片） */
  const collectStoryboardBranchIds = (ownerNodeId) => {
    const shotIds = new Set(
      nodes.value
        .filter((node) => (
          node.data?.payload?.shotOwnerNodeId === ownerNodeId
          && node.data?.payload?.shotKind === 'shot'
        ))
        .map((node) => node.id),
    )
    const ids = new Set(shotIds)
    const branchVideoIds = new Set()
    for (const node of nodes.value) {
      if (node.type !== CANVAS_NODE_TYPES.VIDEO) continue
      const payload = node.data?.payload || {}
      if (payload.videoKind === 'merge') continue
      if (payload.shotOwnerNodeId === ownerNodeId || shotIds.has(payload.shotSourceNodeId)) {
        ids.add(node.id)
        branchVideoIds.add(node.id)
      }
    }
    // 仅消费本分支视频的拼接节点也归入分支，避免被主干分层甩乱
    for (const node of nodes.value) {
      if (node.type !== CANVAS_NODE_TYPES.VIDEO) continue
      if (node.data?.payload?.videoKind !== 'merge') continue
      const incoming = edges.value.filter((edge) => edge.target === node.id)
      if (!incoming.length) continue
      const fromBranch = incoming.filter((edge) => branchVideoIds.has(edge.source))
      if (fromBranch.length >= 2 || (fromBranch.length && fromBranch.length === incoming.length)) {
        ids.add(node.id)
      }
    }
    return ids
  }

  const collectAssetExtractBranchIds = (ownerNodeId) => {
    const assetIds = new Set(
      nodes.value
        .filter((node) => node.data?.payload?.assetOwnerNodeId === ownerNodeId)
        .map((node) => node.id),
    )
    const ids = new Set(assetIds)
    const imagesByAssetId = collectImagesByAssetId(ownerNodeId)
    for (const list of imagesByAssetId.values()) {
      for (const image of list) ids.add(image.id)
    }
    return ids
  }

  const nodeBottomY = (node, fallbackH = 200) => (
    (node?.position?.y || 0) + (node?.dimensions?.height || fallbackH)
  )

  const branchBottomY = (nodeIds, fallbackH = 200) => {
    let bottom = Number.NEGATIVE_INFINITY
    for (const id of nodeIds) {
      const node = getNodeById(id)
      if (!node) continue
      bottom = Math.max(bottom, nodeBottomY(node, fallbackH))
    }
    return Number.isFinite(bottom) ? bottom : Number.NEGATIVE_INFINITY
  }

  const moveNodeY = (nodeId, nextY) => {
    nodes.value = nodes.value.map((node) => (
      node.id === nodeId
        ? { ...node, position: { ...node.position, y: nextY } }
        : node
    ))
  }

  /** 兼容历史/恢复图里的 snake_case workflow id */
  const normalizeWorkflowId = (value) => {
    const raw = String(value || '').trim()
    if (!raw) return ''
    if (raw === WORKFLOW_IDS.ASSET_EXTRACT || raw === 'asset_extract') return WORKFLOW_IDS.ASSET_EXTRACT
    if (raw === WORKFLOW_IDS.STORYBOARD_BREAK || raw === 'storyboard_break') return WORKFLOW_IDS.STORYBOARD_BREAK
    if (raw === WORKFLOW_IDS.SCRIPT_REWRITE || raw === 'script_rewrite') return WORKFLOW_IDS.SCRIPT_REWRITE
    if (raw === WORKFLOW_IDS.PROMPT_GEN || raw === 'prompt_gen') return WORKFLOW_IDS.PROMPT_GEN
    return raw
  }

  const isWorkflow = (node, workflowId) => (
    normalizeWorkflowId(node?.data?.payload?.workflow) === workflowId
  )

  /**
   * 自动布局：主干走分层；资产/分镜分支保持专用排布，不被压成一列。
   * 分镜分支整体下移，避开上方资产提取子树，避免重叠。
   */
  applyAutoLayout = () => {
    const extractOwnerIds = nodes.value
      .filter((node) => isWorkflow(node, WORKFLOW_IDS.ASSET_EXTRACT))
      .map((node) => node.id)
    const storyboardOwnerIds = nodes.value
      .filter((node) => isWorkflow(node, WORKFLOW_IDS.STORYBOARD_BREAK))
      .map((node) => node.id)

    const branchIds = new Set()
    for (const node of nodes.value) {
      const payload = node.data?.payload || {}
      if (payload.assetOwnerNodeId || payload.shotOwnerNodeId) {
        branchIds.add(node.id)
        continue
      }
      if (node.type === CANVAS_NODE_TYPES.IMAGE && payload.assetSourceNodeId) {
        const source = getNodeById(payload.assetSourceNodeId)
        if (source?.data?.payload?.assetOwnerNodeId) branchIds.add(node.id)
      }
      if (node.type === CANVAS_NODE_TYPES.VIDEO && payload.shotSourceNodeId) {
        const source = getNodeById(payload.shotSourceNodeId)
        if (source?.data?.payload?.shotOwnerNodeId) branchIds.add(node.id)
      }
    }
    // 资产子树（含仅靠连线挂上的额外形象图）整支排除出主干分层
    for (const ownerId of extractOwnerIds) {
      for (const id of collectAssetExtractBranchIds(ownerId)) branchIds.add(id)
    }
    for (const ownerId of storyboardOwnerIds) {
      for (const id of collectStoryboardBranchIds(ownerId)) branchIds.add(id)
    }

    const layoutNodes = nodes.value.filter((node) => !branchIds.has(node.id))
    const layoutNodeIds = new Set(layoutNodes.map((node) => node.id))
    const layoutEdges = edges.value.filter((edge) => (
      layoutNodeIds.has(edge.source) && layoutNodeIds.has(edge.target)
    ))

    const positions = computeLayeredLayout(layoutNodes, layoutEdges)
    const hasLayered = Object.keys(positions).length > 0
    if (hasLayered) {
      nodes.value = nodes.value.map((node) => positions[node.id]
        ? { ...node, position: positions[node.id] }
        : node)
    }

    const branchClearance = 160
    let occupiedBottom = Number.NEGATIVE_INFINITY
    let laidBranches = 0

    for (const ownerId of extractOwnerIds) {
      const touched = layoutAssetExtractBranch(ownerId, { fit: false })
      if (touched.length) laidBranches += 1
      const ids = collectAssetExtractBranchIds(ownerId)
      ids.add(ownerId)
      occupiedBottom = Math.max(occupiedBottom, branchBottomY([...ids, ...touched], 200))
    }

    // 分镜拆解整体下移到资产区下方，再排布镜头/视频
    const orderedStoryboardOwners = [...storyboardOwnerIds].sort((a, b) => {
      const ay = getNodeById(a)?.position?.y || 0
      const by = getNodeById(b)?.position?.y || 0
      return ay - by
    })

    for (const ownerId of orderedStoryboardOwners) {
      const owner = getNodeById(ownerId)
      if (!owner) continue
      const minY = Number.isFinite(occupiedBottom)
        ? occupiedBottom + branchClearance
        : Number.NEGATIVE_INFINITY
      if (Number.isFinite(minY) && (owner.position?.y || 0) < minY) {
        moveNodeY(ownerId, minY)
      }
      const touched = layoutStoryboardBranch(ownerId, { fit: false })
      if (touched.length) laidBranches += 1
      const ids = collectStoryboardBranchIds(ownerId)
      ids.add(ownerId)
      occupiedBottom = Math.max(occupiedBottom, branchBottomY([...ids, ...touched], 220))
    }

    return hasLayered || laidBranches > 0
  }

  /**
   * 将资产提取节点的 Markdown 结果拆成右侧独立文本节点，并连线。
   * 重复执行会先清掉此前由本节点展开的资产子节点，再重建。
   */
  const expandAssetExtractNodes = (ownerNodeId, { fit = false } = {}) => {
    const owner = getNodeById(ownerNodeId)
    if (!owner) return []
    if (!isWorkflow(owner, WORKFLOW_IDS.ASSET_EXTRACT)) return []

    const sourceText = (() => {
      const payload = owner.data?.payload || {}
      const value = payload.parsedResults?.[0] ?? payload.result ?? ''
      return typeof value === 'string' ? value : ''
    })()
    const assets = parseAssetExtractMarkdown(sourceText)
    if (!assets.length) return []

    // 清掉旧展开产物（含由其拉出的图片节点）
    const staleAssetIds = new Set(
      nodes.value
        .filter((node) => node.data?.payload?.assetOwnerNodeId === ownerNodeId)
        .map((node) => node.id),
    )
    const staleImageIds = new Set(
      nodes.value
        .filter((node) => (
          node.type === CANVAS_NODE_TYPES.IMAGE
          && staleAssetIds.has(node.data?.payload?.assetSourceNodeId)
        ))
        .map((node) => node.id),
    )
    const staleIds = new Set([...staleAssetIds, ...staleImageIds])
    if (staleIds.size) {
      nodes.value = nodes.value.filter((node) => !staleIds.has(node.id))
      edges.value = edges.value.filter((edge) => !staleIds.has(edge.source) && !staleIds.has(edge.target))
    }

    const parentNode = owner.parentNode
    const createdIds = []
    const seedX = (owner.position?.x || 0) + (owner.dimensions?.width || 260) + 96
    const seedY = owner.position?.y || 0

    assets.forEach((asset, index) => {
      const accent = getAssetKindAccent(asset.kind)
      const defaults = getNodeDefaults(CANVAS_NODE_TYPES.TEXT)
      const data = {
        ...defaults,
        title: asset.name,
        status: NODE_STATUS.SUCCESS,
        payload: {
          ...defaults.payload,
          prompt: '',
          resultType: 'text',
          result: asset.markdown,
          parsedResults: [asset.markdown],
          assetKind: asset.kind,
          assetKey: asset.key,
          assetOwnerNodeId: ownerNodeId,
          assetAccent: accent,
          error: '',
        },
        updatedAt: Date.now(),
      }

      const node = addNode(CANVAS_NODE_TYPES.TEXT, {
        x: seedX,
        y: seedY + index * 8,
      }, {
        parentNode,
        extent: owner.extent,
        data,
        select: false,
      })
      appendEdge({
        source: ownerNodeId,
        target: node.id,
        sourceHandle: 'right',
        targetHandle: 'left',
      }, { source: 'system' })
      createdIds.push(node.id)
    })

    nodes.value = nodes.value.map((node) => {
      if (node.id !== ownerNodeId) return node
      return {
        ...node,
        data: {
          ...node.data,
          payload: {
            ...(node.data?.payload || {}),
            assetsExpandedAt: Date.now(),
            assetsExpandedCount: createdIds.length,
          },
          updatedAt: Date.now(),
        },
      }
    })

    layoutAssetExtractBranch(ownerNodeId, { fit })
    return createdIds.map((id) => getNodeById(id)).filter(Boolean)
  }

  /**
   * 为资产节点批量创建下游图片节点（接线 + 写入类型提示词）。
   * 已存在「由该资产拉出的图片子节点」时默认跳过，避免重复堆叠。
   * 创建后按「分列成对」重排，避免图片盖住下一列资产。
   */
  const batchCreateAssetImageNodes = ({
    assetNodeIds = [],
    styleValue = '',
    stylePrompt = '',
    customStyle = '',
    modelName = '',
    skipExisting = true,
    fit = true,
  } = {}) => {
    const idList = [...new Set(assetNodeIds)].filter(Boolean)
    const created = []
    const skipped = []
    const ownerIds = new Set()

    for (const assetId of idList) {
      const asset = getNodeById(assetId)
      if (!asset?.data?.payload?.assetKind) {
        skipped.push({ id: assetId, reason: 'not-asset' })
        continue
      }

      if (skipExisting) {
        const existing = edges.value.some((edge) => {
          if (edge.source !== assetId) return false
          const target = getNodeById(edge.target)
          return target?.type === CANVAS_NODE_TYPES.IMAGE
            && target?.data?.payload?.assetSourceNodeId === assetId
        })
        if (existing) {
          skipped.push({ id: assetId, reason: 'exists' })
          continue
        }
      }

      const payload = asset.data?.payload || {}
      const markdown = typeof payload.parsedResults?.[0] === 'string'
        ? payload.parsedResults[0]
        : (typeof payload.result === 'string' ? payload.result : '')
      const prompt = buildAssetImagePrompt({
        kind: payload.assetKind,
        name: asset.data?.title || '',
        markdown,
        stylePrompt,
        customStyle,
      })

      if (payload.assetOwnerNodeId) ownerIds.add(payload.assetOwnerNodeId)

      const defaults = getNodeDefaults(CANVAS_NODE_TYPES.IMAGE)
      // 先落到资产旁，随后统一 layout，避免创建瞬间叠在下一列上
      const imageNode = addNode(CANVAS_NODE_TYPES.IMAGE, {
        x: (asset.position?.x || 0) + (asset.dimensions?.width || 260) + 72,
        y: asset.position?.y || 0,
      }, {
        parentNode: asset.parentNode,
        extent: asset.extent,
        select: false,
        data: {
          ...defaults,
          title: uniqueNodeTitle(
            nodes.value,
            t('canvas.assets.imageTitle', { name: asset.data?.title || t('canvas.nodeTypes.image') }),
          ),
          status: NODE_STATUS.IDLE,
          payload: {
            ...defaults.payload,
            prompt,
            modelName: modelName || '',
            endpointIndex: 0,
            params: {},
            assetSourceNodeId: assetId,
            assetKind: payload.assetKind,
            styleValue: styleValue || '',
            error: '',
          },
          updatedAt: Date.now(),
        },
      })

      appendEdge({
        source: assetId,
        target: imageNode.id,
        sourceHandle: 'right',
        targetHandle: 'left',
      }, { source: 'system' })
      created.push(imageNode)
    }

    // 按提取节点重排：角色列变成「角色+图」，场景/道具列整体右移
    const owners = ownerIds.size
      ? [...ownerIds]
      : idList
        .map((id) => getNodeById(id)?.data?.payload?.assetOwnerNodeId)
        .filter(Boolean)
    const uniqueOwners = [...new Set(owners)]
    for (const ownerId of uniqueOwners) {
      layoutAssetExtractBranch(ownerId, { fit: false })
    }

    if (fit && (created.length || uniqueOwners.length)) {
      nextTick(() => {
        const focusIds = [
          ...uniqueOwners,
          ...idList,
          ...created.map((node) => node.id),
        ]
        fitView({
          nodes: [...new Set(focusIds)],
          padding: 0.22,
          duration: 240,
        })
      })
    }

    return { created, skipped }
  }

  /**
   * 分镜分支排布（对齐资产提取的分列思路）：
   * - 镜头按镜号均分到最多 3 列，列内自上而下
   * - 每行：镜头 → 该镜视频（可多个横向）
   * - 拼接成片放在分镜列正下方居中
   */
  const layoutStoryboardBranch = (ownerNodeId, { fit = false } = {}) => {
    const owner = getNodeById(ownerNodeId)
    if (!owner) return []

    const gapFromOwner = 96
    const pairGap = 72
    const kindColGap = 64
    const rowGap = 40
    const mergeGap = 96
    const columnCountMax = 3
    const fallbackShotW = 260
    const fallbackShotH = 200
    const fallbackVideoW = 260
    const fallbackVideoH = 220

    const nodeSize = (node, fw, fh) => ({
      w: node?.dimensions?.width || fw,
      h: node?.dimensions?.height || fh,
    })

    const shotNodes = nodes.value
      .filter((node) => (
        node.data?.payload?.shotOwnerNodeId === ownerNodeId
        && node.data?.payload?.shotKind === 'shot'
      ))
      .sort((a, b) => {
        const an = Number(a.data?.payload?.shotNumber || 0)
        const bn = Number(b.data?.payload?.shotNumber || 0)
        if (an !== bn) return an - bn
        return (a.position?.y || 0) - (b.position?.y || 0)
      })
    if (!shotNodes.length) return []

    const shotIdSet = new Set(shotNodes.map((node) => node.id))

    const videosByShotId = new Map(shotNodes.map((shot) => [shot.id, []]))
    const branchVideoIds = new Set()
    const claimedVideoIds = new Set()

    const pushVideo = (shotId, video) => {
      if (!shotId || !video || claimedVideoIds.has(video.id)) return
      if (video.data?.payload?.videoKind === 'merge') return
      const list = videosByShotId.get(shotId)
      if (!list) return
      list.push(video)
      claimedVideoIds.add(video.id)
      branchVideoIds.add(video.id)
    }

    for (const node of nodes.value) {
      if (node.type !== CANVAS_NODE_TYPES.VIDEO) continue
      if (node.data?.payload?.videoKind === 'merge') continue
      const payload = node.data?.payload || {}
      if (shotIdSet.has(payload.shotSourceNodeId)) {
        pushVideo(payload.shotSourceNodeId, node)
        continue
      }
      if (payload.shotOwnerNodeId === ownerNodeId && payload.shotSourceNodeId) {
        pushVideo(payload.shotSourceNodeId, node)
      }
    }

    for (const edge of edges.value) {
      if (!shotIdSet.has(edge.source)) continue
      const target = getNodeById(edge.target)
      if (target?.type === CANVAS_NODE_TYPES.VIDEO) pushVideo(edge.source, target)
    }

    for (const list of videosByShotId.values()) {
      list.sort((a, b) => {
        const ax = a.position?.x || 0
        const bx = b.position?.x || 0
        if (ax !== bx) return ax - bx
        return String(a.id).localeCompare(String(b.id))
      })
    }

    const mergeNodes = nodes.value.filter((node) => {
      if (node.type !== CANVAS_NODE_TYPES.VIDEO) return false
      if (node.data?.payload?.videoKind !== 'merge') return false
      const incoming = edges.value.filter((edge) => edge.target === node.id)
      if (!incoming.length) return false
      const fromBranch = incoming.filter((edge) => branchVideoIds.has(edge.source))
      return fromBranch.length >= 2 || (fromBranch.length > 0 && fromBranch.length === incoming.length)
    }).sort((a, b) => (a.position?.y || 0) - (b.position?.y || 0))

    // 均分到最多 3 列（镜号顺序：先填满一列再下一列）
    const columnCount = Math.min(columnCountMax, shotNodes.length)
    const rowsPerCol = Math.ceil(shotNodes.length / columnCount)
    const columns = []
    for (let c = 0; c < columnCount; c += 1) {
      columns.push(shotNodes.slice(c * rowsPerCol, (c + 1) * rowsPerCol))
    }

    const ownerWidth = nodeSize(owner, fallbackShotW, fallbackShotH).w
    const shotsOriginX = (owner.position?.x || 0) + ownerWidth + gapFromOwner
    let cursorX = shotsOriginX
    const originY = owner.position?.y || 0
    const nextPositions = new Map()
    const touchedIds = []
    let blockLeft = shotsOriginX
    let blockRight = shotsOriginX
    let blockBottom = originY

    for (const colShots of columns) {
      if (!colShots.length) continue

      let maxShotW = fallbackShotW
      let maxVideosW = 0
      for (const shot of colShots) {
        maxShotW = Math.max(maxShotW, nodeSize(shot, fallbackShotW, fallbackShotH).w)
        const videos = videosByShotId.get(shot.id) || []
        let videosW = 0
        for (let i = 0; i < videos.length; i += 1) {
          videosW += nodeSize(videos[i], fallbackVideoW, fallbackVideoH).w
          if (i > 0) videosW += pairGap
        }
        maxVideosW = Math.max(maxVideosW, videosW)
      }

      let rowCursorY = originY
      for (const shot of colShots) {
        const videos = videosByShotId.get(shot.id) || []
        const shotSize = nodeSize(shot, fallbackShotW, fallbackShotH)
        let rowH = shotSize.h
        for (const video of videos) {
          rowH = Math.max(rowH, nodeSize(video, fallbackVideoW, fallbackVideoH).h)
        }

        nextPositions.set(shot.id, { x: cursorX, y: rowCursorY })
        touchedIds.push(shot.id)

        let videoX = cursorX + maxShotW + pairGap
        for (const video of videos) {
          const size = nodeSize(video, fallbackVideoW, fallbackVideoH)
          nextPositions.set(video.id, { x: videoX, y: rowCursorY })
          touchedIds.push(video.id)
          videoX += size.w + pairGap
        }

        blockBottom = Math.max(blockBottom, rowCursorY + rowH)
        rowCursorY += rowH + rowGap
      }

      const colWidth = maxVideosW > 0
        ? maxShotW + pairGap + maxVideosW
        : maxShotW
      blockLeft = Math.min(blockLeft, cursorX)
      blockRight = Math.max(blockRight, cursorX + colWidth)
      cursorX += colWidth + kindColGap
    }

    // 拼接节点：分镜列包围盒正下方水平居中
    if (mergeNodes.length) {
      const mergeHeights = mergeNodes.map((node) => nodeSize(node, fallbackVideoW, fallbackVideoH).h)
      const mergeWidths = mergeNodes.map((node) => nodeSize(node, fallbackVideoW, fallbackVideoH).w)
      const maxMergeW = Math.max(fallbackVideoW, ...mergeWidths)
      const blockMidX = (blockLeft + blockRight) / 2
      let mergeY = blockBottom + mergeGap
      for (let i = 0; i < mergeNodes.length; i += 1) {
        const node = mergeNodes[i]
        const w = mergeWidths[i] || maxMergeW
        nextPositions.set(node.id, {
          x: blockMidX - w / 2,
          y: mergeY,
        })
        touchedIds.push(node.id)
        mergeY += mergeHeights[i] + rowGap
      }
    }

    nodes.value = nodes.value.map((node) => {
      const position = nextPositions.get(node.id)
      return position ? { ...node, position } : node
    })

    if (fit && touchedIds.length) {
      nextTick(() => {
        fitView({
          nodes: [ownerNodeId, ...touchedIds],
          padding: 0.22,
          duration: 240,
        })
      })
    }

    return touchedIds
  }

  /**
   * 将分镜拆解 Markdown 拆成纵向镜头文本节点。
   */
  const expandStoryboardNodes = (ownerNodeId, { fit = false } = {}) => {
    const owner = getNodeById(ownerNodeId)
    if (!owner) return []
    if (!isWorkflow(owner, WORKFLOW_IDS.STORYBOARD_BREAK)) return []

    const sourceText = (() => {
      const payload = owner.data?.payload || {}
      const value = payload.parsedResults?.[0] ?? payload.result ?? ''
      return typeof value === 'string' ? value : ''
    })()
    const shots = parseStoryboardBreakMarkdown(sourceText)
    if (!shots.length) return []

    const staleShotIds = new Set(
      nodes.value
        .filter((node) => node.data?.payload?.shotOwnerNodeId === ownerNodeId)
        .map((node) => node.id),
    )
    const staleVideoIds = new Set(
      nodes.value
        .filter((node) => (
          node.type === CANVAS_NODE_TYPES.VIDEO
          && staleShotIds.has(node.data?.payload?.shotSourceNodeId)
        ))
        .map((node) => node.id),
    )
    const staleIds = new Set([...staleShotIds, ...staleVideoIds])
    if (staleIds.size) {
      nodes.value = nodes.value.filter((node) => !staleIds.has(node.id))
      edges.value = edges.value.filter((edge) => !staleIds.has(edge.source) && !staleIds.has(edge.target))
    }

    const parentNode = owner.parentNode
    const createdIds = []
    const seedX = (owner.position?.x || 0) + (owner.dimensions?.width || 260) + 96
    const seedY = owner.position?.y || 0
    const accent = getShotAccent()

    shots.forEach((shot, index) => {
      const defaults = getNodeDefaults(CANVAS_NODE_TYPES.TEXT)
      const title = `镜${shot.shotNumber} · ${shot.title}`
      const data = {
        ...defaults,
        title,
        status: NODE_STATUS.SUCCESS,
        payload: {
          ...defaults.payload,
          prompt: '',
          resultType: 'text',
          result: shot.markdown,
          parsedResults: [shot.markdown],
          shotKind: 'shot',
          shotNumber: shot.shotNumber,
          shotKey: shot.key,
          shotOwnerNodeId: ownerNodeId,
          shotDuration: shot.duration,
          shotCamera: shot.camera,
          shotLocation: shot.location,
          shotCast: shot.cast,
          shotScene: shot.scene,
          shotDescription: shot.description,
          videoPrompt: shot.videoPrompt || buildShotVideoPrompt(shot),
          shotAccent: accent,
          error: '',
        },
        updatedAt: Date.now(),
      }

      const node = addNode(CANVAS_NODE_TYPES.TEXT, {
        x: seedX,
        y: seedY + index * 8,
      }, {
        parentNode,
        extent: owner.extent,
        data,
        select: false,
      })
      appendEdge({
        source: ownerNodeId,
        target: node.id,
        sourceHandle: 'right',
        targetHandle: 'left',
      }, { source: 'system' })
      createdIds.push(node.id)
    })

    // 按出场/场景/道具名，把已有资产（优先形象图）挂到镜头上
    for (const shotId of createdIds) {
      wireAssetsToShotNode(shotId)
    }

    nodes.value = nodes.value.map((node) => {
      if (node.id !== ownerNodeId) return node
      return {
        ...node,
        data: {
          ...node.data,
          payload: {
            ...(node.data?.payload || {}),
            shotsExpandedAt: Date.now(),
            shotsExpandedCount: createdIds.length,
          },
          updatedAt: Date.now(),
        },
      }
    })

    layoutStoryboardBranch(ownerNodeId, { fit })
    return createdIds.map((id) => getNodeById(id)).filter(Boolean)
  }

  function normalizeAssetTitle(value) {
    return String(value || '')
      .replace(/\s+/g, '')
      .replace(/(形象|参考图|设定图)$/g, '')
      .toLowerCase()
  }

  function titlesLooselyMatch(a, b) {
    const left = normalizeAssetTitle(a)
    const right = normalizeAssetTitle(b)
    if (!left || !right) return false
    return left === right || left.includes(right) || right.includes(left)
  }

  function collectShotRefNames(payload = {}) {
    const names = [
      ...(Array.isArray(payload.shotCast) ? payload.shotCast : []),
      payload.shotScene,
    ]
    const blob = [
      payload.videoPrompt,
      payload.shotDescription,
      typeof payload.result === 'string' ? payload.result : '',
      Array.isArray(payload.parsedResults) ? payload.parsedResults[0] : '',
    ].map((part) => String(part || '')).join('\n')
    for (const match of blob.matchAll(/@([^\s@,，、；;:：]+)/g)) {
      names.push(match[1])
    }
    return [...new Set(names.map((name) => String(name || '').trim()).filter(Boolean))]
  }

  function findAssetNodesByNames(names = [], { kinds = null } = {}) {
    const wanted = [...new Set((names || []).map(normalizeAssetTitle).filter(Boolean))]
    if (!wanted.length) return []
    const kindSet = kinds ? new Set(kinds) : null
    const matched = []
    for (const node of nodes.value) {
      const payload = node.data?.payload || {}
      const kind = payload.assetKind || getNodeById(payload.assetSourceNodeId)?.data?.payload?.assetKind
      if (!kind) continue
      if (kindSet && !kindSet.has(kind)) continue
      const title = node.data?.title || ''
      const sourceTitle = getNodeById(payload.assetSourceNodeId)?.data?.title || ''
      if (wanted.some((name) => (
        titlesLooselyMatch(title, name)
        || titlesLooselyMatch(sourceTitle, name)
      ))) {
        matched.push(node)
      }
    }
    return matched
  }

  function findAssetImageNodesByNames(names = []) {
    return findAssetNodesByNames(names).filter((node) => node.type === CANVAS_NODE_TYPES.IMAGE)
  }

  /** 镜头节点挂上匹配的人物/场景/道具（有形象图则挂图，否则挂资产文本） */
  function wireAssetsToShotNode(shotNodeId) {
    const shot = getNodeById(shotNodeId)
    if (!shot || shot.data?.payload?.shotKind !== 'shot') return 0
    const payload = shot.data?.payload || {}
    const refNames = collectShotRefNames(payload)
    if (!refNames.length) return 0

    const candidates = findAssetNodesByNames(refNames)
    // 道具：名字出现在镜头正文里也挂上（格式未必单独写道具字段）
    const propAssets = nodes.value.filter((node) => {
      const kind = node.data?.payload?.assetKind
        || getNodeById(node.data?.payload?.assetSourceNodeId)?.data?.payload?.assetKind
      if (kind !== 'prop') return false
      const title = normalizeAssetTitle(node.data?.title || '')
      const sourceTitle = normalizeAssetTitle(
        getNodeById(node.data?.payload?.assetSourceNodeId)?.data?.title || '',
      )
      if (!title && !sourceTitle) return false
      const blob = normalizeAssetTitle(collectShotRefNames(payload).join('')
        + String(payload.videoPrompt || '')
        + String(payload.shotDescription || '')
        + String(payload.result || ''))
      return (title && blob.includes(title)) || (sourceTitle && blob.includes(sourceTitle))
    })

    const byAssetKey = new Map()
    for (const node of [...candidates, ...propAssets]) {
      const payloadNode = node.data?.payload || {}
      const assetKey = payloadNode.assetSourceNodeId || (
        payloadNode.assetKind ? node.id : ''
      )
      if (!assetKey) continue
      const prev = byAssetKey.get(assetKey)
      // 同一资产优先形象图
      if (!prev || (prev.type !== CANVAS_NODE_TYPES.IMAGE && node.type === CANVAS_NODE_TYPES.IMAGE)) {
        byAssetKey.set(assetKey, node)
      }
    }

    let linked = 0
    for (const source of byAssetKey.values()) {
      if (!isConnectionAllowed(source.type, shot.type)) continue
      const already = edges.value.some((edge) => edge.source === source.id && edge.target === shotNodeId)
      if (already) continue
      appendEdge({
        source: source.id,
        target: shotNodeId,
        sourceHandle: 'right',
        targetHandle: 'left',
      }, { source: 'system' })
      linked += 1
    }
    return linked
  }

  /**
   * 为镜头节点批量创建下游视频节点，并按出场/场景挂上资产形象参考图。
   */
  const batchCreateShotVideoNodes = ({
    shotNodeIds = [],
    modelName = '',
    skipExisting = true,
    fit = true,
  } = {}) => {
    const idList = [...new Set(shotNodeIds)].filter(Boolean)
    const created = []
    const skipped = []
    const ownerIds = new Set()

    for (const shotId of idList) {
      const shot = getNodeById(shotId)
      const payload = shot?.data?.payload || {}
      if (payload.shotKind !== 'shot') {
        skipped.push({ id: shotId, reason: 'not-shot' })
        continue
      }

      if (skipExisting) {
        const existing = edges.value.some((edge) => {
          if (edge.source !== shotId) return false
          const target = getNodeById(edge.target)
          return target?.type === CANVAS_NODE_TYPES.VIDEO
            && target?.data?.payload?.shotSourceNodeId === shotId
        })
        if (existing) {
          skipped.push({ id: shotId, reason: 'exists' })
          continue
        }
      }

      if (payload.shotOwnerNodeId) ownerIds.add(payload.shotOwnerNodeId)

      const prompt = buildShotVideoPrompt({
        shotNumber: payload.shotNumber,
        title: shot.data?.title || '',
        duration: payload.shotDuration,
        camera: payload.shotCamera,
        location: payload.shotLocation,
        cast: payload.shotCast || [],
        scene: payload.shotScene || '',
        description: payload.shotDescription || '',
        videoPrompt: payload.videoPrompt || '',
      })

      const defaults = getNodeDefaults(CANVAS_NODE_TYPES.VIDEO)
      const videoNode = addNode(CANVAS_NODE_TYPES.VIDEO, {
        x: (shot.position?.x || 0) + (shot.dimensions?.width || 260) + 72,
        y: shot.position?.y || 0,
      }, {
        parentNode: shot.parentNode,
        extent: shot.extent,
        select: false,
        data: {
          ...defaults,
          title: uniqueNodeTitle(
            nodes.value,
            t('canvas.storyboard.videoTitle', {
              name: shot.data?.title || `镜${payload.shotNumber || ''}`,
            }),
          ),
          status: NODE_STATUS.IDLE,
          payload: {
            ...defaults.payload,
            prompt,
            modelName: modelName || '',
            endpointIndex: 0,
            params: {
              ...(defaults.payload?.params || {}),
              ...(payload.shotDuration
                ? { duration: Number(payload.shotDuration) || payload.shotDuration }
                : {}),
            },
            shotSourceNodeId: shotId,
            shotNumber: payload.shotNumber,
            shotOwnerNodeId: payload.shotOwnerNodeId || '',
            error: '',
          },
          updatedAt: Date.now(),
        },
      })

      appendEdge({
        source: shotId,
        target: videoNode.id,
        sourceHandle: 'right',
        targetHandle: 'left',
      }, { source: 'system' })

      // 参考图：按出场角色 + 场景名匹配画布上已有资产形象
      const refNames = [
        ...(Array.isArray(payload.shotCast) ? payload.shotCast : []),
        payload.shotScene,
      ].filter(Boolean)
      const refImages = findAssetImageNodesByNames(refNames)
      for (const image of refImages) {
        const already = edges.value.some((edge) => edge.source === image.id && edge.target === videoNode.id)
        if (already) continue
        appendEdge({
          source: image.id,
          target: videoNode.id,
          sourceHandle: 'right',
          targetHandle: 'left',
        }, { source: 'system' })
      }

      created.push(videoNode)
    }

    const owners = ownerIds.size
      ? [...ownerIds]
      : idList
        .map((id) => getNodeById(id)?.data?.payload?.shotOwnerNodeId)
        .filter(Boolean)
    const uniqueOwners = [...new Set(owners)]
    for (const ownerId of uniqueOwners) {
      layoutStoryboardBranch(ownerId, { fit: false })
    }

    if (fit && (created.length || uniqueOwners.length)) {
      nextTick(() => {
        const focusIds = [
          ...uniqueOwners,
          ...idList,
          ...created.map((node) => node.id),
        ]
        fitView({
          nodes: [...new Set(focusIds)],
          padding: 0.22,
          duration: 240,
        })
      })
    }

    return { created, skipped }
  }

  const fitCanvas = () => {
    return fitView({ padding: 0.2, duration: 220 })
  }

  const fitSelected = () => {
    const nodeIds = selectedNodeIds.value
    if (!nodeIds.length && selectedNodeId.value) nodeIds.push(selectedNodeId.value)
    if (!nodeIds.length) return fitCanvas()
    return fitView({ nodes: [...new Set(nodeIds)], padding: 0.28, duration: 220 })
  }

  return {
    project,
    nodes,
    edges,
    selectedNodeId,
    selectedEdgeId,
    selectedNode,
    selectedNodes,
    selectedNodeIds,
    hasSelection,
    setGraph,
    toGraph,
    getNodeById,
    addNode,
    updateNodeData,
    updateNodePayload,
    updateNodeStatus,
    detachResultOwnership,
    selectNode,
    selectEdge,
    clearSelection,
    selectAllNodes,
    deleteSelected: deleteSelectedGraphItems,
    deleteSelectedGraphItems,
    collectDownstreamNodeIds,
    deleteNodeById,
    deleteEdgeById,
    groupSelectedNodes,
    ungroupNode,
    layoutGroup,
    applyAutoLayout,
    duplicateSelected,
    copySelected,
    pasteCopied,
    clearCanvas,
    isValidConnection,
    expandGroupConnection,
    onConnect,
    appendEdge,
    addConnectedNode,
    getIncomingNodes,
    materializeCanvasResults,
    expandAssetExtractNodes,
    batchCreateAssetImageNodes,
    expandStoryboardNodes,
    layoutStoryboardBranch,
    batchCreateShotVideoNodes,
    fitCanvas,
    fitSelected,
  }
}
