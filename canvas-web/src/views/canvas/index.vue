<template>
  <div id="canvas-tour-root" class="ai-canvas-page">
    <section
      class="canvas-workspace"
      :class="{ 'is-select-armed': selectArmed }"
      @pointerdown.capture="handleSelectionAreaPointerDown"
      @click.capture="handleWorkspaceClickCapture"
      @drop="handlePaneDrop"
      @dragover.prevent
    >
      <CanvasToolbar
        :project-id="projectId"
        :project-name="project?.name || $t('canvas.project.defaultName')"
        :project-options="projectOptions"
        :text-model-options="textModelOptions"
        :image-model-options="imageModelOptions"
        :video-model-options="videoModelOptions"
        :text-model="defaultModels.text"
        :image-model="defaultModels.image"
        :video-model="defaultModels.video"
        :global-params="globalGenerationDefaults"
        :save-state="saveState"
        :storage-error="storageError"
        :controls-locked="taskPersistenceLocked"
        :can-undo="canvasHistory.canUndo.value"
        :can-redo="canvasHistory.canRedo.value"
        :agent-connected="agentConnected"
        @select-project="handleProjectSelect"
        @create-project="handleCreateProject"
        @select-text-model="(v) => handleDefaultModelSelect('1', v)"
        @select-image-model="(v) => handleDefaultModelSelect('2', v)"
        @select-video-model="(v) => handleDefaultModelSelect('3', v)"
        @update-global-params="handleGlobalGenerationDefaultsUpdate"
        @open-settings="router.push('/settings')"
        @auto-layout="handleAutoLayout"
        @fit-canvas="fitCanvas"
        @open-agent-guide="agentGuideVisible = true"
        @open-tour="replayCanvasSampleTour"
        @undo="performUndo"
        @redo="performRedo"
        @rename-project="handleRenameProject"
        @delete-project="requestDeleteProject"
        @export-project="handleExportProject"
        @import-project="handleImportProject"
      />

      <ApiKeyManager
        v-model:show="showApiKeyManager"
        :keys="storedApiKeys"
        @save="handleApiKeySave"
        @delete="handleApiKeyDelete"
      />

      <div v-if="!nodes.length" class="empty-canvas-hint">
        <span class="empty-hint-icon"><SvgIcon icon="tabler:layout-dashboard" width="22" height="22" /></span>
        <strong>{{ $t('canvas.emptyHint.title') }}</strong>
        <span>{{ $t('canvas.emptyHint.desc') }}</span>
        <span class="empty-hint-keys">
          <span class="hint-key"><kbd>{{ $t('canvas.emptyHint.keyDrag') }}</kbd>{{ $t('canvas.emptyHint.actionPan') }}</span>
          <span class="hint-key"><kbd>Ctrl</kbd>+<kbd>{{ $t('canvas.emptyHint.keyDrag') }}</kbd>{{ $t('canvas.emptyHint.actionSelect') }}</span>
          <span class="hint-key"><kbd>{{ $t('canvas.emptyHint.keyWheel') }}</kbd>{{ $t('canvas.emptyHint.actionPan') }}</span>
          <span class="hint-key"><kbd>Ctrl/⌘</kbd>+<kbd>{{ $t('canvas.emptyHint.keyWheel') }}</kbd>{{ $t('canvas.emptyHint.actionZoom') }}</span>
        </span>
      </div>

      <VueFlow
        v-model:nodes="nodes"
        v-model:edges="edges"
        class="canvas-flow"
        data-tour="canvas-flow"
        :node-types="nodeComponents"
        :edge-types="edgeTypes"
        :default-edge-options="defaultEdgeOptions"
        :is-valid-connection="isValidConnection"
        :only-render-visible-elements="nodes.length > 80"
        connection-mode="loose"
        :connection-radius="72"
        multi-selection-key-code="Control"
        selection-mode="partial"
        :pan-on-drag="true"
        :pan-on-scroll="true"
        :zoom-on-scroll="false"
        :zoom-on-pinch="true"
        :zoom-on-double-click="false"
        :zoom-activation-key-code="['Control', 'Meta']"
        :pan-on-scroll-mode="'free'"
        :min-zoom="0.2"
        :max-zoom="2"
        :default-viewport="{ x: 0, y: 0, zoom: 1 }"
        @connect="onConnect"
        @connect-start="handleConnectStart"
        @connect-end="handleConnectEnd"
        @node-click="handleNodeClick"
        @edge-click="handleEdgeClick"
        @selection-change="handleSelectionChange"
        @pane-click="handlePaneClick"
        @node-drag="handleNodeDrag"
        @node-drag-stop="handleNodeDragStop"
        @move-start="handleMoveStart"
        @move-end="handleMoveEnd"
        @contextmenu.prevent
        @dblclick.capture="handlePaneDoubleClick"
      >
        <Background :pattern-color="backgroundPatternColor" :gap="18" />
        <CanvasZoomControls />
        <MiniMap
          v-if="showMinimap"
          :key="isDark ? 'minimap-dark' : 'minimap-light'"
          pannable
          zoomable
          :node-color="minimapNodeColor"
          :node-stroke-color="minimapNodeStrokeColor"
          :node-stroke-width="1.5"
          :mask-color="minimapMaskColor"
          :mask-stroke-color="minimapMaskStrokeColor"
          :mask-stroke-width="1.5"
        />
      </VueFlow>

      <CanvasMediaPreview
        :url="mediaPreview.url"
        :type="mediaPreview.type"
        @close="mediaPreview.url = ''"
      />

      <AgentGuide v-model:show="agentGuideVisible" :connected="agentConnected" />

      <ConnectionDropMenu
        v-if="connectionMenu"
        :screen-x="connectionMenu.screenX"
        :screen-y="connectionMenu.screenY"
        :source-type="connectionMenu.sourceType"
        :source-types="connectionMenu.selectionTypes || []"
        :side="connectionMenu.side"
        @select="handleConnectionMenuSelect"
        @close="connectionMenu = null"
      />

      <SelectionToolbar
        :nodes="selectionToolbarNodes"
        :merging="mergeVideosWorking"
        @duplicate="handleDuplicateSelected"
        @group="handleGroupSelected"
        @ungroup="handleUngroupSelected"
        @layout-horizontal="handleGroupLayout('horizontal')"
        @layout-vertical="handleGroupLayout('vertical')"
        @delete="requestDeleteSelection"
        @batch-images="openBatchImagesFromSelection"
        @merge-videos="handleMergeSelectedVideos"
      />

      <SelectionHandles
        v-if="!viewportBusy"
        :nodes="selectionToolbarNodes"
        :can-connect="canSelectionConnectTo"
        @connect="handleSelectionHandleConnect"
        @connect-blank="handleSelectionConnectBlank"
      />

      <CanvasNodeToolbar
        v-if="showSelectedNodeToolbar"
        v-show="!viewportBusy"
        :node="selectedNode"
        :style="nodeToolbarStyle"
        :running="running"
        :merging="mergeVideosWorking"
        :burn-subtitles="burnSubtitlesOnMerge"
        @batch-images="openBatchImagesFromExtract"
        @batch-videos="handleBatchStoryboardVideos"
        @batch-merge="handleBatchStoryboardMerge"
        @toggle-burn-subtitles="burnSubtitlesOnMerge = !burnSubtitlesOnMerge"
        @shot-video="handleShotCreateVideo"
      />

      <BatchAssetImageModal
        :show="batchImageModal.show"
        :assets="batchImageModal.assets"
        :submitting="batchImageModal.submitting"
        @close="closeBatchImageModal"
        @confirm="confirmBatchImages"
      />

      <CanvasPromptDock
        v-if="selectedNode && selectedNode.type !== CANVAS_NODE_TYPES.GROUP"
        :style="promptDockStyle"
        :node="selectedNode"
        :connected-inputs="connectedInputs"
        :mentionable-nodes="mentionableNodes"
        :model-options="modelOptions"
        :selected-model="selectedNode?.data?.payload?.modelName || ''"
        :selected-api-key="selectedApiKeyValue"
        :schema-fields="schemaFields"
        :form-data="formData"
        :format-options="formatOptions"
        :running="running"
        :polling-task-id="pollingTaskId"
        :endpoint-options="endpointOptions"
        :selected-endpoint-index="selectedEndpointIndex"
        @select-model="handleModelNameUpdate"
        @select-endpoint="handleEndpointIndexUpdate"
        @update-prompt="handlePromptUpdate"
        @update-form-data="handleFormDataUpdate"
        @asset-upload="handleAssetUpload"
        @reference-upload="handleReferenceUpload"
        @remove-uploaded-reference="handleRemoveUploadedReference"
        @submit="handlePromptDockSubmit"
        @remerge="handleRemergeDockNode"
      />
    </section>

    <!-- 新建画布：名称输入（卡片式） -->
    <n-modal
      v-model:show="createDialogVisible"
      preset="card"
      :title="$t('canvas.dialogs.createTitle')"
      class="create-canvas-modal"
      style="width: 440px; max-width: calc(100vw - 48px)"
      :z-index="3100"
    >
      <div class="create-canvas-body">
        <label class="create-canvas-label" for="create-canvas-name">{{ $t('canvas.dialogs.nameLabel') }}</label>
        <n-input
          id="create-canvas-name"
          v-model:value="createName"
          :placeholder="$t('canvas.dialogs.namePlaceholder')"
          maxlength="50"
          show-count
          autofocus
          @keyup.enter="confirmCreateProject"
        />
      </div>
      <template #footer>
        <div class="create-canvas-footer">
          <n-button quaternary @click="createDialogVisible = false">{{ $t('common.cancel') }}</n-button>
          <n-button type="primary" @click="confirmCreateProject">{{ $t('common.create') }}</n-button>
        </div>
      </template>
    </n-modal>
  </div>
</template>

<script setup>
import { computed, h, markRaw, nextTick, onBeforeUnmount, onMounted, provide, reactive, ref, watch } from 'vue'
import { NCheckbox } from 'naive-ui'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { VueFlow, useVueFlow } from '@vue-flow/core'
import { Background } from '@vue-flow/background'
import CanvasZoomControls from './components/CanvasZoomControls.vue'
import CanvasMediaPreview from './components/CanvasMediaPreview.vue'
import AgentGuide from './components/AgentGuide.vue'
import { getServerRunSafe, pollServerRun, reviveServerRun, uploadFileToServer } from '@/api/canvasServer.js'
import { MiniMap } from '@vue-flow/minimap'
import '@vue-flow/core/dist/style.css'
import '@vue-flow/core/dist/theme-default.css'

import CanvasToolbar from './components/CanvasToolbar.vue'
import CanvasPromptDock from './components/CanvasPromptDock.vue'
import CanvasNodeToolbar from './components/CanvasNodeToolbar.vue'
import BatchAssetImageModal from './components/BatchAssetImageModal.vue'
import ConnectionDropMenu from './components/ConnectionDropMenu.vue'
import SelectionToolbar from './components/SelectionToolbar.vue'
import SelectionHandles from './components/SelectionHandles.vue'
import { WORKFLOW_IDS } from './constants/workflowPresets.js'
import { getNodeDefaults } from './constants/nodeTypes.js'
import { mergeCanvasVideos } from '@/lotus/mergeVideos.js'
import { exportCanvasProject, importCanvasProject } from '@/lotus/canvasPack.js'
import { ensureRealApiPrices, priceLabelOf } from '@/lotus/realApiModelPrices.js'
import { extractDialoguesFromShotNode } from './utils/extractShotDialogues.js'
import {
  autoCanvasTour,
  CANVAS_SAMPLE_TOUR_ID,
  CANVAS_SAMPLE_TOUR_STEPS,
  startCanvasTour,
} from '@/composables/useCanvasTour.js'
import { getLotusAuthToken } from '@/utils/desktopBridge.js'
import CanvasEdge from './components/edges/CanvasEdge.vue'
import { useCanvasHistory } from './composables/useCanvasHistory'
import { useSelectionRect } from './composables/useSelectionRect'
import TextNode from './components/nodes/TextNode.vue'
import ImageNode from './components/nodes/ImageNode.vue'
import VideoNode from './components/nodes/VideoNode.vue'
import GroupNode from './components/nodes/GroupNode.vue'
import {
  CANVAS_NODE_TYPES,
  NODE_MODEL_TYPE_MAP,
  NODE_STATUS,
} from './constants/nodeTypes'
import {
  buildGlobalParamsForNodeType,
  readGlobalGenerationDefaults,
  writeGlobalGenerationDefaults,
} from './utils/globalGenerationDefaults.js'
import { getCanvasQuickAddAnchorPoint, isConnectionAllowed } from './utils/connectionRules'
import { repairCanvasGraphForLoad } from './utils/graphSerialization'
import { minimapUserSet, minimapVisible } from './utils/minimapVisibility'
import { useAgentBridge } from './composables/useAgentBridge'
import {
  areCanvasModelEndpointsUnavailable,
  isCanvasSubmitEndpointMounted,
  isStreamEndpoint,
  resolveEndpointPath,
} from '@/views/playground/utils/endpointPath'
import { useCanvasGraph } from './composables/useCanvasGraph'
import { useCanvasStorage } from './composables/useCanvasStorage'
import { useCanvasModelNode } from './composables/useCanvasModelNode'
import { usePlaygroundApiKey } from '@/views/playground/composables/usePlaygroundApiKey'
import { usePlaygroundModel } from '@/views/playground/composables/usePlaygroundModel'
import { usePlaygroundSchema } from '@/views/playground/composables/usePlaygroundSchema'
import { listApiKeys } from '@/utils/apiKeySession'
import { getCatalogMode } from '@/config'
import ApiKeyManager from '@/components/ApiKeyManager.vue'
import { useTheme } from '@/composables/useTheme'

const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const nodeComponents = {
  [CANVAS_NODE_TYPES.TEXT]: markRaw(TextNode),
  [CANVAS_NODE_TYPES.IMAGE]: markRaw(ImageNode),
  [CANVAS_NODE_TYPES.VIDEO]: markRaw(VideoNode),
  [CANVAS_NODE_TYPES.GROUP]: markRaw(GroupNode),
}
const edgeTypes = {
  canvas: markRaw(CanvasEdge),
}
// 主题相关的画布颜色（Background 圆点）直接读取 --cf-* 令牌，
// 随亮/暗主题切换实时更新；连线采用无箭头能量段样式（见 CanvasEdge）
const { isDark } = useTheme()
const backgroundPatternColor = ref('#d6dae1')

// MiniMap 节点色：浅色底用实色块，暗色底用半透明亮色（旧值在浅色下几乎看不见）
const MINIMAP_NODE_FILL = {
  light: {
    [CANVAS_NODE_TYPES.TEXT]: '#c45a48',
    [CANVAS_NODE_TYPES.IMAGE]: '#0d9488',
    [CANVAS_NODE_TYPES.VIDEO]: '#7c3aed',
    [CANVAS_NODE_TYPES.GROUP]: '#c4b5a5',
  },
  dark: {
    [CANVAS_NODE_TYPES.TEXT]: 'rgba(255,255,255,0.55)',
    [CANVAS_NODE_TYPES.IMAGE]: 'rgba(255,255,255,0.65)',
    [CANVAS_NODE_TYPES.VIDEO]: '#c45a48',
    [CANVAS_NODE_TYPES.GROUP]: 'rgba(255,255,255,0.28)',
  },
}
const minimapNodeColor = (node) => {
  const palette = isDark.value ? MINIMAP_NODE_FILL.dark : MINIMAP_NODE_FILL.light
  return palette[node?.type] || (isDark.value ? 'rgba(255,255,255,0.4)' : '#94a3b8')
}
const minimapNodeStrokeColor = () => (isDark.value ? 'rgba(255,255,255,0.35)' : 'rgba(28, 25, 23, 0.22)')
const minimapMaskColor = computed(() => (
  isDark.value ? 'rgba(0, 0, 0, 0.45)' : 'rgba(68, 48, 36, 0.14)'
))
const minimapMaskStrokeColor = computed(() => (isDark.value ? '#c45a48' : '#b4533c'))
// 用户未显式选择时，大画布（>150 节点）默认收起 MiniMap 减少全量 SVG 同步开销
const showMinimap = computed(
  () => minimapVisible.value && (minimapUserSet.value || nodes.value.length <= 150)
)

function syncCanvasThemeColors() {
  const rootStyles = getComputedStyle(document.documentElement)
  backgroundPatternColor.value = rootStyles.getPropertyValue('--cf-border-strong').trim() || '#d6dae1'
}

watch(isDark, syncCanvasThemeColors, { immediate: true })

const defaultEdgeOptions = {
  type: 'canvas',
}
const CANVAS_NODE_WIDTH = 260
const CONNECTED_NODE_GAP = 96

const project = ref(null)
const projects = ref([])
const selectArmed = ref(false)
const isSwitchingProject = ref(false)
const projectId = computed(() => project.value?.id || '')
const projectOptions = computed(() => projects.value.map((item) => ({
  label: `${item.name || t('canvas.project.untitled')}${unsavedProjectIds.value.has(item.id) ? t('canvas.project.unsavedSuffix') : ''}`,
  value: item.id,
  updatedAt: item.updatedAt,
  isActive: item.id === projectId.value,
  isSample: Boolean(item.isSample || item.meta?.is_sample || item.sampleKey),
  nodeCount: item.id === projectId.value ? nodes.value.length : (item.nodeCount || 0),
})))

function replayCanvasSampleTour() {
  startCanvasTour(CANVAS_SAMPLE_TOUR_ID, CANVAS_SAMPLE_TOUR_STEPS, t, canvasTourOptions())
}

async function ensureSampleCanvasProject() {
  try {
    const headers = { Accept: 'application/json', 'Content-Type': 'application/json' }
    const token = getLotusAuthToken() || localStorage.getItem('lotus:auth_token')
    if (token) headers.Authorization = `Bearer ${token}`
    const resp = await fetch('/api/v1/canvas/ensure-sample', {
      method: 'POST',
      credentials: 'same-origin',
      headers,
      body: '{}',
    })
    if (!resp.ok) return null
    const json = await resp.json().catch(() => null)
    return json?.data?.projectId || null
  } catch {
    return null
  }
}
const startingNodeIds = ref(new Set())
const pendingTaskPersistence = ref(new Set())
const taskControllers = new Map()
const taskPersistenceLocked = computed(() => startingNodeIds.value.size > 0 ||
  pendingTaskPersistence.value.size > 0)
const running = computed(() => {
  const nodeId = selectedNode.value?.id
  if (!nodeId) return false
  return startingNodeIds.value.has(nodeId) ||
    pendingTaskPersistence.value.has(nodeId) ||
    selectedNode.value?.data?.status === NODE_STATUS.WAITING
})
const pollingTaskId = computed(() => selectedNode.value?.data?.payload?.task?.taskId || '')
const formDataOwnerNodeId = ref('')
const mergeVideosWorking = ref(false)
const BURN_SUBTITLES_KEY = 'lotus-canvas-burn-subtitles'
const burnSubtitlesOnMerge = ref((() => {
  try {
    const raw = localStorage.getItem(BURN_SUBTITLES_KEY)
    if (raw == null) return false
    return raw === '1' || raw === 'true'
  } catch {
    return false
  }
})())
watch(burnSubtitlesOnMerge, (value) => {
  try {
    localStorage.setItem(BURN_SUBTITLES_KEY, value ? '1' : '0')
  } catch { /* ignore */ }
})
const promptDockStyle = ref({ left: '-9999px', top: '-9999px' })
const nodeToolbarStyle = ref({ left: '-9999px', top: '-9999px' })
const connectionMenu = ref(null)
const pendingConnection = ref(null)
const dragTick = ref(0)
const isDragging = ref(false)
const { screenToFlowCoordinate, viewport, findNode, updateNodePositions, setViewport, selectionKeyCode, fitView } = useVueFlow()

function fitTourNode(nodeId) {
  if (!nodeId) return
  return fitView({
    nodes: [nodeId],
    padding: 0.52,
    duration: 480,
    maxZoom: 1.2,
    minZoom: 0.35,
  })
}

function canvasTourOptions() {
  return { fitNode: fitTourNode }
}
// 1.48 的 selectionKeyCode 只接受 Boolean | null，传 "Control" 会刷警告；快捷键仍写在 store 里。
selectionKeyCode.value = 'Control'
// 平移/缩放进行中：冻结跟随浮层，避免每帧改 fixed 定位拖垮帧率
const viewportBusy = ref(false)
let removeFallbackConnectionListeners = null
let promptDockPositionFrame = 0
let promptDockResizeObserver = null
let schemaRequestToken = 0
let pageEpoch = 0
let projectRequestToken = 0

const {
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
  isValidConnection,
  onConnect,
  appendEdge,
  addConnectedNode,
  getIncomingNodes,
  materializeCanvasResults,
  batchCreateAssetImageNodes,
  expandStoryboardNodes,
  layoutStoryboardBranch,
  batchCreateShotVideoNodes,
  fitCanvas,
  fitSelected,
} = useCanvasGraph()

// ── 撤销/重做：任务运行中或项目切换中的图变更视为系统变更，不产生撤销步 ──
const isSystemGraphMutation = () => (
  isSwitchingProject.value ||
  startingNodeIds.value.size > 0 ||
  pendingTaskPersistence.value.size > 0 ||
  taskControllers.size > 0 ||
  nodes.value.some((node) => [NODE_STATUS.RUNNING, NODE_STATUS.WAITING].includes(node.data?.status))
)
const canvasHistory = useCanvasHistory({
  nodes,
  edges,
  setGraph,
  isSystemMutation: isSystemGraphMutation,
})

function performUndo() {
  if (canvasHistory.undo()) nextTick(scheduleGraphSave)
}

function performRedo() {
  if (canvasHistory.redo()) nextTick(scheduleGraphSave)
}

// Agent 桥：外部 AI（MCP/HTTP）经服务端通道操控画布（详见 docs/infinite-canvas-benchmark-and-roadmap.md Phase 4）
const agentBridge = useAgentBridge({
  nodes,
  edges,
  viewport,
  projectId,
  selectedNodeId,
  addNode,
  getNodeById,
  updateNodeData,
  deleteNodeById,
  deleteEdgeById,
  onConnect,
  setViewport,
  selectNode,
  clearSelection,
  runNode: (node) => runNodeFromDock(node),
  history: canvasHistory,
})

const {
  getSaveState,
  getStorageError,
  unsavedProjectIds,
  setActiveProject,
  recordPendingGraphDeletion,
  applyPendingGraphDeletion,
  ensureProject,
  listProjects,
  loadProject,
  createProject,
  renameProject,
  deleteProject,
  saveGraph,
  scheduleSaveGraph,
} = useCanvasStorage()
const saveState = computed(() => getSaveState(projectId.value))
const storageError = computed(() => getStorageError(projectId.value))

const selectionToolbarNodes = computed(() => {
  const selected = [...selectedNodes.value]
  if (selectedNode.value && !selected.some((node) => node.id === selectedNode.value.id)) {
    selected.push(selectedNode.value)
  }
  return selected
})

const showSelectedNodeToolbar = computed(() => {
  const node = selectedNode.value
  if (!node) return false
  // 镜头节点：上方「创建视频」
  if (node.data?.payload?.shotKind === 'shot') return true
  if (node.data?.status !== NODE_STATUS.SUCCESS) return false
  const workflow = String(node.data?.payload?.workflow || '')
  return workflow === WORKFLOW_IDS.ASSET_EXTRACT
    || workflow === 'asset_extract'
    || workflow === WORKFLOW_IDS.STORYBOARD_BREAK
    || workflow === 'storyboard_break'
})

const batchImageModal = reactive({
  show: false,
  submitting: false,
  assets: [],
})

function collectAssetNodesByOwner(ownerId, kind = 'all') {
  return nodes.value.filter((node) => {
    const payload = node.data?.payload || {}
    if (payload.assetOwnerNodeId !== ownerId || !payload.assetKind) return false
    if (kind === 'all') return true
    return payload.assetKind === kind
  })
}

function openBatchImageModal(assetNodes) {
  const assets = (assetNodes || []).filter((node) => node?.data?.payload?.assetKind)
  if (!assets.length) {
    window.$message?.warning(t('canvas.assets.batchEmpty'))
    return
  }
  batchImageModal.assets = assets
  batchImageModal.submitting = false
  batchImageModal.show = true
}

function closeBatchImageModal() {
  if (batchImageModal.submitting) return
  batchImageModal.show = false
  batchImageModal.assets = []
}

function openBatchImagesFromSelection() {
  openBatchImageModal(selectionToolbarNodes.value.filter((node) => node?.data?.payload?.assetKind))
}

function openBatchImagesFromExtract({ kind = 'all' } = {}) {
  const ownerId = selectedNode.value?.id
  if (!ownerId) return
  openBatchImageModal(collectAssetNodesByOwner(ownerId, kind))
}

function resolveDefaultImageModelName() {
  return defaultModels.image || resolvePreferredModelName(imageModelOptions.value, NODE_MODEL_TYPE_MAP[CANVAS_NODE_TYPES.IMAGE])
}

function resolveDefaultVideoModelName() {
  return defaultModels.video || resolvePreferredModelName(videoModelOptions.value, NODE_MODEL_TYPE_MAP[CANVAS_NODE_TYPES.VIDEO])
}

function collectShotNodesByOwner(ownerId) {
  return nodes.value
    .filter((node) => (
      node.data?.payload?.shotOwnerNodeId === ownerId
      && node.data?.payload?.shotKind === 'shot'
    ))
    .sort((a, b) => (
      Number(a.data?.payload?.shotNumber || 0) - Number(b.data?.payload?.shotNumber || 0)
    ))
}

function collectShotVideoNodes(shotNodes) {
  const shotIds = new Set(shotNodes.map((node) => node.id))
  return nodes.value.filter((node) => (
    node.type === CANVAS_NODE_TYPES.VIDEO
    && shotIds.has(node.data?.payload?.shotSourceNodeId)
  ))
}

async function createVideosForShots(shotNodes, { run = false } = {}) {
  const list = (shotNodes || []).filter((node) => node?.data?.payload?.shotKind === 'shot')
  if (!list.length) {
    window.$message?.warning(t('canvas.storyboard.batchEmpty'))
    return
  }

  const modelName = resolveDefaultVideoModelName()
  if (run && !modelName) {
    window.$message?.info(t('canvas.run.selectModelFirst'))
    return
  }
  if (run && !getApiKey()) {
    window.$message?.info(t('canvas.run.selectKeyToRun'))
    return
  }

  const { created, skipped } = batchCreateShotVideoNodes({
    shotNodeIds: list.map((node) => node.id),
    modelName: modelName || '',
    skipExisting: true,
    fit: true,
  })
  scheduleSaveGraph(projectId.value, () => toGraph())

  const toRun = run ? collectShotVideoNodes(list) : []
  if (run && modelName) {
    for (const video of toRun) {
      if (!video.data?.payload?.modelName) {
        updateNodePayload(video.id, { modelName }, { userMutation: true })
      }
    }
  }

  if (!created.length) {
    if (!(run && toRun.length)) {
      window.$message?.info(
        skipped.some((item) => item.reason === 'exists')
          ? t('canvas.storyboard.batchAllSkipped')
          : t('canvas.storyboard.batchEmpty'),
      )
      return
    }
  } else {
    const skipCount = skipped.filter((item) => item.reason === 'exists').length
    window.$message?.success(skipCount
      ? t('canvas.storyboard.batchCreatedWithSkip', { n: created.length, skip: skipCount })
      : t('canvas.storyboard.batchCreated', { n: created.length }))
  }

  if (run && toRun.length) {
    await runVideoNodesConcurrently(toRun)
  }
}

async function handleBatchStoryboardVideos({ run = false } = {}) {
  const ownerId = selectedNode.value?.id
  if (!ownerId) return
  const shots = collectShotNodesByOwner(ownerId)
  if (!shots.length) {
    // 尚未展开时先展开再建视频
    const createdShots = expandStoryboardNodes(ownerId, { fit: false })
    if (!createdShots.length) {
      window.$message?.warning(t('canvas.storyboard.expandEmpty'))
      return
    }
  }
  await createVideosForShots(collectShotNodesByOwner(ownerId), { run })
}

async function handleShotCreateVideo({ run = false } = {}) {
  const shot = selectedNode.value
  if (shot?.data?.payload?.shotKind !== 'shot') return
  await createVideosForShots([shot], { run })
}

async function confirmBatchImages(payload) {
  const modelName = resolveDefaultImageModelName()
  if (payload.runMode === 'run' && !modelName) {
    window.$message?.info(t('canvas.run.selectModelFirst'))
    return
  }
  if (payload.runMode === 'run' && !getApiKey()) {
    window.$message?.info(t('canvas.run.selectKeyToRun'))
    return
  }

  batchImageModal.submitting = true
  try {
    const { created, skipped } = batchCreateAssetImageNodes({
      assetNodeIds: payload.assetNodeIds,
      styleValue: payload.styleValue,
      stylePrompt: payload.stylePrompt,
      customStyle: payload.customStyle,
      modelName: modelName || '',
      skipExisting: true,
      fit: true,
    })
    scheduleSaveGraph(projectId.value, () => toGraph())

    if (!created.length) {
      window.$message?.info(
        skipped.some((item) => item.reason === 'exists')
          ? t('canvas.assets.batchAllSkipped')
          : t('canvas.assets.batchEmpty'),
      )
      batchImageModal.show = false
      return
    }

    const skipCount = skipped.filter((item) => item.reason === 'exists').length
    window.$message?.success(skipCount
      ? t('canvas.assets.batchCreatedWithSkip', { n: created.length, skip: skipCount })
      : t('canvas.assets.batchCreated', { n: created.length }))
    batchImageModal.show = false

    if (payload.runMode === 'run') {
      await runImageNodesConcurrently(created)
    }
  } finally {
    batchImageModal.submitting = false
  }
}

const connectedInputs = computed(() => {
  if (!selectedNode.value) return []
  const fromEdges = getIncomingNodes(selectedNode.value.id).map(({ node }) => {
    const payload = node.data?.payload || {}
    const first = payload.parsedResults?.[0]
    // 仅图片/视频节点的结果可作缩略图 URL；文本节点的 parsedResults 是文本，
    // 放进 <img src> 会变成裂图（文本内容走 text 字段展示）
    const isMediaNode = node.type === CANVAS_NODE_TYPES.IMAGE || node.type === CANVAS_NODE_TYPES.VIDEO
    const url = isMediaNode
      ? ((typeof first === 'string'
        ? first
        : first?.url || (first?.b64_json ? `data:image/png;base64,${first.b64_json}` : '')) || payload.url || '')
      : ''
    const text = (!isMediaNode && typeof first === 'string' ? first : '') || payload.prompt || ''
    return {
      id: node.id,
      type: node.type,
      label: node.data?.title || t('canvas.node.upstream'),
      url,
      text,
    }
  })
  // 图片/视频节点本地点传的参考图，接在连线素材后面展示
  const canShowUploads = selectedNode.value.type === CANVAS_NODE_TYPES.IMAGE
    || (selectedNode.value.type === CANVAS_NODE_TYPES.VIDEO
      && selectedNode.value.data?.payload?.videoKind !== 'merge')
  const uploads = canShowUploads
    ? (selectedNode.value.data?.payload?.uploadedReferences || [])
      .filter((item) => item && item.id && (item.previewUrl || item.url))
      .map((item, index) => ({
        id: item.id,
        type: CANVAS_NODE_TYPES.IMAGE,
        label: item.name || t('canvas.promptDock.uploadedReferenceLabel', { n: index + 1 }),
        // 优先本地 blob 预览，避免落盘 URL 鉴权/路径问题导致裂图
        url: item.previewUrl || item.url,
        text: '',
        uploaded: true,
      }))
    : []
  return [...fromEdges, ...uploads]
})

// @ 引用候选：已连线的文本 / 图片 / 视频；分别插入「文N / 图N / 视频N」
const mentionableNodes = computed(() => {
  let imageIndex = 0
  let videoIndex = 0
  let textIndex = 0
  return connectedInputs.value.map((input) => {
    if (input.type === CANVAS_NODE_TYPES.TEXT) {
      textIndex += 1
      return {
        id: input.id,
        type: input.type,
        label: input.label,
        thumb: '',
        snippet: String(input.text || '').slice(0, 36),
        textIndex,
        kind: 'text',
      }
    }
    if (input.type === CANVAS_NODE_TYPES.VIDEO) {
      videoIndex += 1
      return {
        id: input.id,
        type: input.type,
        label: input.label,
        // 视频 URL 不能塞进 <img>；菜单用图标，参考条用 <video>
        thumb: '',
        snippet: String(input.label || '').slice(0, 24),
        videoIndex,
        kind: 'video',
      }
    }
    imageIndex += 1
    return {
      id: input.id,
      type: input.type,
      label: input.label,
      thumb: input.url,
      snippet: String(input.text || '').slice(0, 24),
      imageIndex,
      mediaIndex: imageIndex,
      kind: 'image',
    }
  })
})

const {
  apiKeyOptions,
  selectedApiKeyValue,
  apiKeyLoading,
  loadApiKeys,
  selectApiKey,
  saveApiKey,
  deleteApiKey,
  getApiKey,
  getApiBaseUrl,
} = usePlaygroundApiKey(route, router)

// ── API Key 管理弹窗（BYOK：Key 仅存浏览器本地） ──
// 官方直连模式下 Key 按厂商在设置页管理，此弹窗仅网关模式使用
const isGatewayMode = getCatalogMode() === 'gateway'
const showApiKeyManager = ref(false)
const agentGuideVisible = ref(false)
const agentConnected = computed(() => agentBridge.connected.value)
const storedApiKeys = ref(listApiKeys())

function handleApiKeySave({ key, name }) {
  saveApiKey(key, name)
  storedApiKeys.value = listApiKeys()
}

function handleApiKeyDelete(key) {
  deleteApiKey(key)
  storedApiKeys.value = listApiKeys()
}

const {
  allCategory,
  loadSingleModel,
  loadCategoryData,
} = usePlaygroundModel()

const {
  modelData,
  schemaFields,
  inputTransformSchema,
  requestTypeSchema,
  asyncModeSchema,
  outputSchema,
  inputBindingsSchema,
  videoModesSchema,
  formData,
  selectedEndpointIndex,
  parsedEndpoints,
  selectedEndpoint,
  applyEndpointSchema,
  applyInputTransform,
  getNestedValue,
  formatOptions,
  setupModel,
} = usePlaygroundSchema()

const {
  resumeModelTask,
  runCanvasModelNode,
} = useCanvasModelNode({
  getIncomingNodes,
  updateNodePayload,
  materializeCanvasResults,
  detachResultOwnership,
  getNestedValue,
})

provide('canvasQuickAdd', handleNodeQuickAdd)
// 双击媒体节点放大预览(图片/视频),节点内通过 inject('canvasPreview') 触发
const mediaPreview = reactive({ url: '', type: 'image' })
provide('canvasPreview', ({ url, type }) => {
  if (!url) return
  mediaPreview.url = url
  mediaPreview.type = type || 'image'
})
provide('canvasUpdateNodePayload', (nodeId, patch) => {
  updateNodePayload(nodeId, patch, { userMutation: true })
})
// 节点卡片右上角删除：先选中该节点再走统一确认流程
provide('canvasRequestDelete', (nodeId) => {
  if (!nodeId) return
  selectNode(nodeId)
  nextTick(() => requestDeleteSelection())
})
// 节点重命名（NodeTitle 组件双击触发）；title 在 data 层不在 payload
provide('canvasUpdateNodeTitle', (nodeId, title) => {
  updateNodeData(nodeId, { title }, { userMutation: true })
  nextTick(() => {
    schedulePromptDockPositionUpdate()
    scheduleGraphSave()
  })
})

// 节点拖拽时连接的边显示渐变流光（参考 drama-studio GlowEdge）
const pulsingEdgeIds = ref(new Set())
provide('canvasPulsingEdges', pulsingEdgeIds)
provide('canvasNodeResizeSession', {
  begin: () => canvasHistory.setInteracting(true),
  end: () => {
    canvasHistory.setInteracting(false)
    scheduleGraphSave()
    schedulePromptDockPositionUpdate()
  },
})
let pulseTimer = 0
const EDGE_GLOW_DURATION_MS = 9_000

function setEdgeGlow(nodeIds) {
  const ids = new Set(
    edges.value
      .filter((e) => nodeIds.includes(e.source) || nodeIds.includes(e.target))
      .map((e) => e.id),
  )
  pulsingEdgeIds.value = ids
  if (pulseTimer) { clearTimeout(pulseTimer); pulseTimer = 0 }
}

function scheduleEdgeGlowClear() {
  if (pulseTimer) clearTimeout(pulseTimer)
  pulseTimer = setTimeout(() => {
    pulsingEdgeIds.value = new Set()
    pulseTimer = 0
  }, EDGE_GLOW_DURATION_MS)
}

// ── 模型选择持久化:按节点类型(1=对话/2=图片/3=视频)记住上次选用的模型,
// 新建节点默认恢复;存的模型已下架或未开放时回退到第一个可用模型 ──
const PICKED_MODELS_KEY = 'chatfire.canvas.pickedModels'

const defaultModels = reactive({
  text: '',
  image: '',
  video: '',
})

// 导航全局参数：新建图片/视频节点默认写入 params
const globalGenerationDefaults = reactive(readGlobalGenerationDefaults())

function handleGlobalGenerationDefaultsUpdate(patch = {}) {
  Object.assign(globalGenerationDefaults, writeGlobalGenerationDefaults({
    ...globalGenerationDefaults,
    ...patch,
  }))
}

const readPickedModels = () => {
  try {
    const raw = localStorage.getItem(PICKED_MODELS_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function rememberPickedModel(typeCode, modelName) {
  if (!typeCode || !modelName) return
  try {
    localStorage.setItem(PICKED_MODELS_KEY, JSON.stringify({ ...readPickedModels(), [typeCode]: modelName }))
  } catch {}
  if (typeCode === '1') defaultModels.text = modelName
  else if (typeCode === '2') defaultModels.image = modelName
  else if (typeCode === '3') defaultModels.video = modelName
}

function buildModelOptionsByType(typeCode) {
  if (!typeCode) return []
  const groups = allCategory.value
    .filter((category) => String(category.type) === String(typeCode))
    .flatMap((category) => category.factories || [])
  return groups.flatMap((group) => (group.models || []).map((model) => {
    const unavailable = areCanvasModelEndpointsUnavailable(model)
    const brand = model.providerCode || model.providerId || model.provider || ''
    // 「本地」标签看配置服务商（comfyui/ollama）；分组仍按品牌
    const provider = model.configProvider || brand
    const factory = brand || model.factory || group.factory || group.name || t('canvas.model.factoryFallback')
    const modelName = model.fullName || model.name
    return {
      label: `${modelName}${unavailable ? t('canvas.model.submitUnavailableSuffix') : ''}`,
      value: model.name,
      disabled: unavailable,
      modelName,
      factory,
      provider,
      icon: model.icon || '',
      priceLabel: priceLabelOf(model.name) || priceLabelOf(modelName),
    }
  }))
}

function resolvePreferredModelName(options, typeCode) {
  const picked = readPickedModels()[typeCode]
  return options.find((item) => item.value === picked && !item.disabled)?.value
    || options.find((item) => !item.disabled)?.value
    || ''
}

const textModelOptions = computed(() => buildModelOptionsByType('1'))
const imageModelOptions = computed(() => buildModelOptionsByType('2'))
const videoModelOptions = computed(() => buildModelOptionsByType('3'))

function syncToolbarDefaultModels() {
  defaultModels.text = resolvePreferredModelName(textModelOptions.value, '1')
  defaultModels.image = resolvePreferredModelName(imageModelOptions.value, '2')
  defaultModels.video = resolvePreferredModelName(videoModelOptions.value, '3')
}

watch([textModelOptions, imageModelOptions, videoModelOptions], syncToolbarDefaultModels, { immediate: true })

async function handleDefaultModelSelect(typeCode, modelName) {
  if (!modelName) return
  const node = selectedNode.value
  if (node && NODE_MODEL_TYPE_MAP[node.type] === typeCode) {
    await handleModelNameUpdate(modelName)
    return
  }
  rememberPickedModel(typeCode, modelName)
}

const modelOptions = computed(() => {
  const typeCode = NODE_MODEL_TYPE_MAP[selectedNode.value?.type]
  if (!typeCode) return []
  return buildModelOptionsByType(typeCode)
})

const endpointOptions = computed(() => parsedEndpoints.value.map((endpoint, index) => {
  const resolvedPath = resolveEndpointPath(
    endpoint.path || '/v1/chat/completions',
    modelData.value?.name,
    modelData.value?.providerCode || modelData.value?.factory,
  )
  const streaming = isStreamEndpoint(endpoint)
  const disabled = streaming || !isCanvasSubmitEndpointMounted(resolvedPath)
  const suffix = streaming ? t('canvas.model.streamUnsupportedSuffix') : (disabled ? t('canvas.model.submitUnavailableSuffix') : '')
  return {
    label: `${endpoint.canvasModeLabel || endpoint.canvasMode || `POST ${endpoint.path}`}${suffix}`,
    value: index,
    disabled,
  }
}))

function isCurrentPageEpoch(epoch) {
  return epoch === pageEpoch
}

function beginProjectRequest() {
  return {
    token: ++projectRequestToken,
    epoch: pageEpoch,
  }
}

function isCurrentProjectRequest(request) {
  return isCurrentPageEpoch(request?.epoch) && request?.token === projectRequestToken
}

function beginSchemaRequest(nodeId) {
  schemaRequestToken += 1
  return {
    nodeId: nodeId || '',
    token: schemaRequestToken,
  }
}

function isCurrentSchemaRequest(request) {
  if (request.token !== schemaRequestToken) return false
  // 批量生图等程序化开跑时，选中态可能不是当前运行节点；已纳入 starting 的放行
  if (request.nodeId && startingNodeIds.value.has(request.nodeId)) return true
  return request.nodeId === (selectedNode.value?.id || '')
}

function setTaskSetValue(target, nodeId, enabled) {
  const next = new Set(target.value)
  if (enabled) next.add(nodeId)
  else next.delete(nodeId)
  target.value = next
}

function abortNodeTask(nodeId) {
  const work = taskControllers.get(nodeId)
  if (work) {
    if (work.persistenceTimer) window.clearTimeout(work.persistenceTimer)
    work.controller.abort(new DOMException('Aborted', 'AbortError'))
    taskControllers.delete(nodeId)
  }
  setTaskSetValue(startingNodeIds, nodeId, false)
  setTaskSetValue(pendingTaskPersistence, nodeId, false)
}

function abortProjectTasks(targetProjectId) {
  for (const [nodeId, work] of taskControllers.entries()) {
    if (work.projectId === targetProjectId) abortNodeTask(nodeId)
  }
}

function beginTaskWork(nodeId, targetProjectId) {
  abortNodeTask(nodeId)
  const work = {
    nodeId,
    projectId: targetProjectId,
    taskId: '',
    controller: new AbortController(),
    persistenceTimer: 0,
  }
  taskControllers.set(nodeId, work)
  return work
}

function isCurrentTaskController(work) {
  if (!work || taskControllers.get(work.nodeId) !== work) return false
  if (work.projectId !== projectId.value || work.controller.signal.aborted) return false
  return Boolean(getNodeById(work.nodeId))
}

function isCurrentTaskWork(work) {
  if (!isCurrentTaskController(work)) return false
  const node = getNodeById(work.nodeId)
  // 服务端 run 模式提交后 payload.task 只有 runId（taskId 为空）；
  // resume 会把 work.taskId 设为 runId，这里必须同时认 taskId / runId，否则刷新后永远不回写结果。
  if (work.taskId) {
    const task = node.data?.payload?.task
    const currentId = task?.taskId || task?.runId || ''
    if (currentId !== work.taskId) return false
  }
  return true
}

function waitForTaskPersistenceRetry(work) {
  return new Promise((resolve, reject) => {
    const signal = work.controller.signal
    if (signal.aborted) {
      reject(signal.reason)
      return
    }
    const onAbort = () => {
      window.clearTimeout(work.persistenceTimer)
      work.persistenceTimer = 0
      reject(signal.reason)
    }
    signal.addEventListener('abort', onAbort, { once: true })
    work.persistenceTimer = window.setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      work.persistenceTimer = 0
      resolve()
    }, 1200)
  })
}

async function persistTaskGraph(work, isCurrent) {
  setTaskSetValue(startingNodeIds, work.nodeId, false)
  setTaskSetValue(pendingTaskPersistence, work.nodeId, true)
  while (isCurrent(work)) {
    try {
      await saveGraph(work.projectId, toGraph())
      if (!isCurrent(work)) throw new DOMException('Aborted', 'AbortError')
      setTaskSetValue(pendingTaskPersistence, work.nodeId, false)
      return
    } catch (error) {
      if (!isCurrent(work)) throw error
      await waitForTaskPersistenceRetry(work)
    }
  }
  throw new DOMException('Aborted', 'AbortError')
}

async function persistSubmittedTask(work, taskLink) {
  if (!isCurrentTaskWork(work)) throw new DOMException('Aborted', 'AbortError')
  work.taskId = taskLink.taskId
  updateNodeStatus(work.nodeId, NODE_STATUS.WAITING, {
    task: taskLink,
    error: '',
    notice: t('canvas.run.taskSubmitted'),
  })
  await persistTaskGraph(work, isCurrentTaskWork)
}

async function persistCompletedTask(work) {
  await persistTaskGraph(work, isCurrentTaskController)
}

function finishTaskWork(work) {
  if (taskControllers.get(work.nodeId) !== work) return
  taskControllers.delete(work.nodeId)
  setTaskSetValue(startingNodeIds, work.nodeId, false)
  setTaskSetValue(pendingTaskPersistence, work.nodeId, false)
}

async function resumeNodeTask(nodeId, existingWork = null) {
  const node = getNodeById(nodeId)
  const taskLink = node?.data?.payload?.task
  if (!taskLink?.taskId && !taskLink?.runId) return
  if (!existingWork && taskControllers.has(nodeId)) return

  const work = existingWork || beginTaskWork(nodeId, projectId.value)
  work.taskId = taskLink.taskId || taskLink.runId

  // 服务端运行恢复：runId 轮询（Key 在服务端，无需本地 Key；刷新/换浏览器均可续）
  if (taskLink.runId) {
    try {
      // 刷新/HMR 曾误 cancel 的 waiting：若仍有厂商 taskId，先 revive 再轮询
      let runResult = await getServerRunSafe(taskLink.runId)
      if (runResult?.status === 'cancelled' && runResult?.taskLink?.taskId) {
        try {
          runResult = await reviveServerRun(taskLink.runId)
        } catch {
          // revive 失败则下面按 cancelled 处理
        }
      }
      if (!runResult || !['completed', 'failed', 'cancelled'].includes(runResult.status)) {
        runResult = await pollServerRun(taskLink.runId, { signal: work.controller.signal })
      }
      if (!isCurrentTaskWork(work)) return
      if (runResult.status === 'cancelled') {
        updateNodeStatus(nodeId, NODE_STATUS.ERROR, {
          task: undefined,
          error: t('canvas.run.taskCancelled'),
          notice: '',
        })
        await saveGraph(work.projectId, toGraph()).catch(() => {})
        return
      }
      if (runResult.status === 'failed') {
        throw Object.assign(new Error(runResult.error || t('canvas.run.serverRunFailed')), { kind: 'terminal' })
      }
      materializeCanvasResults(nodeId, {
        result: runResult.result,
        parsedResults: runResult.parsedResults || [],
        unavailableReason: runResult.unavailableReason || '',
      })
      await persistCompletedTask(work)
      if (isCurrentTaskController(work)) window.$message?.success(t('canvas.run.completed'))
    } catch (error) {
      if (error?.name === 'AbortError' || !isCurrentTaskWork(work)) return
      const currentNode = getNodeById(nodeId)
      const hasPreviousResult = Boolean(
        currentNode?.data?.payload?.url || currentNode?.data?.payload?.parsedResults?.length,
      )
      updateNodeStatus(nodeId, NODE_STATUS.ERROR, {
        task: undefined,
        error: error?.message || t('canvas.run.taskFailed'),
        notice: hasPreviousResult ? t('canvas.run.failedShowingLast') : '',
      })
      await saveGraph(work.projectId, toGraph()).catch(() => {})
    } finally {
      finishTaskWork(work)
    }
    return
  }

  if (!getApiKey()) {
    updateNodeStatus(nodeId, NODE_STATUS.WAITING, {
      task: taskLink,
      notice: t('canvas.run.selectKeyToContinue'),
    })
    finishTaskWork(work)
    return
  }

  try {
    const result = await resumeModelTask({
      taskLink,
      apiKey: getApiKey(),
      apiBaseUrl: getApiBaseUrl(),
      signal: work.controller.signal,
    })
    if (!isCurrentTaskWork(work)) return
    materializeCanvasResults(nodeId, result)
    await persistCompletedTask(work)
    if (isCurrentTaskController(work)) window.$message?.success(t('canvas.run.completed'))
  } catch (error) {
    if (error?.name === 'AbortError' || !isCurrentTaskWork(work)) return
    const currentNode = getNodeById(nodeId)
    const hasPreviousResult = Boolean(
      currentNode?.data?.payload?.url || currentNode?.data?.payload?.parsedResults?.length,
    )
    if (error?.kind === 'auth-waiting' || error?.kind === 'retryable-waiting') {
      updateNodeStatus(nodeId, NODE_STATUS.WAITING, {
        task: taskLink,
        error: error?.message || t('canvas.run.queryFailed'),
        notice: hasPreviousResult ? t('canvas.run.waitingShowingLast') : t('canvas.run.taskWaiting'),
      })
    } else {
      updateNodeStatus(nodeId, NODE_STATUS.ERROR, {
        task: undefined,
        error: error?.message || t('canvas.run.taskFailed'),
        notice: hasPreviousResult ? t('canvas.run.failedShowingLast') : '',
      })
    }
    await saveGraph(work.projectId, toGraph()).catch(() => {})
  } finally {
    finishTaskWork(work)
  }
}

function recoverWaitingTasks() {
  for (const node of nodes.value) {
    const task = node.data?.payload?.task
    if (node.data?.status === NODE_STATUS.WAITING && (task?.taskId || task?.runId)) {
      void resumeNodeTask(node.id)
    }
  }
}

function syncSelectArmed(event) {
  selectArmed.value = Boolean(event?.ctrlKey)
}

function clearSelectArmed() {
  selectArmed.value = false
}

onMounted(async () => {
  const epoch = ++pageEpoch
  window.addEventListener('keydown', handleCanvasKeydown)
  window.addEventListener('keydown', syncSelectArmed)
  window.addEventListener('keyup', syncSelectArmed)
  window.addEventListener('blur', clearSelectArmed)
  window.addEventListener('paste', handlePanePaste)
  window.addEventListener('resize', requestPromptDockPositionUpdate)
  document.addEventListener('visibilitychange', handleVisibilitySave)
  attachFallbackConnectionListeners()
  agentBridge.start()
  const workspace = document.querySelector('.canvas-workspace')
  if (workspace && window.ResizeObserver) {
    promptDockResizeObserver = new window.ResizeObserver(requestPromptDockPositionUpdate)
    promptDockResizeObserver.observe(workspace)
  }

  try {
    const sampleProjectId = await ensureSampleCanvasProject()
    if (!isCurrentPageEpoch(epoch)) return

    let loaded = await ensureProject({ activate: false })
    if (!isCurrentPageEpoch(epoch)) return

    const listedEarly = await listProjects()
    if (!isCurrentPageEpoch(epoch)) return
    const currentId = loaded?.project?.id || ''
    const currentInList = listedEarly.some((item) => item.id === currentId)
    const currentEmptyDefault = currentId === 'default'
      && !(loaded?.graph?.nodes?.length)
    const sample = sampleProjectId
      ? listedEarly.find((item) => item.id === sampleProjectId)
      : null
    // 仅在「当前画布不可见 / 空 default」时切到示例私有副本，不打扰已有选择
    if (sample && (!currentInList || currentEmptyDefault)) {
      try {
        const switched = await loadProject(sampleProjectId, { activate: false })
        if (switched) loaded = switched
      } catch { /* 保持原 loaded */ }
    }

    if (!await applyLoadedProject(loaded, { epoch })) return
    const listedProjects = await listProjects()
    if (!isCurrentPageEpoch(epoch)) return
    projects.value = listedProjects
    await Promise.allSettled([loadApiKeys(), loadCategoryData(), ensureRealApiPrices(true)])
    if (!isCurrentPageEpoch(epoch)) return
    storedApiKeys.value = listApiKeys()
    // 首次进入且没有任何可用 Key：网关模式自动弹出 Key 管理引导；
    // 官方直连模式提示去设置页配置厂商 Key
    if (!selectedApiKeyValue.value) {
      if (isGatewayMode) showApiKeyManager.value = true
      else window.$message?.info(t('canvas.run.configureKeyHint'))
    }
    recoverWaitingTasks()
    void autoCanvasTour(CANVAS_SAMPLE_TOUR_ID, CANVAS_SAMPLE_TOUR_STEPS, t, canvasTourOptions())
  } catch (error) {
    if (isCurrentPageEpoch(epoch)) {
      window.$message?.error(error?.message || t('canvas.project.loadFailed'))
    }
  }
})

onBeforeUnmount(() => {
  pageEpoch += 1
  projectRequestToken += 1
  agentBridge.stop()
  for (const nodeId of [...taskControllers.keys()]) abortNodeTask(nodeId)
  for (const url of assetObjectUrls.values()) URL.revokeObjectURL(url)
  assetObjectUrls.clear()
  window.removeEventListener('keydown', handleCanvasKeydown)
  window.removeEventListener('keydown', syncSelectArmed)
  window.removeEventListener('keyup', syncSelectArmed)
  window.removeEventListener('blur', clearSelectArmed)
  window.removeEventListener('paste', handlePanePaste)
  window.removeEventListener('pointermove', handleSelectionAreaMove)
  window.removeEventListener('resize', requestPromptDockPositionUpdate)
  document.removeEventListener('visibilitychange', handleVisibilitySave)
  promptDockResizeObserver?.disconnect()
  removeFallbackConnectionListeners?.()
  if (promptDockPositionFrame) window.cancelAnimationFrame(promptDockPositionFrame)
})

function handleConnectStart(eventOrParams, maybeParams) {
  const params = maybeParams || eventOrParams
  pendingConnection.value = {
    nodeId: params?.nodeId || '',
    handleId: params?.handleId || 'right',
  }
}

function handleConnectEnd(event) {
  const screenX = event?.clientX ?? event?.changedTouches?.[0]?.clientX
  const screenY = event?.clientY ?? event?.changedTouches?.[0]?.clientY
  if (screenX == null || screenY == null) {
    pendingConnection.value = null
    return
  }

  const source = pendingConnection.value
  if (!source?.nodeId) {
    pendingConnection.value = null
    return
  }

  const hitNodeEl = document
    .elementsFromPoint(screenX, screenY)
    .find((el) => el.closest?.('.vue-flow__node'))
    ?.closest('.vue-flow__node')

  if (hitNodeEl) {
    const targetNodeId = hitNodeEl.dataset.id || hitNodeEl.getAttribute('data-id')
    if (targetNodeId && targetNodeId !== source.nodeId) {
      const sourceHandle = source.handleId === 'left' ? 'left' : 'right'
      commitCanvasConnection({
        source: source.nodeId,
        target: targetNodeId,
        sourceHandle,
        targetHandle: sourceHandle === 'left' ? 'right' : 'left',
      })
    }
    pendingConnection.value = null
    return
  }

  const flow = screenToFlowCoordinate({ x: screenX, y: screenY })
  const side = source.handleId === 'left' ? 'left' : 'right'
  const sourceNode = nodes.value.find((node) => node.id === source.nodeId)
  connectionMenu.value = {
    screenX,
    screenY,
    flow,
    side,
    anchorToSource: false,
    sourceNodeId: source.nodeId,
    sourceType: sourceNode?.type || '',
  }
  pendingConnection.value = null
}

function commitCanvasConnection(connection) {
  window.setTimeout(() => {
    const edge = onConnect(connection)
    if (edge) nextTick(scheduleGraphSave)
  }, 120)
}

watch(nodes, () => {
  scheduleGraphSave()
})
watch(edges, () => {
  scheduleGraphSave()
})

watch(() => selectedNode.value?.id, async (nodeId) => {
  // 节点已进入生成流程(如「重新生成」开跑中):跳过 schema 重载,
  // 否则这里的 beginSchemaRequest 会顶掉 runNodeFromDock 的守卫令牌,导致运行被静默中止
  if (nodeId && startingNodeIds.value.has(nodeId)) return
  const schemaRequest = beginSchemaRequest(nodeId)
  formDataOwnerNodeId.value = ''
  await nextTick()
  if (!isCurrentSchemaRequest(schemaRequest)) return
  schedulePromptDockPositionUpdate()
  const node = selectedNode.value
  if (node?.data?.payload?.modelName) {
    await loadNodeModelSchema(schemaRequest)
    if (!isCurrentSchemaRequest(schemaRequest)) return
  } else {
    modelData.value = {}
    schemaFields.value = []
    formDataOwnerNodeId.value = schemaRequest.nodeId
    formData.value = {}
    // 无模型时恢复上次选用的同类型模型;无存值或已不可用时回退第一个可用模型,避免下拉框空白
    const typeCode = NODE_MODEL_TYPE_MAP[node?.type]
    const picked = typeCode ? readPickedModels()[typeCode] : ''
    const preferred = modelOptions.value.find((item) => item.value === picked && !item.disabled)
      || modelOptions.value.find((item) => !item.disabled)
    if (preferred) {
      await handleModelNameUpdate(preferred.value)
    }
  }
})

watch(formData, (value) => {
  const ownerNodeId = formDataOwnerNodeId.value
  if (!ownerNodeId || selectedNode.value?.id !== ownerNodeId) return
  updateNodePayload(ownerNodeId, { params: { ...value } })
}, { deep: true })

watch(() => [connectedInputs.value.length, schemaFields.value.length], async () => {
  await nextTick()
  schedulePromptDockPositionUpdate()
})

function scheduleGraphSave() {
  if (isSwitchingProject.value) return
  if (!projectId.value) return
  if (isDragging.value) return // 拖拽中跳过，drag-stop 再存
  scheduleSaveGraph(projectId.value, () => toGraph())
}

function handleVisibilitySave() {
  if (document.visibilityState !== 'hidden' || !projectId.value || isSwitchingProject.value) return
  void saveGraph(projectId.value, toGraph()).catch(() => {})
}

async function refreshProjects(request = null) {
  const listedProjects = await listProjects()
  if (request && !isCurrentProjectRequest(request)) return false
  projects.value = listedProjects
  return true
}

async function applyLoadedProject(loaded, { request = null, epoch = pageEpoch } = {}) {
  const isCurrent = () => request
    ? isCurrentProjectRequest(request)
    : isCurrentPageEpoch(epoch)
  if (!isCurrent()) return false
  const previousSwitchingState = isSwitchingProject.value
  isSwitchingProject.value = true
  let recoveredGraph
  try {
    setActiveProject(loaded.project.id)
    project.value = loaded.project
    clearSelection()
    connectionMenu.value = null
    recoveredGraph = applyPendingGraphDeletion(loaded.graph)
    setGraph(repairCanvasGraphForLoad(recoveredGraph))
    canvasHistory.reset() // 切换/新建/删除画布后，以新图为撤销基线
  } finally {
    isSwitchingProject.value = previousSwitchingState
  }
  await nextTick()
  if (!isCurrent()) return false
  schedulePromptDockPositionUpdate()
  if (recoveredGraph !== loaded.graph) {
    await saveGraph(loaded.project.id, toGraph()).catch(() => {})
    if (!isCurrent()) return false
  }
  return true
}

async function handleProjectSelect(nextProjectId) {
  if (!nextProjectId || nextProjectId === projectId.value) return
  if (taskPersistenceLocked.value) {
    window.$message?.warning(t('canvas.project.switchLocked'))
    return
  }
  const request = beginProjectRequest()
  try {
    const loaded = await loadProject(nextProjectId, { activate: false })
    if (!isCurrentProjectRequest(request)) return
    abortProjectTasks(projectId.value)
    if (!await applyLoadedProject(loaded, { request })) return
    if (!await refreshProjects(request)) return
    recoverWaitingTasks()
  } catch (error) {
    if (isCurrentProjectRequest(request)) {
      window.$message?.error(error?.message || t('canvas.project.switchFailed'))
    }
  }
}

// 新建画布：弹出名称输入框（在工具栏触发），预填默认名
const createDialogVisible = ref(false)
const createName = ref('')

function handleCreateProject() {
  if (taskPersistenceLocked.value) {
    window.$message?.warning(t('canvas.project.createLocked'))
    return
  }
  createName.value = t('canvas.project.defaultNewName', { n: projects.value.length + 1 })
  createDialogVisible.value = true
}

async function confirmCreateProject() {
  const name = String(createName.value || '').trim()
  if (!name) {
    window.$message?.warning(t('canvas.project.nameRequired'))
    return
  }
  const request = beginProjectRequest()
  try {
    const loaded = await createProject(name, { activate: false })
    if (!isCurrentProjectRequest(request)) return
    abortProjectTasks(projectId.value)
    if (!await applyLoadedProject(loaded, { request })) return
    await refreshProjects(request)
    createDialogVisible.value = false
  } catch (error) {
    if (isCurrentProjectRequest(request)) {
      window.$message?.warning(error?.message || t('canvas.project.createFailed'))
    }
  }
}

// 列表重命名
async function handleRenameProject({ id, name }) {
  try {
    await renameProject(id, name)
    await refreshProjects()
    window.$message?.success(t('canvas.project.renamed'))
  } catch (error) {
    window.$message?.warning(error?.message || t('canvas.project.renameFailed'))
  }
}

async function handleExportProject(id) {
  const projectIdToExport = String(id || projectId.value || '').trim()
  if (!projectIdToExport) return
  if (taskPersistenceLocked.value) {
    window.$message?.warning(t('canvas.project.exportLocked'))
    return
  }
  try {
    window.$message?.info(t('canvas.project.exporting'))
    const result = await exportCanvasProject(projectIdToExport)
    if (result.externalUrls > 0) {
      window.$message?.warning(t('canvas.project.exportPartial', {
        media: result.mediaFiles,
        external: result.externalUrls,
      }))
    } else {
      window.$message?.success(t('canvas.project.exported', { media: result.mediaFiles }))
    }
  } catch (error) {
    window.$message?.error(error?.message || t('canvas.project.exportFailed'))
  }
}

async function handleImportProject(file) {
  if (!file) return
  if (taskPersistenceLocked.value) {
    window.$message?.warning(t('canvas.project.importLocked'))
    return
  }
  const request = beginProjectRequest()
  try {
    window.$message?.info(t('canvas.project.importing'))
    const result = await importCanvasProject(file)
    if (!isCurrentProjectRequest(request)) return
    const loaded = await loadProject(result.projectId, { activate: false })
    if (!isCurrentProjectRequest(request)) return
    abortProjectTasks(projectId.value)
    if (!await applyLoadedProject(loaded, { request })) return
    await refreshProjects(request)
    if (result.externalUrls > 0) {
      window.$message?.warning(t('canvas.project.importPartial', {
        name: result.name,
        media: result.mediaFiles,
        external: result.externalUrls,
      }))
    } else {
      window.$message?.success(t('canvas.project.imported', {
        name: result.name,
        media: result.mediaFiles,
      }))
    }
  } catch (error) {
    if (isCurrentProjectRequest(request)) {
      window.$message?.error(error?.message || t('canvas.project.importFailed'))
    }
  }
}

// 列表删除：确认后删除；删的是当前画布时自动切到剩余的第一个
function requestDeleteProject(item) {
  if (!item?.value) return
  if (taskPersistenceLocked.value) {
    window.$message?.warning(t('canvas.project.deleteLocked'))
    return
  }
  const name = String(item.label || '').replace(t('canvas.project.unsavedSuffix'), '')
  const nodeCount = item.nodeCount || 0
  window.$dialog.error({
    title: t('canvas.dialogs.deleteProjectTitle', { name }),
    content: nodeCount > 0
      ? t('canvas.dialogs.deleteProjectWithNodes', { n: nodeCount })
      : t('canvas.dialogs.deleteIrreversible'),
    positiveText: t('common.delete'),
    negativeText: t('common.cancel'),
    positiveButtonProps: { type: 'error' },
    negativeButtonProps: { quaternary: true },
    onPositiveClick: async () => {
      const request = beginProjectRequest()
      try {
        const deletedId = item.value
        const wasCurrent = deletedId === projectId.value
        const loaded = await deleteProject(deletedId, { activate: false })
        if (!isCurrentProjectRequest(request)) return
        if (wasCurrent) {
          abortProjectTasks(deletedId)
          if (!await applyLoadedProject(loaded, { request })) return
        }
        await refreshProjects(request)
        window.$message?.success(t('canvas.project.deleted'))
      } catch (error) {
        if (isCurrentProjectRequest(request)) {
          window.$message?.error(error?.message || t('canvas.project.deleteFailed'))
        }
      }
    },
  })
}

async function handleApiKeySelect(value) {
  if (taskPersistenceLocked.value) {
    window.$message?.warning(t('canvas.project.apiKeySwitchLocked'))
    return
  }
  const waitingNodeIds = nodes.value
    .filter((node) => {
      const task = node.data?.payload?.task
      return node.data?.status === NODE_STATUS.WAITING && (task?.taskId || task?.runId)
    })
    .map((node) => node.id)
  for (const nodeId of waitingNodeIds) {
    if (taskControllers.get(nodeId)?.projectId === projectId.value) abortNodeTask(nodeId)
  }
  await selectApiKey(value)
  for (const nodeId of waitingNodeIds) void resumeNodeTask(nodeId)
}

let promptDockAlignRetries = 0
function updatePromptDockPosition() {
  if (!selectedNodeId.value) {
    promptDockAlignRetries = 0
    promptDockStyle.value = { left: '-9999px', top: '-9999px' }
    nodeToolbarStyle.value = { left: '-9999px', top: '-9999px' }
    return
  }

  const nodeEl = document.querySelector(`.vue-flow__node[data-id="${selectedNodeId.value}"]`)
  const nodeRect = nodeEl?.getBoundingClientRect()
  if (!nodeRect) {
    // 选中当帧节点可能尚未挂到 DOM，最多再对齐几帧
    if (promptDockAlignRetries < 8) {
      promptDockAlignRetries += 1
      schedulePromptDockPositionUpdate()
    }
    return
  }
  promptDockAlignRetries = 0

  // 节点工具条：悬浮在选中节点上方；节点被底部提示词码头遮挡时，
  // 钳制到码头之上，避免工具条压进输入栏区域。
  // dock 底部固定距视口底 14px（见 promptDockStyle），用 offsetHeight 推导顶边——
  // 不读 getBoundingClientRect（dock 首次出现时当帧定位还是 -9999 旧值，会错钳到屏幕顶）
  const dockEl = document.querySelector('.canvas-prompt-dock')
  const dockTop = dockEl ? window.innerHeight - 14 - (dockEl.offsetHeight || 184) : null
  // 工具条含底部指向节点的箭头（约 55px 高），留出间隙让箭头尖停在节点上方
  let toolbarTop = Math.max(12, nodeRect.top - 62)
  if (dockTop != null && nodeRect.bottom > dockTop) {
    toolbarTop = Math.max(12, dockTop - 60)
  }
  nodeToolbarStyle.value = {
    left: `${nodeRect.left + nodeRect.width / 2}px`,
    top: `${toolbarTop}px`,
  }
  // 提示词码头：底部居中悬浮命令条（即梦/剪映式工作台布局）
  promptDockStyle.value = {
    left: '50%',
    top: 'auto',
    bottom: '14px',
  }
}

function handlePromptUpdate(value) {
  const node = selectedNode.value
  if (!node || running.value) return
  updateNodePayload(node.id, { prompt: value }, { userMutation: true })
}

async function handlePromptDockSubmit(payload) {
  const node = selectedNode.value
  // 拼接成片节点不走 AI 生成，由 @remerge 触发本地 FFmpeg 拼接
  if (node?.data?.payload?.videoKind === 'merge') return
  const promptText = String(payload?.prompt || '').trim()
  const hasWorkflow = Boolean(node?.data?.payload?.workflow)
  const isAssetNode = Boolean(node?.data?.payload?.assetKind)
  const hasResult = node?.data?.status === NODE_STATUS.SUCCESS
    && Boolean(node?.data?.payload?.parsedResults?.length || node?.data?.payload?.url)
  // 资产修订允许空指令（有默认润色提示）；流水线允许空指令
  if (!node || (!promptText && !hasWorkflow && !(isAssetNode && hasResult))) return

  const modelName = payload.modelName || node.data?.payload?.modelName || ''

  // 重新生成 / 资产修订：一律在当前节点原地更新，不再另开变体节点
  updateNodePayload(node.id, {
    prompt: promptText,
    modelName,
    endpointIndex: node.data?.payload?.endpointIndex || 0,
    params: {
      ...(node.data?.payload?.params || {}),
      ...(payload.params || {}),
    },
    error: '',
  }, { userMutation: true })
  nextTick(() => {
    schedulePromptDockPositionUpdate()
    scheduleGraphSave()
  })

  const canRun = payload.shouldRun && modelName && getApiKey()
  if (!canRun) {
    window.$message?.info(
      hasResult
        ? (modelName ? t('canvas.run.selectKeyToRun') : t('canvas.run.selectModelFirst'))
        : (modelName ? t('canvas.run.savedSelectKey') : t('canvas.run.savedSelectModel')),
    )
    return
  }

  await runNodeFromDock({
    ...node,
    data: {
      ...node.data,
      payload: {
        ...(node.data?.payload || {}),
        prompt: promptText,
        modelName,
        endpointIndex: node.data?.payload?.endpointIndex || 0,
        params: {
          ...(node.data?.payload?.params || {}),
          ...(payload.params || {}),
        },
        error: '',
      },
    },
  })
}

// 端点 schema 是否接收图片输入：全局/端点级字段含 image/images 类型，或端点显式声明 inputBindings
function endpointAcceptsImages(endpointPath) {
  const raw = modelData.value?.modelSchema
  let schema = {}
  try { schema = typeof raw === 'string' ? JSON.parse(raw) : (raw || {}) } catch { schema = {} }
  const ep = schema.endpointSchemas?.[endpointPath]
  const fields = [...(schema.input || []), ...(ep?.input || [])]
  return fields.some((field) => ['image', 'images'].includes(String(field?.type || '').toLowerCase()))
    || Boolean(ep?.inputBindings)
}

// 连线参考自动切换：上游连了图片节点、当前端点（如「文生图」）不收参考图、
// 模型另有可提交的图片端点（如「图片编辑」）→ 返回目标端点下标，否则 -1。
// 避免 Dock 已展示「参考内容」但运行时静默丢弃参考（生成出长相无关的新图）
function findReferenceCapableEndpoint(node) {
  if (!getIncomingNodes(node.id).some(({ node: source }) => source?.type === CANVAS_NODE_TYPES.IMAGE)) return -1
  const hasMediaField = (schemaFields.value || []).some((field) =>
    ['image', 'images'].includes(String(field?.type || '').toLowerCase()))
  if (hasMediaField) return -1
  return parsedEndpoints.value.findIndex((endpoint, index) => {
    if (index === selectedEndpointIndex.value) return false
    const resolvedPath = resolveEndpointPath(
      endpoint.path || '',
      modelData.value?.name,
      modelData.value?.providerCode || modelData.value?.factory,
    )
    if (isStreamEndpoint(endpoint) || !isCanvasSubmitEndpointMounted(resolvedPath)) return false
    return endpointAcceptsImages(endpoint.path)
  })
}

/**
 * 批量图片节点并发开跑：共用同一套模型 schema 快照，各节点独立 taskController，
 * 避免并行调用 runNodeFromDock 时互相顶掉 schemaRequestToken。
 */
async function runImageNodesConcurrently(nodesToRun) {
  const list = (nodesToRun || []).map((node) => getNodeById(node.id) || node).filter(Boolean)
  if (!list.length) return

  const modelName = list[0]?.data?.payload?.modelName || resolveDefaultImageModelName()
  if (!modelName) {
    window.$message?.info(t('canvas.run.selectModelFirst'))
    return
  }

  const model = await loadSingleModel(modelName)
  if (!model) {
    window.$message?.error(t('canvas.run.modelConfigMissing'))
    return
  }
  setupModel(model)
  selectedEndpointIndex.value = Number(list[0]?.data?.payload?.endpointIndex || 0)
  await nextTick()
  applyEndpointSchema(selectedEndpoint.value?.path || '/v1/chat/completions')
  await nextTick()

  const sharedSnapshot = {
    modelData: modelData.value,
    selectedEndpoint: selectedEndpoint.value,
    inputTransformSchema: inputTransformSchema.value,
    requestTypeSchema: requestTypeSchema.value,
    asyncModeSchema: asyncModeSchema.value,
    outputSchema: outputSchema.value,
    inputBindingsSchema: inputBindingsSchema.value,
    videoModes: videoModesSchema.value,
    schemaFields: [...schemaFields.value],
    baseFormData: { ...formData.value },
  }

  for (const node of list) {
    setTaskSetValue(startingNodeIds, node.id, true)
  }

  const results = await Promise.allSettled(list.map(async (nodeRef) => {
    const node = getNodeById(nodeRef.id) || nodeRef
    const work = beginTaskWork(node.id, projectId.value)
    updateNodeStatus(node.id, NODE_STATUS.RUNNING, { error: '' })
    try {
      const runResult = await runCanvasModelNode({
        node,
        apiKey: getApiKey(),
        apiBaseUrl: getApiBaseUrl(),
        modelData: sharedSnapshot.modelData,
        formData: {
          ...sharedSnapshot.baseFormData,
          ...(node.data?.payload?.params || {}),
        },
        selectedEndpoint: sharedSnapshot.selectedEndpoint,
        inputTransformSchema: sharedSnapshot.inputTransformSchema,
        requestTypeSchema: sharedSnapshot.requestTypeSchema,
        asyncModeSchema: sharedSnapshot.asyncModeSchema,
        outputSchema: sharedSnapshot.outputSchema,
        inputBindingsSchema: sharedSnapshot.inputBindingsSchema,
        videoModes: sharedSnapshot.videoModes,
        schemaFields: sharedSnapshot.schemaFields,
        applyInputTransform,
        signal: work.controller.signal,
        onTaskSubmitted: (taskLink) => persistSubmittedTask(work, taskLink),
      })
      if (runResult.pending) {
        if (isCurrentTaskWork(work)) await resumeNodeTask(node.id, work)
      } else if (isCurrentTaskWork(work)) {
        await persistCompletedTask(work)
      }
      return { id: node.id, ok: true }
    } catch (error) {
      if (error?.name !== 'AbortError' && isCurrentTaskWork(work)) {
        updateNodeStatus(node.id, NODE_STATUS.ERROR, {
          task: undefined,
          error: error?.message || t('canvas.run.failed'),
          notice: '',
        })
        await saveGraph(work.projectId, toGraph()).catch(() => {})
      }
      return { id: node.id, ok: false, error }
    } finally {
      if (getNodeById(node.id)?.data?.status === NODE_STATUS.RUNNING && taskControllers.get(node.id) === work) {
        updateNodeStatus(node.id, NODE_STATUS.IDLE)
      }
      if (taskControllers.get(node.id) === work) finishTaskWork(work)
    }
  }))

  const failed = results.filter((item) => item.status === 'rejected' || item.value?.ok === false).length
  const succeeded = list.length - failed
  if (succeeded > 0) {
    window.$message?.success(t('canvas.assets.batchRunDone', { n: succeeded, total: list.length }))
  }
  if (failed > 0) {
    window.$message?.warning(t('canvas.assets.batchRunPartialFail', { n: failed }))
  }
}

/**
 * 批量视频节点并发开跑：结构同图片并发；各节点独立 taskController + async 轮询。
 */
async function runVideoNodesConcurrently(nodesToRun) {
  const list = (nodesToRun || []).map((node) => getNodeById(node.id) || node).filter(Boolean)
  if (!list.length) return

  const modelName = list[0]?.data?.payload?.modelName || resolveDefaultVideoModelName()
  if (!modelName) {
    window.$message?.info(t('canvas.run.selectModelFirst'))
    return
  }

  const model = await loadSingleModel(modelName)
  if (!model) {
    window.$message?.error(t('canvas.run.modelConfigMissing'))
    return
  }
  setupModel(model)
  selectedEndpointIndex.value = Number(list[0]?.data?.payload?.endpointIndex || 0)
  await nextTick()
  applyEndpointSchema(selectedEndpoint.value?.path || '/v1/chat/completions')
  await nextTick()

  const sharedSnapshot = {
    modelData: modelData.value,
    selectedEndpoint: selectedEndpoint.value,
    inputTransformSchema: inputTransformSchema.value,
    requestTypeSchema: requestTypeSchema.value,
    asyncModeSchema: asyncModeSchema.value,
    outputSchema: outputSchema.value,
    inputBindingsSchema: inputBindingsSchema.value,
    videoModes: videoModesSchema.value,
    schemaFields: [...schemaFields.value],
    baseFormData: { ...formData.value },
  }

  for (const node of list) {
    setTaskSetValue(startingNodeIds, node.id, true)
  }

  const results = await Promise.allSettled(list.map(async (nodeRef) => {
    const node = getNodeById(nodeRef.id) || nodeRef
    const work = beginTaskWork(node.id, projectId.value)
    updateNodeStatus(node.id, NODE_STATUS.RUNNING, { error: '' })
    try {
      const runResult = await runCanvasModelNode({
        node,
        apiKey: getApiKey(),
        apiBaseUrl: getApiBaseUrl(),
        modelData: sharedSnapshot.modelData,
        formData: mergeFormDataWithNodeParams(
          node,
          node.data?.payload?.params || {},
          sharedSnapshot.baseFormData,
        ),
        selectedEndpoint: sharedSnapshot.selectedEndpoint,
        inputTransformSchema: sharedSnapshot.inputTransformSchema,
        requestTypeSchema: sharedSnapshot.requestTypeSchema,
        asyncModeSchema: sharedSnapshot.asyncModeSchema,
        outputSchema: sharedSnapshot.outputSchema,
        inputBindingsSchema: sharedSnapshot.inputBindingsSchema,
        videoModes: sharedSnapshot.videoModes,
        schemaFields: sharedSnapshot.schemaFields,
        applyInputTransform,
        signal: work.controller.signal,
        onTaskSubmitted: (taskLink) => persistSubmittedTask(work, taskLink),
      })
      if (runResult.pending) {
        if (isCurrentTaskWork(work)) await resumeNodeTask(node.id, work)
      } else if (isCurrentTaskWork(work)) {
        await persistCompletedTask(work)
      }
      return { id: node.id, ok: true }
    } catch (error) {
      if (error?.name !== 'AbortError' && isCurrentTaskWork(work)) {
        updateNodeStatus(node.id, NODE_STATUS.ERROR, {
          task: undefined,
          error: error?.message || t('canvas.run.failed'),
          notice: '',
        })
        await saveGraph(work.projectId, toGraph()).catch(() => {})
      }
      return { id: node.id, ok: false, error }
    } finally {
      if (getNodeById(node.id)?.data?.status === NODE_STATUS.RUNNING && taskControllers.get(node.id) === work) {
        updateNodeStatus(node.id, NODE_STATUS.IDLE)
      }
      if (taskControllers.get(node.id) === work) finishTaskWork(work)
    }
  }))

  const failed = results.filter((item) => item.status === 'rejected' || item.value?.ok === false).length
  const succeeded = list.length - failed
  if (succeeded > 0) {
    window.$message?.success(t('canvas.storyboard.batchRunDone', { n: succeeded, total: list.length }))
  }
  if (failed > 0) {
    window.$message?.warning(t('canvas.storyboard.batchRunPartialFail', { n: failed }))
  }
}

async function runNodeFromDock(node) {
  const schemaRequest = beginSchemaRequest(node.id)
  const work = beginTaskWork(node.id, projectId.value)
  const savedParams = snapshotNodeParams(node)
  formDataOwnerNodeId.value = ''
  setTaskSetValue(startingNodeIds, node.id, true)
  // 同步生成期间将节点置于 running：驱动卡片扫光、状态胶囊与连线流转动画
  updateNodeStatus(node.id, NODE_STATUS.RUNNING, { error: '' })
  try {
    const model = await loadSingleModel(node.data.payload.modelName)
    if (!isCurrentSchemaRequest(schemaRequest)) return
    if (!model) throw new Error(t('canvas.run.modelConfigMissing'))
    setupModel(model)
    selectedEndpointIndex.value = Number(node.data.payload?.endpointIndex || 0)
    await nextTick()
    if (!isCurrentSchemaRequest(schemaRequest)) return
    applyEndpointSchema(selectedEndpoint.value?.path || '/v1/chat/completions')
    await nextTick()
    if (!isCurrentSchemaRequest(schemaRequest)) return
    // 连线参考自动接入：上游连了图片而当前端点不收参考、模型另有图片端点时自动切换
    const referenceEndpointIndex = findReferenceCapableEndpoint(node)
    if (referenceEndpointIndex > -1) {
      selectedEndpointIndex.value = referenceEndpointIndex
      updateNodePayload(node.id, { endpointIndex: referenceEndpointIndex }, { userMutation: true })
      await nextTick()
      if (!isCurrentSchemaRequest(schemaRequest)) return
      applyEndpointSchema(selectedEndpoint.value?.path || '/v1/chat/completions')
      await nextTick()
      if (!isCurrentSchemaRequest(schemaRequest)) return
      window.$message?.info(t('canvas.run.referenceModeAutoSwitched', {
        mode: endpointOptions.value[referenceEndpointIndex]?.label || '',
      }))
    }
    formDataOwnerNodeId.value = schemaRequest.nodeId
    formData.value = mergeFormDataWithNodeParams(node, savedParams)

    const runSnapshot = {
      modelData: modelData.value,
      formData: { ...formData.value },
      selectedEndpoint: selectedEndpoint.value,
      inputTransformSchema: inputTransformSchema.value,
      requestTypeSchema: requestTypeSchema.value,
      asyncModeSchema: asyncModeSchema.value,
      outputSchema: outputSchema.value,
      inputBindingsSchema: inputBindingsSchema.value,
      videoModes: videoModesSchema.value,
      schemaFields: [...schemaFields.value],
    }
    const runResult = await runCanvasModelNode({
      node,
      apiKey: getApiKey(),
      apiBaseUrl: getApiBaseUrl(),
      ...runSnapshot,
      applyInputTransform,
      signal: work.controller.signal,
      onTaskSubmitted: (taskLink) => persistSubmittedTask(work, taskLink),
    })
    if (runResult.pending) {
      if (isCurrentTaskWork(work)) await resumeNodeTask(node.id, work)
    } else if (isCurrentTaskWork(work)) {
      await persistCompletedTask(work)
      if (isCurrentTaskController(work)) window.$message?.success(t('canvas.run.completed'))
    }
  } catch (error) {
    if (error?.name !== 'AbortError' && isCurrentTaskWork(work)) {
      updateNodeStatus(node.id, NODE_STATUS.ERROR, {
        task: undefined,
        error: error?.message || t('canvas.run.failed'),
        notice: node.data?.payload?.parsedResults?.length ? t('canvas.run.failedShowingLast') : '',
      })
      await saveGraph(work.projectId, toGraph()).catch(() => {})
      window.$message?.error(error?.message || t('canvas.run.failed'))
    }
  } finally {
    // 中止/中断且未进入其他状态时，复位 running 视觉
    if (getNodeById(node.id)?.data?.status === NODE_STATUS.RUNNING && taskControllers.get(node.id) === work) {
      updateNodeStatus(node.id, NODE_STATUS.IDLE)
    }
    if (taskControllers.get(node.id) === work) finishTaskWork(work)
  }
}

function handleNodeClick(event) {
  const nodeId = event.node?.id || ''
  clearViewportBusy()
  selectNode(nodeId)
  if (connectionMenu.value?.sourceNodeId !== nodeId) connectionMenu.value = null
  nextTick(schedulePromptDockPositionUpdate)
}

function handleEdgeClick(event) {
  selectEdge(event.edge?.id || '')
  connectionMenu.value = null
}

function handleSelectionChange({ nodes: selectedNodes = [], edges: selectedEdges = [] } = {}) {
  if (selectedNodes.length) {
    selectNode(selectedNodes.at(-1)?.id || '')
  } else if (!selectedEdges.length) {
    clearSelection()
  }
}

function handlePaneClick() {
  clearSelection()
  connectionMenu.value = null
}

// 选区拖拽松手后的 click：capture 阶段拦在 pane 之前，
// 否则 vue-flow 的 pane onClick 会 removeSelectedElements 清空选区
function handleWorkspaceClickCapture(event) {
  if (!suppressNextPaneClick) return
  suppressNextPaneClick = false
  event.stopPropagation()
}

function handleNodeDrag(event) {
  if (!isDragging.value) {
    isDragging.value = true
    canvasHistory.setInteracting(true)
    // 拖拽开始：点亮连接边的渐变流光
    const dragged = event?.nodes?.length ? event.nodes : (event?.node ? [event.node] : [])
    const ids = dragged.map((n) => n.id).filter(Boolean)
    if (ids.length) setEdgeGlow(ids)
  }
}

function handleNodeDragStop() {
  isDragging.value = false
  canvasHistory.setInteracting(false)
  dragTick.value += 1
  schedulePromptDockPositionUpdate()
  scheduleGraphSave() // 拖拽结束一次性保存
  // 流光延迟熄灭
  if (pulsingEdgeIds.value.size) scheduleEdgeGlowClear()
}

let clearViewportBusyTimer = 0
function clearViewportBusy() {
  if (clearViewportBusyTimer) {
    window.clearTimeout(clearViewportBusyTimer)
    clearViewportBusyTimer = 0
  }
  if (!viewportBusy.value) return
  viewportBusy.value = false
  schedulePromptDockPositionUpdate()
}

function handleMoveStart() {
  viewportBusy.value = true
  // vue-flow 在「按下但几乎没移动」时可能只发 move-start、不发 move-end，
  // 用 pointerup 兜底清掉 busy，避免资产提取工具条被永久藏住
  const onPointerEnd = () => {
    window.removeEventListener('pointerup', onPointerEnd, true)
    window.removeEventListener('pointercancel', onPointerEnd, true)
    clearViewportBusyTimer = window.setTimeout(clearViewportBusy, 0)
  }
  window.addEventListener('pointerup', onPointerEnd, true)
  window.addEventListener('pointercancel', onPointerEnd, true)
}

function handleMoveEnd() {
  clearViewportBusy()
  scheduleGraphSave()
}

function schedulePromptDockPositionUpdate() {
  requestPromptDockPositionUpdate()
}

function requestPromptDockPositionUpdate() {
  if (promptDockPositionFrame) return
  promptDockPositionFrame = window.requestAnimationFrame(() => {
    promptDockPositionFrame = 0
    updatePromptDockPosition()
  })
}

function handlePaneDoubleClick(event) {
  if (event.target?.closest?.('.vue-flow__node')) return
  if (event.target?.closest?.('.connection-drop-menu')) return

  const screenX = event?.clientX
  const screenY = event?.clientY
  if (screenX == null || screenY == null) return

  connectionMenu.value = {
    screenX,
    screenY,
    flow: screenToFlowCoordinate({ x: screenX, y: screenY }),
    side: 'right',
    anchorToSource: false,
    sourceNodeId: '',
    sourceType: '',
  }
}

function handleNodeQuickAdd(event) {
  const screenX = event?.screenX
  const screenY = event?.screenY
  if (!event?.nodeId || screenX == null || screenY == null) return

  const sourceNode = nodes.value.find((node) => node.id === event.nodeId)
  if (!sourceNode) return
  const side = event.side === 'left' ? 'left' : 'right'
  const sourceNodeElement = [...document.querySelectorAll('.vue-flow__node')]
    .find((element) => (element.dataset.id || element.getAttribute('data-id')) === event.nodeId)
  const handleRect = sourceNodeElement
    ?.querySelector(`.node-handle-plus.is-${side}`)
    ?.getBoundingClientRect()
  const anchorPoint = handleRect
    ? getCanvasQuickAddAnchorPoint(handleRect, side)
    : { x: screenX, y: screenY }

  connectionMenu.value = {
    screenX,
    screenY,
    flow: screenToFlowCoordinate(anchorPoint),
    side,
    anchorToSource: true,
    sourceNodeId: event.nodeId,
    sourceType: sourceNode.type,
  }
}

function getEventPoint(event) {
  const touch = event.changedTouches?.[0] || event.touches?.[0]
  return {
    x: event.clientX ?? touch?.clientX,
    y: event.clientY ?? touch?.clientY,
  }
}

function getHandleNodeId(handle) {
  const node = handle?.closest?.('.vue-flow__node')
  return node?.dataset?.id || node?.getAttribute?.('data-id') || ''
}

function getHandleSide(handle) {
  return handle?.dataset?.handleid ||
    handle?.getAttribute?.('data-handleid') ||
    (handle?.classList?.contains('is-left') ? 'left' : 'right')
}

function findNodeAtPoint(x, y) {
  return document
    .elementsFromPoint(x, y)
    .find((el) => el.closest?.('.vue-flow__node'))
    ?.closest('.vue-flow__node')
}

function attachFallbackConnectionListeners() {
  if (removeFallbackConnectionListeners) return

  let dragSource = null

  const handlePointerDown = (event) => {
    const handle = event.target?.closest?.('.node-handle-plus')
    const nodeId = getHandleNodeId(handle)
    if (!handle || !nodeId) return

    const point = getEventPoint(event)
    dragSource = {
      nodeId,
      handleId: getHandleSide(handle),
      startX: point.x,
      startY: point.y,
    }
  }

  const handlePointerUp = (event) => {
    if (!dragSource?.nodeId) return

    const point = getEventPoint(event)
    if (point.x == null || point.y == null) {
      dragSource = null
      return
    }

    const moved = Math.abs(point.x - dragSource.startX) > 5 || Math.abs(point.y - dragSource.startY) > 5
    if (!moved) {
      dragSource = null
      return
    }

    const targetNodeEl = findNodeAtPoint(point.x, point.y)
    const targetNodeId = targetNodeEl?.dataset?.id || targetNodeEl?.getAttribute?.('data-id')
    if (targetNodeId && targetNodeId !== dragSource.nodeId) {
      const sourceHandle = dragSource.handleId === 'left' ? 'left' : 'right'
      commitCanvasConnection({
        source: dragSource.nodeId,
        target: targetNodeId,
        sourceHandle,
        targetHandle: sourceHandle === 'left' ? 'right' : 'left',
      })
      dragSource = null
      return
    }

    const sourceNode = nodes.value.find((node) => node.id === dragSource.nodeId)
    if (sourceNode) {
      connectionMenu.value = {
        screenX: point.x,
        screenY: point.y,
        flow: screenToFlowCoordinate({ x: point.x, y: point.y }),
        side: dragSource.handleId === 'left' ? 'left' : 'right',
        anchorToSource: false,
        sourceNodeId: dragSource.nodeId,
        sourceType: sourceNode.type,
      }
    }
    dragSource = null
  }

  const resetDragSource = () => {
    dragSource = null
  }

  window.addEventListener('pointerdown', handlePointerDown, true)
  window.addEventListener('mousedown', handlePointerDown, true)
  window.addEventListener('pointerup', handlePointerUp, true)
  window.addEventListener('mouseup', handlePointerUp, true)
  window.addEventListener('pointercancel', resetDragSource, true)
  removeFallbackConnectionListeners = () => {
    window.removeEventListener('pointerdown', handlePointerDown, true)
    window.removeEventListener('mousedown', handlePointerDown, true)
    window.removeEventListener('pointerup', handlePointerUp, true)
    window.removeEventListener('mouseup', handlePointerUp, true)
    window.removeEventListener('pointercancel', resetDragSource, true)
  }
}

function handleConnectionMenuSelect(selection) {
  if (!connectionMenu.value) return

  // 菜单项可能是字符串（兼容）或 { type, workflow, label }
  const type = typeof selection === 'string' ? selection : selection?.type
  const workflow = typeof selection === 'object' ? selection?.workflow : ''
  const title = typeof selection === 'object' ? selection?.label : ''
  if (!type) return

  const menu = connectionMenu.value
  const nodeOptions = workflow ? { workflow, title } : {}

  // 选框句柄批量连接：新建节点 → 选区内所有兼容节点一起连上
  if (menu.selectionTypes?.length) {
    const position = {
      x: menu.side === 'right' ? menu.flow.x : menu.flow.x - CANVAS_NODE_WIDTH,
      y: menu.flow.y - 58,
    }
    // 新建节点不抢占选中态，等批量连接完成后再选中它
    const newNode = addNode(type, position, { ...nodeOptions, select: false })
    const representative = selectedConnectableNodes().find((node) => (
      menu.side === 'right'
        ? isConnectionAllowed(node.type, type)
        : isConnectionAllowed(type, node.type)
    ))
    if (representative) {
      onConnect(menu.side === 'right'
        ? { source: representative.id, target: newNode.id, sourceHandle: 'right', targetHandle: 'left' }
        : { source: newNode.id, target: representative.id, sourceHandle: 'right', targetHandle: 'left' })
    }
    clearSelection()
    selectNode(newNode.id)
    connectionMenu.value = null
    nextTick(scheduleGraphSave)
    return
  }

  const gap = menu.anchorToSource ? CONNECTED_NODE_GAP : 0
  const position = menu.sourceNodeId
    ? {
        x: menu.side === 'right'
          ? menu.flow.x + gap
          : menu.flow.x - CANVAS_NODE_WIDTH - gap,
        y: menu.flow.y - 58,
      }
    : {
        x: menu.flow.x - 115,
        y: menu.flow.y - 58,
      }

  if (menu.sourceNodeId) {
    addConnectedNode({
      sourceNodeId: menu.sourceNodeId,
      side: menu.side,
      type,
      position,
      ...nodeOptions,
    })
  } else {
    addNode(type, position, nodeOptions)
  }

  connectionMenu.value = null
  nextTick(scheduleGraphSave)
}

function handleDuplicateSelected() {
  duplicateSelected()
  nextTick(scheduleGraphSave)
}

// ── 选框句柄：从选区包围盒边缘批量拉线 ──
function selectedConnectableNodes() {
  return selectionToolbarNodes.value.filter((node) => node.type !== CANVAS_NODE_TYPES.GROUP)
}

function canSelectionConnectTo(side, targetNodeId) {
  const selected = selectedConnectableNodes()
  if (selected.some((node) => node.id === targetNodeId)) return false
  const target = nodes.value.find((node) => node.id === targetNodeId)
  if (!target) return false
  return selected.some((node) => side === 'right'
    ? isConnectionAllowed(node.type, target.type)
    : isConnectionAllowed(target.type, node.type))
}

function handleSelectionHandleConnect({ side, targetNodeId }) {
  const representative = selectedConnectableNodes()[0]
  if (!representative) return
  // 代表节点在多选中，onConnect 的 expandSelectionConnection 会展开成整组批量连接
  const connection = side === 'right'
    ? { source: representative.id, target: targetNodeId, sourceHandle: 'right', targetHandle: 'left' }
    : { source: targetNodeId, target: representative.id, sourceHandle: 'right', targetHandle: 'left' }
  const edge = onConnect(connection)
  if (edge) nextTick(scheduleGraphSave)
}

// 选框句柄拉到空白处：打开节点选择菜单，新建节点后批量连接整个选区
function handleSelectionConnectBlank({ side, screenX, screenY }) {
  const types = [...new Set(selectedConnectableNodes().map((node) => node.type))]
  if (!types.length) return
  connectionMenu.value = {
    screenX,
    screenY,
    flow: screenToFlowCoordinate({ x: screenX, y: screenY }),
    side,
    anchorToSource: false,
    sourceNodeId: '',
    sourceType: '',
    selectionTypes: types,
  }
}

// ── 选区空白处拖拽：移动整个选区（本版 vue-flow 未渲染 NodesSelection，自行实现）──
const selectionAreaRect = useSelectionRect(() => selectionToolbarNodes.value)
let selectionAreaDrag = null
let suppressNextPaneClick = false

function handleSelectionAreaPointerDown(event) {
  if (event.button !== 0) return
  const ids = selectedNodeIds.value
  if (ids.length < 2) return
  // 节点/句柄/连线/悬浮控件各自有交互，不接管
  if (event.target?.closest?.(
    '.vue-flow__node, .vue-flow__handle, .vue-flow__edge, .selection-handle, .selection-toolbar, '
    + '.connection-drop-menu, .canvas-prompt-dock, .vue-flow__minimap, .vue-flow__controls, .canvas-toolbar',
  )) return
  const rect = selectionAreaRect.value
  if (!rect) return
  const { clientX: x, clientY: y } = event
  if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return

  // 接管本次拖拽：stopPropagation 阻止 pane 收到 pointerdown
  // （pan-on-drag 不含左键时 pane 左键 = 框选，会 removeSelectedElements 清空选区）
  event.stopPropagation()
  selectionAreaDrag = { lastX: x, lastY: y, moved: false }
  window.addEventListener('pointermove', handleSelectionAreaMove)
  window.addEventListener('pointerup', handleSelectionAreaUp, { once: true })
}

function handleSelectionAreaMove(event) {
  const drag = selectionAreaDrag
  if (!drag) return
  const zoom = viewport.value.zoom || 1
  const dx = (event.clientX - drag.lastX) / zoom
  const dy = (event.clientY - drag.lastY) / zoom
  drag.lastX = event.clientX
  drag.lastY = event.clientY
  if (!drag.moved) {
    drag.moved = true
    isDragging.value = true
    canvasHistory.setInteracting(true)
    setEdgeGlow(selectedNodeIds.value)
  }
  const ids = new Set(selectedNodeIds.value)
  const updates = []
  for (const id of ids) {
    const node = findNode(id)
    if (!node) continue
    if (node.parentNode && ids.has(node.parentNode)) continue // 父级在选区内，随父级移动
    // 走 store 的 updateNodePositions（期望绝对坐标，内部自行减去父级偏移），
    // 由 store → v-model 正常回写，不直接改 nodes.value 避免与 store 状态打架
    const base = node.computedPosition || node.position || { x: 0, y: 0 }
    updates.push({
      id,
      position: { x: base.x + dx, y: base.y + dy },
      from: node.position,
      dimensions: node.dimensions,
      ...(node.parentNode ? { parentNode: node.parentNode } : {}),
    })
  }
  if (updates.length) updateNodePositions(updates, true, true)
}

function handleSelectionAreaUp() {
  window.removeEventListener('pointermove', handleSelectionAreaMove)
  const drag = selectionAreaDrag
  selectionAreaDrag = null
  if (!drag?.moved) return
  suppressNextPaneClick = true // 拖拽结束后的 click 不能清空选区
  isDragging.value = false
  canvasHistory.setInteracting(false)
  dragTick.value += 1
  scheduleGraphSave()
  if (pulsingEdgeIds.value.size) scheduleEdgeGlowClear()
}

function handleGroupSelected() {
  if (groupSelectedNodes()) scheduleGraphSave()
}

function resolveVideoNodeUrl(node) {
  if (node?.type !== CANVAS_NODE_TYPES.VIDEO) return ''
  const payload = node.data?.payload || {}
  const first = payload.parsedResults?.[0]
  if (typeof first === 'string' && first.trim()) return first.trim()
  return first?.url || first?.video_url || first?.output_url || payload.url || ''
}

/** 镜头顺序：shotNumber → 纵向位置 → 横向位置 */
function sortVideosForMerge(videoNodes) {
  return [...videoNodes].sort((a, b) => {
    const an = Number(a.data?.payload?.shotNumber || 0)
    const bn = Number(b.data?.payload?.shotNumber || 0)
    if (an && bn && an !== bn) return an - bn
    if (an && !bn) return -1
    if (!an && bn) return 1
    const ay = a.position?.y || 0
    const by = b.position?.y || 0
    if (ay !== by) return ay - by
    return (a.position?.x || 0) - (b.position?.x || 0)
  })
}

/** 跨场淡化用场景键：优先地点，其次场景名 */
function resolveShotSceneKey(shotNode) {
  const payload = shotNode?.data?.payload || {}
  const key = payload.shotLocation || payload.shotScene || ''
  return String(key || '').trim() || null
}

function resolveVideoSceneKey(videoNode, shotById) {
  const payload = videoNode?.data?.payload || {}
  const direct = payload.shotLocation || payload.shotScene || ''
  if (String(direct || '').trim()) return String(direct).trim()
  const shotId = payload.shotSourceNodeId
  if (!shotId) return null
  const shot = shotById?.get?.(shotId) || findNode(shotId) || nodes.value.find((n) => n.id === shotId)
  return resolveShotSceneKey(shot)
}

function buildMergeClipsForVideos(orderedVideos, shotById) {
  return orderedVideos.map((video) => {
    const shotId = video.data?.payload?.shotSourceNodeId
    const shot = shotById?.get?.(shotId) || (shotId ? (findNode(shotId) || nodes.value.find((n) => n.id === shotId)) : null)
    return {
      lines: shot ? extractDialoguesFromShotNode(shot) : [],
      sceneKey: resolveVideoSceneKey(video, shotById),
    }
  })
}

async function runMergeJob(mergeNodeId, orderedSources, options = {}) {
  const urls = orderedSources.map((node) => resolveVideoNodeUrl(node)).filter(Boolean)
  if (urls.length < 2) {
    window.$message?.warning(t('canvas.merge.needVideos'))
    return false
  }
  mergeVideosWorking.value = true
  updateNodeStatus(mergeNodeId, NODE_STATUS.RUNNING, {
    notice: options.burnSubtitles
      ? t('canvas.merge.workingWithSubs')
      : t('canvas.merge.working'),
    error: '',
  })
  scheduleSaveGraph(projectId.value, () => toGraph())
  try {
    const result = await mergeCanvasVideos(urls, {
      burnSubtitles: Boolean(options.burnSubtitles),
      clips: Array.isArray(options.clips) ? options.clips : undefined,
    })
    updateNodeStatus(mergeNodeId, NODE_STATUS.SUCCESS, {
      url: result.url,
      parsedResults: [result.url],
      result: result.url,
      resultType: 'video',
      notice: '',
      error: '',
      mergeDuration: result.duration,
      mergeClips: result.clips,
      mergeSourceNodeIds: orderedSources.map((node) => node.id),
      mergeBurnedSubtitles: Boolean(result.burnedSubtitles),
      videoKind: 'merge',
    })
    updateNodeData(mergeNodeId, {
      title: t('canvas.merge.nodeTitle', { n: result.clips }),
    })
    window.$message?.success(
      result.burnedSubtitles
        ? t('canvas.merge.doneWithSubs', { n: result.clips })
        : t('canvas.merge.done', { n: result.clips }),
    )
    scheduleSaveGraph(projectId.value, () => toGraph())
    return true
  } catch (error) {
    updateNodeStatus(mergeNodeId, NODE_STATUS.ERROR, {
      error: error?.message || t('canvas.merge.failed'),
      notice: '',
      videoKind: 'merge',
    })
    window.$message?.error(error?.message || t('canvas.merge.failed'))
    scheduleSaveGraph(projectId.value, () => toGraph())
    return false
  } finally {
    mergeVideosWorking.value = false
  }
}

async function handleBatchStoryboardMerge() {
  if (mergeVideosWorking.value) return
  const ownerId = selectedNode.value?.id
  if (!ownerId) return

  const shots = collectShotNodesByOwner(ownerId)
  if (!shots.length) {
    window.$message?.warning(t('canvas.storyboard.expandEmpty'))
    return
  }

  const candidates = collectShotVideoNodes(shots).filter((node) => (
    node.data?.payload?.videoKind !== 'merge'
    && Boolean(resolveVideoNodeUrl(node))
  ))
  const ordered = sortVideosForMerge(candidates)
  if (ordered.length < 2) {
    window.$message?.warning(t('canvas.storyboard.mergeNeedVideos'))
    return
  }

  const branchNodes = [...shots, ...ordered]
  const maxRight = Math.max(...branchNodes.map((node) => (
    (node.position?.x || 0) + (node.dimensions?.width || node.width || 260)
  )))
  const minLeft = Math.min(...branchNodes.map((node) => node.position?.x || 0))
  const bottom = Math.max(...branchNodes.map((node) => (
    (node.position?.y || 0) + (node.dimensions?.height || node.height || 220)
  )))
  const parentNode = ordered.every((node) => node.parentNode === ordered[0].parentNode)
    ? ordered[0].parentNode
    : undefined

  const defaults = getNodeDefaults(CANVAS_NODE_TYPES.VIDEO)
  const mergeNode = addNode(CANVAS_NODE_TYPES.VIDEO, {
    x: (minLeft + maxRight) / 2 - 130,
    y: bottom + 96,
  }, {
    parentNode,
    extent: ordered[0].extent,
    select: true,
    data: {
      ...defaults,
      title: t('canvas.merge.nodeTitle', { n: ordered.length }),
      status: NODE_STATUS.RUNNING,
      payload: {
        ...defaults.payload,
        videoKind: 'merge',
        shotOwnerNodeId: ownerId,
        mergeSourceNodeIds: ordered.map((node) => node.id),
        prompt: '',
        resultType: 'video',
        parsedResults: [],
        url: '',
        error: '',
        notice: burnSubtitlesOnMerge.value
          ? t('canvas.merge.workingWithSubs')
          : t('canvas.merge.working'),
      },
      updatedAt: Date.now(),
    },
  })

  for (const source of ordered) {
    appendEdge({
      source: source.id,
      target: mergeNode.id,
      sourceHandle: 'right',
      targetHandle: 'left',
    }, { source: 'system' })
  }

  const shotById = new Map(shots.map((shot) => [shot.id, shot]))
  const subtitleClips = buildMergeClipsForVideos(ordered, shotById)

  layoutStoryboardBranch(ownerId, { fit: false })
  scheduleSaveGraph(projectId.value, () => toGraph())
  await runMergeJob(mergeNode.id, ordered, {
    burnSubtitles: burnSubtitlesOnMerge.value,
    clips: subtitleClips,
  })
  layoutStoryboardBranch(ownerId, { fit: false })
  nextTick(() => fitSelected())
}

async function handleMergeSelectedVideos() {
  if (mergeVideosWorking.value) return
  const candidates = selectionToolbarNodes.value.filter((node) => Boolean(resolveVideoNodeUrl(node)))
  if (candidates.length < 2) {
    window.$message?.warning(t('canvas.merge.needVideos'))
    return
  }
  const ordered = sortVideosForMerge(candidates)

  const maxRight = Math.max(...ordered.map((node) => (
    (node.position?.x || 0) + (node.dimensions?.width || node.width || 260)
  )))
  const avgY = ordered.reduce((sum, node) => sum + (node.position?.y || 0), 0) / ordered.length
  const parentNode = ordered.every((node) => node.parentNode === ordered[0].parentNode)
    ? ordered[0].parentNode
    : undefined

  const defaults = getNodeDefaults(CANVAS_NODE_TYPES.VIDEO)
  const mergeNode = addNode(CANVAS_NODE_TYPES.VIDEO, {
    x: maxRight + 96,
    y: avgY,
  }, {
    parentNode,
    extent: ordered[0].extent,
    select: true,
    data: {
      ...defaults,
      title: t('canvas.merge.nodeTitle', { n: ordered.length }),
      status: NODE_STATUS.RUNNING,
      payload: {
        ...defaults.payload,
        videoKind: 'merge',
        mergeSourceNodeIds: ordered.map((node) => node.id),
        prompt: '',
        resultType: 'video',
        parsedResults: [],
        url: '',
        error: '',
        notice: t('canvas.merge.working'),
      },
      updatedAt: Date.now(),
    },
  })

  for (const source of ordered) {
    appendEdge({
      source: source.id,
      target: mergeNode.id,
      sourceHandle: 'right',
      targetHandle: 'left',
    }, { source: 'system' })
  }
  scheduleSaveGraph(projectId.value, () => toGraph())
  await runMergeJob(mergeNode.id, ordered, {
    burnSubtitles: burnSubtitlesOnMerge.value,
    clips: buildMergeClipsForVideos(ordered),
  })
  nextTick(() => fitSelected())
}

async function handleRemergeDockNode() {
  const mergeNode = selectedNode.value
  if (!mergeNode || mergeNode.data?.payload?.videoKind !== 'merge') return
  if (mergeVideosWorking.value) return

  const incoming = getIncomingNodes(mergeNode.id)
    .map(({ node }) => node)
    .filter((node) => Boolean(resolveVideoNodeUrl(node)))
  const ordered = sortVideosForMerge(incoming)
  if (ordered.length < 2) {
    window.$message?.warning(t('canvas.merge.needVideos'))
    return
  }
  await runMergeJob(mergeNode.id, ordered, {
    burnSubtitles: burnSubtitlesOnMerge.value,
    clips: buildMergeClipsForVideos(ordered),
  })
}

function handleUngroupSelected() {
  const groupId = selectionToolbarNodes.value[0]?.id
  if (groupId && ungroupNode(groupId)) scheduleGraphSave()
}

function handleGroupLayout(direction) {
  const groupId = selectionToolbarNodes.value[0]?.id
  if (groupId && layoutGroup(groupId, direction)) {
    dragTick.value += 1
    scheduleGraphSave()
  }
}

function handleAutoLayout() {
  if (!applyAutoLayout()) return
  scheduleGraphSave()
  nextTick(fitCanvas)
}

async function requestDeleteSelection() {
  const nodeIds = new Set(selectedNodes.value.map((node) => node.id))
  if (selectedNode.value) nodeIds.add(selectedNode.value.id)
  if (!nodeIds.size && selectedEdgeId.value) {
    const currentProjectId = projectId.value
    const beforeGraph = toGraph()
    deleteSelectedGraphItems()
    const afterGraph = toGraph()
    const deletionIntentSaved = await recordPendingGraphDeletion(currentProjectId, beforeGraph, afterGraph)
    void saveGraph(currentProjectId, afterGraph).catch((error) => {
      window.$message?.error(deletionIntentSaved
        ? t('canvas.dialogs.deletePendingSave')
        : (error?.message || t('canvas.dialogs.deleteSaveFailed')))
    })
    return
  }
  if (!nodeIds.size) return

  const selected = nodes.value.filter((node) => nodeIds.has(node.id))
  const hasActiveTask = selected.some((node) =>
    startingNodeIds.value.has(node.id) || ['running', 'waiting'].includes(node.data?.status),
  )
  const isSingleGroup = selected.length === 1 && selected[0]?.type === CANVAS_NODE_TYPES.GROUP
  const downstreamCount = collectDownstreamNodeIds(nodeIds).size
  // 用可变对象承接勾选，避免 dialog content 不重渲导致受控 checkbox 不同步
  const deleteOptions = { includeDownstream: false }
  const baseText = hasActiveTask
    ? t('canvas.dialogs.deleteActiveTaskContent')
    : isSingleGroup
      ? t('canvas.dialogs.deleteGroupContent')
      : t('canvas.dialogs.deleteIrreversible')

  window.$dialog.error({
    title: nodeIds.size > 1 ? t('canvas.dialogs.deleteNodesTitle', { n: nodeIds.size }) : t('canvas.dialogs.deleteNodeTitle'),
    content: () => h('div', { class: 'canvas-delete-dialog' }, [
      h('p', { class: 'canvas-delete-dialog__text' }, baseText),
      !isSingleGroup
        ? h(NCheckbox, {
            defaultChecked: false,
            onUpdateChecked: (value) => { deleteOptions.includeDownstream = value },
          }, {
            default: () => downstreamCount > 0
              ? t('canvas.dialogs.deleteWithDownstream', { n: downstreamCount })
              : t('canvas.dialogs.deleteWithDownstreamEmpty'),
          })
        : null,
    ]),
    positiveText: t('common.delete'),
    negativeText: t('common.cancel'),
    positiveButtonProps: { type: 'error' },
    negativeButtonProps: { quaternary: true },
    onPositiveClick: async () => {
      const currentProjectId = projectId.value
      const beforeGraph = toGraph()
      const purgeIds = new Set(nodeIds)
      if (deleteOptions.includeDownstream) {
        for (const id of collectDownstreamNodeIds(nodeIds)) purgeIds.add(id)
      }
      for (const nodeId of purgeIds) abortNodeTask(nodeId)
      deleteSelectedGraphItems({ includeDownstream: deleteOptions.includeDownstream })
      const afterGraph = toGraph()
      const deletionIntentSaved = await recordPendingGraphDeletion(currentProjectId, beforeGraph, afterGraph)
      try {
        await saveGraph(currentProjectId, afterGraph)
      } catch (error) {
        window.$message?.error(deletionIntentSaved
          ? t('canvas.dialogs.deletePendingSave')
          : (error?.message || t('canvas.dialogs.deleteSaveFailed')))
      }
    },
  })
}

async function saveCanvasNow() {
  if (!projectId.value || isSwitchingProject.value) return
  try {
    await saveGraph(projectId.value, toGraph())
    window.$message?.success(t('canvas.project.saved'))
  } catch (error) {
    window.$message?.error(error?.message || t('canvas.project.saveFailed'))
  }
}

function handleCanvasKeydown(event) {
  // Ctrl/⌘+S：保存画布（输入框里也要拦截，避免浏览器「另存网页」）
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
    event.preventDefault()
    void saveCanvasNow()
    return
  }

  const target = event.target
  const isEditable = target?.isContentEditable ||
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName)
  if (isEditable) return

  if (event.key === 'Escape') {
    clearSelection()
    connectionMenu.value = null
    return
  }

  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
    event.preventDefault()
    if (event.shiftKey) performRedo()
    else performUndo()
    return
  }

  if (event.ctrlKey && event.key.toLowerCase() === 'y') {
    event.preventDefault()
    performRedo()
    return
  }

  if ((event.key === 'Delete' || event.key === 'Backspace') && hasSelection.value) {
    event.preventDefault()
    requestDeleteSelection()
    return
  }

  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'd' && hasSelection.value) {
    event.preventDefault()
    duplicateSelected()
    nextTick(scheduleGraphSave)
    return
  }

  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
    event.preventDefault()
    selectAllNodes()
    return
  }

  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'g') {
    event.preventDefault()
    if (event.shiftKey) handleUngroupSelected()
    else handleGroupSelected()
    return
  }

  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'c' && hasSelection.value) {
    event.preventDefault()
    copySelected()
    return
  }

  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'v') {
    const pasted = pasteCopied()
    if (pasted.length) {
      event.preventDefault()
      nextTick(scheduleGraphSave)
    }
    return
  }

  if (event.key === '0') {
    event.preventDefault()
    fitCanvas()
    return
  }

  if (event.key.toLowerCase() === 'f' && hasSelection.value) {
    event.preventDefault()
    fitSelected()
  }
}

function handleTitleUpdate(title) {
  if (!selectedNode.value) return
  updateNodeData(selectedNode.value.id, { title }, { userMutation: true })
}

function handlePayloadUpdate(patch) {
  if (!selectedNode.value) return
  updateNodePayload(selectedNode.value.id, patch, { userMutation: true })
}

async function handleModelNameUpdate(modelName) {
  const nodeId = selectedNode.value?.id
  if (!nodeId) return
  const option = modelOptions.value.find((item) => item.value === modelName)
  if (option?.disabled) {
    window.$message?.warning(t('canvas.model.submitUnavailable'))
    return
  }
  const schemaRequest = beginSchemaRequest(nodeId)
  formDataOwnerNodeId.value = ''
  updateNodePayload(nodeId, {
    modelName,
    endpointIndex: 0,
    params: buildGlobalParamsForNodeType(selectedNode.value?.type, globalGenerationDefaults),
    error: '',
  }, { userMutation: true })
  rememberPickedModel(NODE_MODEL_TYPE_MAP[selectedNode.value?.type], modelName)
  selectedEndpointIndex.value = 0
  await loadNodeModelSchema(schemaRequest)
  if (!isCurrentSchemaRequest(schemaRequest)) return
}

async function handleEndpointIndexUpdate(index) {
  const nodeId = selectedNode.value?.id
  if (!nodeId || formDataOwnerNodeId.value !== nodeId) return
  const option = endpointOptions.value.find((item) => item.value === index)
  if (option?.disabled) {
    window.$message?.warning(t('canvas.model.endpointUnavailable'))
    return
  }
  const schemaRequest = beginSchemaRequest(nodeId)
  const savedParams = snapshotNodeParams(selectedNode.value)
  formDataOwnerNodeId.value = ''
  selectedEndpointIndex.value = index
  updateNodePayload(nodeId, { endpointIndex: index }, { userMutation: true })
  await nextTick()
  if (!isCurrentSchemaRequest(schemaRequest)) return
  if (selectedEndpoint.value?.path) {
    applyEndpointSchema(selectedEndpoint.value.path)
    await nextTick()
    if (!isCurrentSchemaRequest(schemaRequest)) return
    formDataOwnerNodeId.value = schemaRequest.nodeId
    formData.value = mergeFormDataWithNodeParams(selectedNode.value, savedParams)
  }
}

function handleFormDataUpdate(nextFormData) {
  const nodeId = selectedNode.value?.id
  if (!nodeId || formDataOwnerNodeId.value !== nodeId) return
  detachResultOwnership(nodeId)
  formData.value = nextFormData
}

/** 应用 schema 默认值前先快照节点 params，避免 watch 把默认值写回冲掉镜头时长等 */
function snapshotNodeParams(node) {
  return { ...(node?.data?.payload?.params || {}) }
}

function mergeFormDataWithNodeParams(node, savedParams = {}, schemaDefaults = null) {
  const defaults = { ...(schemaDefaults || formData.value) }
  const merged = { ...defaults, ...savedParams }
  const shotId = node?.data?.payload?.shotSourceNodeId
  if (!shotId) return merged

  const shotDur = Number(getNodeById(shotId)?.data?.payload?.shotDuration)
  if (!Number.isFinite(shotDur) || shotDur <= 0) return merged

  const durationField = schemaFields.value.find((field) => (
    field.key === 'duration' || field.key === 'durationSeconds'
  ))
  const key = durationField?.key || 'duration'
  const current = Number(merged[key])
  const schemaDefault = Number(defaults[key])
  // 缺失或仍是 schema 默认（含被默认值冲掉的情况）时，回填镜头时长
  if (Number.isFinite(current) && current !== schemaDefault) return merged

  let next = Math.round(shotDur)
  const min = Number(durationField?.min)
  const max = Number(durationField?.max)
  if (Number.isFinite(min)) next = Math.max(min, next)
  if (Number.isFinite(max)) next = Math.min(max, next)
  merged[key] = next
  return merged
}

async function loadNodeModelSchema(schemaRequest) {
  if (!isCurrentSchemaRequest(schemaRequest)) return
  const node = selectedNode.value
  const modelName = node?.data?.payload?.modelName
  if (!modelName) {
    modelData.value = {}
    schemaFields.value = []
    formDataOwnerNodeId.value = schemaRequest.nodeId
    formData.value = {}
    return
  }

  const savedParams = snapshotNodeParams(node)
  const model = await loadSingleModel(modelName)
  if (!isCurrentSchemaRequest(schemaRequest)) return
  if (!model) return
  setupModel(model)
  selectedEndpointIndex.value = Number(node.data.payload?.endpointIndex || 0)
  await nextTick()
  if (!isCurrentSchemaRequest(schemaRequest)) return
  // 先断开 owner，避免 initFormData 默认值经 watch 写回节点、冲掉镜头 duration
  formDataOwnerNodeId.value = ''
  applyEndpointSchema(selectedEndpoint.value?.path || '/v1/chat/completions')
  await nextTick()
  if (!isCurrentSchemaRequest(schemaRequest)) return
  formDataOwnerNodeId.value = schemaRequest.nodeId
  formData.value = mergeFormDataWithNodeParams(node, savedParams)
}

async function handleRunNode() {
  const node = selectedNode.value
  if (!node) return
  await runNodeFromDock(node)
}

// 追踪各节点持有的本地素材 object URL，便于替换/删除/卸载时统一释放，避免泄漏
const assetObjectUrls = new Map()
function trackAssetUrl(nodeId, url) {
  if (!nodeId || !url || typeof url !== 'string' || !url.startsWith('blob:')) return
  const prev = assetObjectUrls.get(nodeId)
  if (prev && prev !== url) URL.revokeObjectURL(prev)
  assetObjectUrls.set(nodeId, url)
}
function releaseAssetUrl(nodeId) {
  const url = assetObjectUrls.get(nodeId)
  if (url) {
    URL.revokeObjectURL(url)
    assetObjectUrls.delete(nodeId)
  }
}

// 上传图片本地 blob 预览 + localFile 兜底，同时后台落盘服务端换取持久 URL（刷新不丢）
async function persistUploadedAsset(nodeId, file) {
  try {
    const url = await uploadFileToServer(file)
    if (!findNode(nodeId)) return
    updateNodePayload(nodeId, { url, sourceType: 'upload' }, { userMutation: true })
  } catch {
    // 上传失败保留本地预览（仅当前会话有效，刷新需重新上传）
  }
}

async function persistUploadedReference(nodeId, refId, file) {
  try {
    const url = await uploadFileToServer(file)
    const node = findNode(nodeId)
    if (!node) return
    const list = Array.isArray(node.data?.payload?.uploadedReferences)
      ? [...node.data.payload.uploadedReferences]
      : []
    const index = list.findIndex((item) => item?.id === refId)
    if (index < 0) return
    const prev = list[index]
    const previewUrl = (prev?.previewUrl && String(prev.previewUrl).startsWith('blob:'))
      ? prev.previewUrl
      : (prev?.url && String(prev.url).startsWith('blob:') ? prev.url : '')
    // 保留 blob 作缩略图预览；持久 url 供刷新后与请求使用（勿立刻 revoke）
    list[index] = {
      id: refId,
      url,
      previewUrl: previewUrl || undefined,
      name: prev?.name || file.name || '',
      localFile: prev?.localFile instanceof File ? prev.localFile : file,
    }
    updateNodePayload(nodeId, { uploadedReferences: list }, { userMutation: true })
  } catch {
    // 保留本地预览；刷新前需重新上传
  }
}

function appendUploadedReference(node, file) {
  const previewUrl = URL.createObjectURL(file)
  const refId = `upload_${crypto.randomUUID?.() || `${Date.now()}_${Math.random().toString(36).slice(2)}`}`
  const list = Array.isArray(node.data?.payload?.uploadedReferences)
    ? [...node.data.payload.uploadedReferences]
    : []
  list.push({
    id: refId,
    url: previewUrl,
    previewUrl,
    name: file.name || '',
    localFile: file,
  })
  updateNodePayload(node.id, { uploadedReferences: list }, { userMutation: true })
  void persistUploadedReference(node.id, refId, file)
}

/** 参考条「上传」：图片/视频节点追加参考图（不覆盖节点主图/成片） */
async function handleReferenceUpload(file) {
  const node = selectedNode.value
  if (!node || !file) return
  if (node.type === CANVAS_NODE_TYPES.VIDEO) {
    if (node.data?.payload?.videoKind === 'merge') return
    appendUploadedReference(node, file)
    return
  }
  if (node.type === CANVAS_NODE_TYPES.IMAGE) {
    appendUploadedReference(node, file)
  }
}

/** 标题栏「添加参考」：仅空图片节点写入本节点主图 */
async function handleAssetUpload(file) {
  const node = selectedNode.value
  if (!node || node.type !== CANVAS_NODE_TYPES.IMAGE || !file) return
  const previewUrl = URL.createObjectURL(file)
  trackAssetUrl(node.id, previewUrl)
  updateNodePayload(node.id, {
    url: previewUrl,
    localFile: file,
    name: file.name,
    sourceType: 'local',
  }, { userMutation: true })
  void persistUploadedAsset(node.id, file)
}

function handleRemoveUploadedReference(refId) {
  const node = selectedNode.value
  if (!node || !refId) return
  if (node.type !== CANVAS_NODE_TYPES.IMAGE && node.type !== CANVAS_NODE_TYPES.VIDEO) return
  const list = Array.isArray(node.data?.payload?.uploadedReferences)
    ? [...node.data.payload.uploadedReferences]
    : []
  const index = list.findIndex((item) => item?.id === refId)
  if (index < 0) return
  const prev = list[index]
  for (const key of ['previewUrl', 'url']) {
    const value = prev?.[key]
    if (value && String(value).startsWith('blob:')) URL.revokeObjectURL(value)
  }
  list.splice(index, 1)
  updateNodePayload(node.id, { uploadedReferences: list }, { userMutation: true })
}

// 画布级粘贴/拖入图片：落点直接创建图片节点，走同一上传链路
const extractMediaFiles = (fileList) =>
  [...(fileList || [])].filter((f) => f && /^image\//.test(f.type || ''))

function createImageNodeFromFile(file, flowPosition) {
  const node = addNode(CANVAS_NODE_TYPES.IMAGE, flowPosition, { select: false })
  const previewUrl = URL.createObjectURL(file)
  trackAssetUrl(node.id, previewUrl)
  updateNodePayload(node.id, {
    url: previewUrl,
    localFile: file,
    name: file.name,
    sourceType: 'local',
  }, { userMutation: true })
  void persistUploadedAsset(node.id, file)
  return node
}

function handlePanePaste(event) {
  if (event.target?.closest?.('input, textarea, [contenteditable="true"]')) return
  const files = extractMediaFiles(event.clipboardData?.files)
  if (!files.length) return
  event.preventDefault()
  const flow = screenToFlowCoordinate({ x: event.clientX || window.innerWidth / 2, y: event.clientY || window.innerHeight / 2 })
  files.forEach((file, index) => createImageNodeFromFile(file, { x: flow.x + index * 32, y: flow.y + index * 32 }))
}

function handlePaneDrop(event) {
  const files = extractMediaFiles(event.dataTransfer?.files)
  if (!files.length) return
  event.preventDefault()
  const flow = screenToFlowCoordinate({ x: event.clientX, y: event.clientY })
  files.forEach((file, index) => createImageNodeFromFile(file, { x: flow.x + index * 32, y: flow.y + index * 32 }))
}

</script>

<style scoped lang="scss">
.ai-canvas-page {
  width: 100%;
  height: 100vh;
  display: flex;
  overflow: hidden;
  background: var(--cf-bg-page);
}

.canvas-workspace {
  position: relative;
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;

  // 画布表面的品牌微光：柔和径向渐变，随主题令牌变化
  &::before {
    content: '';
    position: absolute;
    inset: 0;
    z-index: 0;
    pointer-events: none;
    background:
      radial-gradient(860px 400px at 16% -4%, color-mix(in srgb, var(--cf-brand) 5%, transparent), transparent 62%),
      radial-gradient(720px 360px at 92% 104%, color-mix(in srgb, var(--cf-brand) 4%, transparent), transparent 60%);
  }
}

.canvas-flow {
  position: relative;
  z-index: 1;
  flex: 1;
  min-height: 0;
  background: transparent;

  :deep(.vue-flow__transformationpane) {
    will-change: transform;
  }
}

:deep(.vue-flow__pane) {
  cursor: grab;

  &:active {
    cursor: grabbing;
  }
}

:deep(.vue-flow__node) {
  cursor: grab;

  &:active {
    cursor: grabbing;
  }
}

// 默认节点宽；用户拖动手柄写入的 inline width/height 会覆盖这里
:deep(.vue-flow__node-textNode),
:deep(.vue-flow__node-imageNode),
:deep(.vue-flow__node-videoNode) {
  width: 260px;
}

// 按住 Ctrl：小手变箭头，进入框选
.canvas-workspace.is-select-armed {
  :deep(.vue-flow__pane),
  :deep(.vue-flow__pane:active),
  :deep(.vue-flow__node),
  :deep(.vue-flow__node:active),
  :deep(.canvas-node),
  :deep(.text-content) {
    cursor: default;
  }
}

:deep(.vue-flow__selection) {
  border: 1px solid color-mix(in srgb, var(--cf-brand) 45%, transparent);
  background: color-mix(in srgb, var(--cf-brand) 6%, transparent);
}

// 本版 vue-flow 不渲染 NodesSelection 矩形，选区整体拖拽由
// handleSelectionAreaPointerDown 自行实现（见 script）



:deep(.vue-flow__connection-path) {
  stroke: var(--cf-brand);
  stroke-width: 2;
  stroke-dasharray: 6 4;
}

:deep(.vue-flow__node.selected .canvas-node .node-card),
:deep(.vue-flow__node.selected .canvas-group-node) {
  border-color: var(--cf-brand);
  box-shadow: 0 0 0 1px var(--cf-brand-soft-strong), var(--cf-shadow-lg);
}

:deep(.vue-flow__controls) {
  overflow: hidden;
  border: 1px solid var(--cf-border);
  border-radius: 10px;
  background: color-mix(in srgb, var(--cf-bg-elevated) 95%, transparent);
  box-shadow: var(--cf-shadow-md);
}

:deep(.vue-flow__controls-button) {
  width: 32px;
  height: 32px;
  border-bottom-color: var(--cf-border);
  background: transparent;
  color: var(--cf-text-secondary);
}

:deep(.vue-flow__controls-button:hover) {
  background: var(--cf-brand-soft);
  color: var(--cf-brand);
}

:deep(.vue-flow__minimap) {
  overflow: hidden;
  border: 1px solid var(--cf-border);
  border-radius: 10px;
  background: color-mix(in srgb, var(--cf-bg-subtle) 92%, var(--cf-bg-elevated));
  box-shadow: var(--cf-shadow-md);
}

:deep(.vue-flow__minimap-node) {
  opacity: 0.95;
}

.empty-canvas-hint {
  position: absolute;
  z-index: 4;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 30px 38px;
  border: 1px solid var(--cf-border);
  border-radius: 18px;
  background: color-mix(in srgb, var(--cf-bg-elevated) 95%, transparent);
  box-shadow: var(--cf-shadow-lg);
  pointer-events: none;
  color: var(--cf-text-tertiary);
  text-align: center;

  .empty-hint-icon {
    width: 46px;
    height: 46px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    margin-bottom: 2px;
    border-radius: 13px;
    background: var(--cf-brand-soft);
    color: var(--cf-brand);
    box-shadow: 0 6px 16px color-mix(in srgb, var(--cf-brand) 24%, transparent);
  }

  strong {
    color: var(--cf-text-primary);
    font-size: 16px;
    font-weight: 850;
    letter-spacing: -0.01em;
  }

  span {
    font-size: 13px;
  }

  .empty-hint-keys {
    display: flex;
    align-items: center;
    gap: 8px 16px;
    flex-wrap: wrap;
    justify-content: center;
    margin-top: 8px;
    padding-top: 14px;
    border-top: 1px solid var(--cf-border);
    font-size: 11.5px;
    color: var(--cf-text-tertiary);
  }

  .hint-key {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  kbd {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 20px;
    height: 19px;
    padding: 0 6px;
    border: 1px solid var(--cf-border-strong);
    border-bottom-width: 2px;
    border-radius: 5px;
    background: var(--cf-bg-subtle);
    color: var(--cf-text-secondary);
    font-family: inherit;
    font-size: 10.5px;
    font-weight: 750;
    line-height: 1;
  }
}

@media (max-width: 1100px) {
  .ai-canvas-page {
    height: auto;
    min-height: 100vh;
    flex-direction: column;
  }
}

.canvas-delete-dialog {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.canvas-delete-dialog__text {
  margin: 0;
  line-height: 1.55;
}

// ── 新建画布弹窗（卡片式；n-modal 内容 teleport 到 body，需 :deep） ──
// 宽度由 n-modal 的 style prop 控制（card 预设自带内联宽度，CSS 会被覆盖）
:deep(.create-canvas-modal) {
  border-radius: var(--cf-radius-lg);
  background: var(--cf-bg-elevated);
  border: 1px solid var(--cf-border);
  box-shadow: var(--cf-shadow-lg);

  .n-card-header {
    padding: 16px 20px 8px;
    font-size: 15px;
    font-weight: 650;
  }

  .n-card__content {
    padding: 8px 20px 4px;
  }

  .n-card__footer {
    padding: 12px 20px 16px;
  }

  .create-canvas-body {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .create-canvas-label {
    font-size: 12px;
    font-weight: 600;
    color: var(--cf-text-secondary);
  }

  .create-canvas-footer {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
  }
}
</style>

<style lang="scss">
@use './styles/markdown-body.scss';
</style>
