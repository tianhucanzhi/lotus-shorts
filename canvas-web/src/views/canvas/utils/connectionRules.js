import { i18n } from '@/locales'
import { CANVAS_NODE_TYPES, NODE_LIBRARY, getCanvasNodeTypeLabel } from '../constants/nodeTypes.js'
import { WORKFLOW_PRESET_LIST } from '../constants/workflowPresets.js'

const NODE_TYPE_DESC_KEYS = {
  [CANVAS_NODE_TYPES.TEXT]: 'canvas.nodeTypes.textDesc',
  [CANVAS_NODE_TYPES.IMAGE]: 'canvas.nodeTypes.imageDesc',
  [CANVAS_NODE_TYPES.VIDEO]: 'canvas.nodeTypes.videoDesc',
  [CANVAS_NODE_TYPES.GROUP]: 'canvas.nodeTypes.groupDesc',
}

export const CONNECTION_RULES = {
  [CANVAS_NODE_TYPES.TEXT]: [
    CANVAS_NODE_TYPES.TEXT,
    CANVAS_NODE_TYPES.IMAGE,
    CANVAS_NODE_TYPES.VIDEO,
  ],
  // 图片可连到文本：分镜镜头节点按出场/场景挂资产形象参考
  [CANVAS_NODE_TYPES.IMAGE]: [
    CANVAS_NODE_TYPES.TEXT,
    CANVAS_NODE_TYPES.IMAGE,
    CANVAS_NODE_TYPES.VIDEO,
  ],
  [CANVAS_NODE_TYPES.VIDEO]: [CANVAS_NODE_TYPES.VIDEO],
}

export const isConnectionAllowed = (sourceType, targetType) => {
  if (!sourceType || !targetType) return false
  return (CONNECTION_RULES[sourceType] || []).includes(targetType)
}

export const getCanvasQuickAddAnchorPoint = (handleRect, side = 'right') => ({
  x: side === 'left' ? handleRect.left : handleRect.right,
  y: handleRect.top + handleRect.height / 2,
})

export const getConnectableNodeTypes = (sourceType, side = 'right') => {
  if (!sourceType) return Object.keys(CONNECTION_RULES)

  if (side === 'right') {
    return [...(CONNECTION_RULES[sourceType] || [])]
  }

  return Object.keys(CONNECTION_RULES).filter((producerType) =>
    (CONNECTION_RULES[producerType] || []).includes(sourceType),
  )
}

export const getCanvasNodeMeta = (type) => {
  const item = NODE_LIBRARY.find((entry) => entry.type === type)
  if (!item) {
    return {
      kind: 'node',
      type,
      label: getCanvasNodeTypeLabel(type),
      icon: 'tabler:circle',
      description: '',
    }
  }
  return {
    kind: 'node',
    ...item,
    label: getCanvasNodeTypeLabel(type),
    description: NODE_TYPE_DESC_KEYS[type] ? i18n.global.t(NODE_TYPE_DESC_KEYS[type]) : '',
  }
}

/**
 * 连线落点菜单：短剧流水线预设 + 通用文本/图片/视频
 * 仅当本次可选类型包含 textNode 时展示流水线（它们底层都是文本节点）
 */
export const getConnectableMenuItems = (sourceType, side = 'right') => {
  const types = getConnectableNodeTypes(sourceType, side)
  const items = []
  const textAllowed = types.includes(CANVAS_NODE_TYPES.TEXT)

  if (textAllowed) {
    items.push({
      kind: 'section',
      id: 'pipeline',
      label: i18n.global.t('canvas.dropMenu.sectionPipeline'),
    })
    for (const preset of WORKFLOW_PRESET_LIST) {
      items.push({
        kind: 'workflow',
        id: `workflow:${preset.id}`,
        type: preset.baseType,
        workflow: preset.id,
        icon: preset.icon,
        accent: preset.accent,
        label: i18n.global.t(preset.labelKey),
        description: i18n.global.t(preset.descKey),
      })
    }
    items.push({
      kind: 'section',
      id: 'general',
      label: i18n.global.t('canvas.dropMenu.sectionGeneral'),
    })
  }

  for (const type of types) {
    items.push(getCanvasNodeMeta(type))
  }
  return items
}
