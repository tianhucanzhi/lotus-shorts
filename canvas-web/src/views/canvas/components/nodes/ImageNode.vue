<template>
  <div
    class="canvas-node media-node image-node"
    :class="[statusClass, { 'is-selected': selected }]"
    data-tour-role="image"
  >
    <div class="node-outside-head">
      <span class="node-type-icon"><svg-icon icon="tabler:photo" /></span>
      <NodeTitle :id="id" :title="data.title || $t('canvas.nodeTypes.image')" />
      <span v-if="displayStatus !== 'idle'" class="node-status-dot" aria-hidden="true"></span>
    </div>
    <div class="node-card media-card" :class="{ 'has-media': showMedia }">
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
        <svg-icon icon="tabler:eye" />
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

      <img
        v-if="showMedia"
        class="node-media-fill"
        :src="imageUrl"
        :alt="data.title || $t('canvas.imageNode.resultAlt')"
        draggable="false"
        @dblclick.stop="handlePreview"
      />
      <div v-else class="node-media-empty">
        <span class="empty-icon"><svg-icon icon="tabler:photo" /></span>
        <p>{{ data.payload?.prompt || $t('canvas.imageNode.emptyHint') }}</p>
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
import { computed, inject } from 'vue'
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

const status = computed(() => props.data.status || 'idle')
const imageUrl = computed(() => {
  const payload = props.data.payload || {}
  const first = payload.parsedResults?.[0]
  if (typeof first === 'string') return first
  if (first?.b64_json) return `data:image/png;base64,${first.b64_json}`
  return first?.url || first?.image_url || payload.url || ''
})
const downloadUrl = computed(() => {
  const value = imageUrl.value
  if (!value || value.startsWith('blob:') || value.startsWith('data:')) return value || ''
  try {
    const url = new URL(value, window.location.origin)
    return ['http:', 'https:'].includes(url.protocol) ? url.href : ''
  } catch {
    return ''
  }
})
const downloadName = computed(() => props.data.payload?.name || props.data.title || 'canvas-image')
const isLocalImageUnavailable = computed(() => (
  props.data.payload?.sourceType === 'local' && !imageUrl.value
))
const displayStatus = computed(() => {
  return isLocalImageUnavailable.value ? 'expired' : status.value
})
const statusClass = computed(() => `is-${displayStatus.value}`)
const showMedia = computed(() => Boolean(imageUrl.value) && !['unavailable', 'expired'].includes(displayStatus.value))
const modelName = computed(() => props.data.payload?.modelName || '')
const statusText = computed(() => {
  const notice = props.data.payload?.notice
  if (isLocalImageUnavailable.value) return t('canvas.imageNode.localExpired')
  if (displayStatus.value === 'running') return t('canvas.nodeStatus.running')
  if (displayStatus.value === 'waiting') return notice || t('canvas.nodeStatus.waiting')
  if (displayStatus.value === 'success') return t('canvas.nodeStatus.success')
  if (displayStatus.value === 'unavailable') return notice || t('canvas.nodeStatus.unavailable')
  if (displayStatus.value === 'expired') return notice || t('canvas.nodeStatus.expired')
  if (displayStatus.value === 'error') return notice || props.data.payload?.error || t('canvas.nodeStatus.error')
  return ''
})

const quickAdd = inject('canvasQuickAdd', null)
const openPreview = inject('canvasPreview', null)

function handlePreview() {
  if (imageUrl.value) openPreview?.({ url: imageUrl.value, type: 'image' })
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
</style>
