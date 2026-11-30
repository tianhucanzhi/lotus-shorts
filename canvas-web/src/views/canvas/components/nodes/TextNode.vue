<template>
  <div
    ref="rootEl"
    class="canvas-node text-node"
    :class="[statusClass, { 'is-selected': selected, 'is-expanded': expanded }]"
    :data-tour-role="tourRole || undefined"
  >
    <div class="node-outside-head">
      <span class="node-type-icon" :style="workflowIconStyle">
        <svg-icon :icon="nodeTypeIcon" />
      </span>
      <NodeTitle :id="id" :title="data.title || $t('canvas.nodeTypes.text')" />
      <span
        v-if="workflowPreset"
        class="workflow-chip"
        :style="{ color: workflowPreset.accent, background: `color-mix(in srgb, ${workflowPreset.accent} 16%, transparent)` }"
      >{{ $t(workflowPreset.labelKey) }}</span>
      <span
        v-else-if="shotKind === 'shot'"
        class="workflow-chip"
        :style="{ color: shotAccent, background: `color-mix(in srgb, ${shotAccent} 16%, transparent)` }"
      >{{ shotChipLabel }}</span>
      <span
        v-else-if="assetKindLabelKey"
        class="workflow-chip"
        :style="{ color: assetAccent, background: `color-mix(in srgb, ${assetAccent} 16%, transparent)` }"
      >{{ $t(assetKindLabelKey) }}</span>
      <span v-if="status !== 'idle'" class="node-status-dot" aria-hidden="true"></span>
    </div>
    <div class="node-card text-card" :class="{ 'has-status': Boolean(statusText) }">
      <NodeCardDelete :id="id" :selected="selected" />
      <div class="node-card-body" :class="{ 'is-expanded': expanded }" @dblclick.stop="openExpanded">
        <template v-if="expanded">
          <div
            class="text-content-wrap nodrag nowheel"
            @mousedown.stop
            @pointerdown.stop
            @wheel.stop
          >
            <div
              v-if="text"
              class="text-content canvas-md-body is-full nowheel"
              v-html="htmlContent"
            />
            <div
              v-else
              class="text-content is-empty is-full nowheel"
            >{{ preview }}</div>
          </div>
        </template>
        <n-popover
          v-else
          trigger="hover"
          placement="top"
          :delay="280"
          :disabled="!showFullPreview"
          :z-index="2700"
          :style="{ maxWidth: '280px' }"
        >
          <template #trigger>
            <div class="text-content-wrap">
              <div
                v-if="text"
                ref="contentEl"
                class="text-content canvas-md-body"
                v-html="htmlContent"
              />
              <div
                v-else
                ref="contentEl"
                class="text-content is-empty"
              >{{ preview }}</div>
            </div>
          </template>
          <div class="text-node-pop">
            <div class="text-node-pop-text canvas-md-body" v-html="htmlContent" />
          </div>
        </n-popover>
      </div>
      <span v-if="statusText" class="node-status-pill">{{ statusText }}</span>
    </div>
    <NodeHandlePlus side="left" @quick-add="handleQuickAdd" />
    <NodeHandlePlus side="right" @quick-add="handleQuickAdd" />
    <NodeResizeHandle :id="id" :selected="selected" :min-width="180" :min-height="120" />
  </div>
</template>

<script setup>
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import NodeHandlePlus from '../NodeHandlePlus.vue'
import NodeCardDelete from './NodeCardDelete.vue'
import NodeResizeHandle from './NodeResizeHandle.vue'
import NodeTitle from './NodeTitle.vue'
import { getWorkflowPreset, WORKFLOW_IDS } from '../../constants/workflowPresets.js'
import { getAssetKindAccent, getAssetKindLabelKey } from '../../utils/parseAssetExtract.js'
import { getShotAccent } from '../../utils/parseStoryboardBreak.js'
import { renderMarkdown } from '../../utils/renderMarkdown.js'

const { t } = useI18n()

const props = defineProps({
  id: { type: String, required: true },
  data: { type: Object, required: true },
  selected: { type: Boolean, default: false },
})

const status = computed(() => props.data.status || 'idle')
const statusClass = computed(() => `is-${status.value}`)
const workflowPreset = computed(() => getWorkflowPreset(props.data.payload?.workflow))
const assetKind = computed(() => props.data.payload?.assetKind || '')
const assetKindLabelKey = computed(() => getAssetKindLabelKey(assetKind.value))
const assetAccent = computed(() => props.data.payload?.assetAccent || getAssetKindAccent(assetKind.value))
const shotKind = computed(() => props.data.payload?.shotKind || '')
const shotAccent = computed(() => props.data.payload?.shotAccent || getShotAccent())
const tourRole = computed(() => {
  const workflow = props.data.payload?.workflow
  if (workflow === WORKFLOW_IDS.SCRIPT_REWRITE || workflow === 'script_rewrite') return 'script'
  if (workflow === WORKFLOW_IDS.ASSET_EXTRACT || workflow === 'asset_extract') return 'asset-extract'
  if (workflow === WORKFLOW_IDS.STORYBOARD_BREAK || workflow === 'storyboard_break') return 'storyboard'
  if (shotKind.value === 'shot') return 'shot'
  if (assetKind.value === 'character') return 'character'
  if (assetKind.value === 'scene') return 'scene'
  if (assetKind.value === 'prop') return 'prop'
  return ''
})
const shotChipLabel = computed(() => {
  const n = Number(props.data.payload?.shotNumber || 0)
  const duration = props.data.payload?.shotDuration
  if (n && duration) return t('canvas.storyboard.shotChipWithDuration', { n, duration })
  if (n) return t('canvas.storyboard.shotChip', { n })
  return t('canvas.storyboard.shot')
})
const nodeTypeIcon = computed(() => {
  if (workflowPreset.value?.icon) return workflowPreset.value.icon
  if (shotKind.value === 'shot') return 'tabler:clapperboard'
  if (assetKind.value === 'character') return 'tabler:user'
  if (assetKind.value === 'scene') return 'tabler:building-estate'
  if (assetKind.value === 'prop') return 'tabler:diamond'
  return 'tabler:text-caption'
})
const workflowIconStyle = computed(() => {
  const accent = workflowPreset.value?.accent
    || (shotKind.value === 'shot' ? shotAccent.value : '')
    || (assetKind.value ? assetAccent.value : '')
  if (!accent) return undefined
  return {
    color: accent,
    background: `color-mix(in srgb, ${accent} 14%, transparent)`,
  }
})
const text = computed(() => {
  const payload = props.data.payload || {}
  const value = payload.parsedResults?.[0] ?? payload.result ?? payload.prompt
  return typeof value === 'string' ? value : ''
})
const preview = computed(() => text.value || t('canvas.textNode.emptyHint'))
const htmlContent = computed(() => (text.value ? renderMarkdown(text.value) : ''))
const statusText = computed(() => {
  const notice = props.data.payload?.notice
  if (status.value === 'running') return t('canvas.nodeStatus.running')
  if (status.value === 'waiting') return notice || t('canvas.nodeStatus.waiting')
  if (status.value === 'success') return t('canvas.nodeStatus.success')
  if (status.value === 'unavailable') return notice || t('canvas.nodeStatus.unavailable')
  if (status.value === 'expired') return notice || t('canvas.nodeStatus.expired')
  if (status.value === 'error') return notice || props.data.payload?.error || t('canvas.nodeStatus.error')
  return ''
})

const quickAdd = inject('canvasQuickAdd', null)
const rootEl = ref(null)
const expanded = ref(false)
const contentEl = ref(null)
const isTruncated = ref(false)
const showFullPreview = computed(() => Boolean(text.value) && isTruncated.value)

let resizeObserver = null

function measureTruncation() {
  const el = contentEl.value
  if (!el || !text.value || expanded.value) {
    isTruncated.value = false
    return
  }
  isTruncated.value = el.scrollHeight > el.clientHeight + 1
}

function bindContentObserver() {
  resizeObserver?.disconnect()
  if (typeof ResizeObserver === 'undefined' || !contentEl.value) return
  resizeObserver = new ResizeObserver(() => measureTruncation())
  resizeObserver.observe(contentEl.value)
}

function openExpanded() {
  if (!text.value) return
  expanded.value = true
}

function closeExpanded() {
  if (!expanded.value) return
  expanded.value = false
}

function handleOutsidePointerDown(event) {
  if (!expanded.value) return
  const target = event.target
  if (rootEl.value?.contains(target)) return
  // 悬停浮层在 teleport 外，点浮层也不关
  if (target?.closest?.('.n-popover, .n-popover__content')) return
  closeExpanded()
}

function handleEscape(event) {
  if (event.key === 'Escape') closeExpanded()
}

function bindExpandedListeners() {
  window.addEventListener('pointerdown', handleOutsidePointerDown, true)
  window.addEventListener('keydown', handleEscape, true)
}

function unbindExpandedListeners() {
  window.removeEventListener('pointerdown', handleOutsidePointerDown, true)
  window.removeEventListener('keydown', handleEscape, true)
}

function handleQuickAdd(event) {
  quickAdd?.({
    ...event,
    nodeId: props.id,
  })
}

watch(expanded, async (value) => {
  if (value) {
    isTruncated.value = false
    bindExpandedListeners()
    return
  }
  unbindExpandedListeners()
  await nextTick()
  bindContentObserver()
  measureTruncation()
})

watch(text, async () => {
  if (expanded.value) return
  await nextTick()
  bindContentObserver()
  measureTruncation()
})

watch(() => props.selected, (selected) => {
  if (!selected) closeExpanded()
})

onMounted(async () => {
  await nextTick()
  bindContentObserver()
  measureTruncation()
})

onBeforeUnmount(() => {
  unbindExpandedListeners()
  resizeObserver?.disconnect()
  resizeObserver = null
})
</script>

<style scoped lang="scss">
@use './node-shared.scss';

.workflow-chip {
  max-width: 88px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin-left: 2px;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 750;
  line-height: 1.5;
}

.text-content-wrap {
  width: 100%;
  display: block;
}

.text-content {
  width: 100%;
  margin: 0;
  cursor: grab;

  &.is-empty {
    white-space: pre-wrap;
    color: var(--cf-text-tertiary);
  }

  &.is-full {
    max-height: min(420px, 55vh);
    overflow: auto;
    cursor: default;
  }
}

.node-card-body.is-expanded {
  :deep(.text-content) {
    max-height: min(420px, 55vh);
    overflow: auto;
  }
}

.text-node-pop-text {
  max-height: 360px;
  overflow: auto;
  font-size: 12.5px;
  line-height: 1.65;
}
</style>
