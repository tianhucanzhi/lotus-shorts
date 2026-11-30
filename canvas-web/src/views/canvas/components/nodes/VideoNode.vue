<template>
  <div
    class="canvas-node media-node video-node"
    :class="[statusClass, { 'is-selected': selected }]"
    :data-tour-role="isMergeNode ? 'merge' : 'video'"
  >
    <div class="node-outside-head">
      <span class="node-type-icon"><svg-icon :icon="isMergeNode ? 'tabler:movie' : 'tabler:video'" /></span>
      <NodeTitle :id="id" :title="data.title || $t('canvas.nodeTypes.video')" />
      <span v-if="durationLabel" class="node-duration">{{ durationLabel }}</span>
      <span
        v-if="isMergeNode"
        class="workflow-chip"
        :style="{ color: '#0ea5e9', background: 'color-mix(in srgb, #0ea5e9 16%, transparent)' }"
      >{{ $t('canvas.merge.chip') }}</span>
      <span v-if="status !== 'idle'" class="node-status-dot" aria-hidden="true"></span>
    </div>
    <div class="node-card media-card is-video" :class="{ 'has-media': showMedia }">
      <button
        v-if="showMedia"
        type="button"
        class="node-card-icon-btn node-card-preview nodrag nopan"
        :title="$t('canvas.nodeToolbar.preview')"
        :aria-label="$t('canvas.nodeToolbar.preview')"
        @click.stop="handlePreview"
        @mousedown.stop
        @pointerdown.stop
      >
        <svg-icon icon="tabler:arrows-maximize" />
      </button>

      <div class="node-card-actions">
        <a
          v-if="showMedia && downloadUrl"
          class="node-card-icon-btn nodrag nopan"
          :href="downloadUrl"
          :download="downloadName"
          target="_blank"
          rel="noopener noreferrer"
          :title="$t('common.download')"
          :aria-label="$t('common.download')"
          @click.stop
          @mousedown.stop
          @pointerdown.stop
        >
          <svg-icon icon="tabler:download" />
        </a>
        <NodeCardDelete :id="id" :selected="selected" />
      </div>

      <!-- 不挂原生 controls：整块可拖节点；播放/暂停用中间按钮，完整控件走左上角预览 -->
      <video
        v-if="showMedia"
        ref="videoEl"
        class="node-media-fill"
        :src="videoUrl"
        preload="metadata"
        playsinline
        draggable="false"
        @loadedmetadata="handleLoadedMetadata"
        @durationchange="handleLoadedMetadata"
        @play="playing = true"
        @pause="playing = false"
        @ended="playing = false"
        @dblclick.stop.prevent="handlePreview"
      />

      <button
        v-if="showMedia"
        type="button"
        class="node-video-play nodrag nopan"
        :class="{ 'is-playing': playing }"
        :title="playing ? $t('canvas.videoNode.pause') : $t('canvas.videoNode.play')"
        :aria-label="playing ? $t('canvas.videoNode.pause') : $t('canvas.videoNode.play')"
        @click.stop="handleTogglePlay"
        @mousedown.stop
        @pointerdown.stop
      >
        <svg-icon :icon="playing ? 'tabler:player-pause' : 'tabler:player-play'" />
      </button>

      <div v-else-if="!showMedia" class="node-media-empty">
        <span class="empty-icon"><svg-icon icon="tabler:video" /></span>
        <p>{{ data.payload?.prompt || (data.payload?.taskId ? $t('canvas.videoNode.taskLabel', { id: data.payload.taskId }) : $t('canvas.videoNode.emptyHint')) }}</p>
      </div>
      <div v-if="modelName || statusText" class="node-overlay-bottom">
        <span v-if="modelName" class="node-model-pill">{{ modelName }}</span>
        <span v-if="statusText" class="node-status-pill">{{ statusText }}</span>
      </div>
    </div>
    <NodeHandlePlus side="left" @quick-add="handleQuickAdd" />
    <NodeHandlePlus side="right" @quick-add="handleQuickAdd" />
    <NodeResizeHandle :id="id" :selected="selected" :min-width="160" :min-height="140" />
  </div>
</template>

<script setup>
import { computed, inject, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import NodeHandlePlus from '../NodeHandlePlus.vue'
import NodeCardDelete from './NodeCardDelete.vue'
import NodeResizeHandle from './NodeResizeHandle.vue'
import NodeTitle from './NodeTitle.vue'

const { t } = useI18n()

const props = defineProps({
  id: { type: String, required: true },
  data: { type: Object, required: true },
  selected: { type: Boolean, default: false },
})

const videoEl = ref(null)
const playing = ref(false)
/** 从 media 元数据读到的实际时长（秒）；优先于 payload 声明值展示 */
const measuredDuration = ref(0)

const status = computed(() => props.data.status || 'idle')
const statusClass = computed(() => `is-${status.value}`)
const isMergeNode = computed(() => props.data.payload?.videoKind === 'merge')
const videoUrl = computed(() => {
  const payload = props.data.payload || {}
  const first = payload.parsedResults?.[0]
  if (typeof first === 'string') return first
  return first?.url || first?.video_url || first?.output_url || payload.url || ''
})
const showMedia = computed(() => Boolean(videoUrl.value) && !['unavailable', 'expired'].includes(status.value))
const downloadUrl = computed(() => {
  const value = videoUrl.value
  if (!value || value.startsWith('blob:') || value.startsWith('data:')) return value || ''
  try {
    const url = new URL(value, window.location.origin)
    return ['http:', 'https:'].includes(url.protocol) ? url.href : ''
  } catch {
    return ''
  }
})
const downloadName = computed(() => props.data.payload?.name || props.data.title || 'canvas-video')
const modelName = computed(() => props.data.payload?.modelName || '')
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

function resolveDeclaredDuration() {
  const payload = props.data.payload || {}
  const params = payload.params || {}
  const candidates = [
    payload.mergeDuration,
    params.duration,
    params.durationSeconds,
    payload.shotDuration,
    payload.duration,
  ]
  for (const value of candidates) {
    const n = Number(value)
    if (Number.isFinite(n) && n > 0) return n
  }
  return 0
}

function formatDurationSeconds(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0))
  if (!total) return ''
  if (total < 60) return `${total}s`
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

const durationLabel = computed(() => {
  const seconds = measuredDuration.value > 0 ? measuredDuration.value : resolveDeclaredDuration()
  return formatDurationSeconds(seconds)
})

const quickAdd = inject('canvasQuickAdd', null)
const openPreview = inject('canvasPreview', null)

watch(videoUrl, () => {
  playing.value = false
  measuredDuration.value = 0
})

function handleLoadedMetadata() {
  const el = videoEl.value
  const dur = Number(el?.duration)
  if (Number.isFinite(dur) && dur > 0) measuredDuration.value = dur
}

function handlePreview() {
  if (videoUrl.value) openPreview?.({ url: videoUrl.value, type: 'video' })
}

async function handleTogglePlay() {
  const el = videoEl.value
  if (!el) return
  if (!el.paused) {
    el.pause()
    playing.value = false
    return
  }
  try {
    await el.play()
    playing.value = true
  } catch {
    // 自动播放受限时仍打开放大预览
    handlePreview()
  }
}

function handleQuickAdd(event) {
  quickAdd?.({
    ...event,
    nodeId: props.id,
  })
}
</script>

<style scoped lang="scss">
@use './node-shared.scss';

.node-duration {
  flex-shrink: 0;
  margin-left: 2px;
  padding: 0 5px;
  border-radius: 6px;
  background: var(--cf-bg-subtle);
  color: var(--cf-text-tertiary);
  font-size: 11px;
  font-weight: 650;
  line-height: 18px;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.01em;
}

.workflow-chip {
  max-width: 72px;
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

.node-video-play {
  position: absolute;
  top: 50%;
  left: 50%;
  z-index: 4;
  width: 52px;
  height: 52px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 1px solid rgba(255, 255, 255, 0.22);
  border-radius: 999px;
  background: rgba(18, 18, 20, 0.62);
  color: rgba(255, 255, 255, 0.96);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
  transform: translate(-50%, -50%);
  cursor: pointer;
  backdrop-filter: blur(8px);
  transition: background 0.13s ease, transform 0.13s ease, opacity 0.13s ease;

  svg {
    width: 22px;
    height: 22px;
  }

  &:not(.is-playing) svg {
    margin-left: 2px;
  }

  &:hover {
    background: rgba(18, 18, 20, 0.78);
    transform: translate(-50%, -50%) scale(1.04);
  }

  // 播放中弱化中间按钮，避免挡画面；悬停卡片时再显出便于暂停
  &.is-playing {
    opacity: 0;
  }
}

.video-node:hover .node-video-play.is-playing {
  opacity: 1;
}
</style>
