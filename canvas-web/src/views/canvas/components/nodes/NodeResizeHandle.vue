<template>
  <button
    v-if="selected"
    type="button"
    class="node-resize-handle nodrag nopan"
    :title="title"
    :aria-label="title"
    @pointerdown="onPointerDown"
  />
</template>

<script setup>
import { inject, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { useVueFlow } from '@vue-flow/core'

const props = defineProps({
  id: { type: String, required: true },
  selected: { type: Boolean, default: false },
  minWidth: { type: Number, default: 180 },
  minHeight: { type: Number, default: 120 },
})

const { t } = useI18n()
const title = t('canvas.nodeToolbar.resize')
const { updateNode, updateNodeInternals, viewport } = useVueFlow()
const resizeSession = inject('canvasNodeResizeSession', null)

let dragging = null

function onPointerDown(event) {
  if (event.button !== 0) return
  event.preventDefault()
  event.stopPropagation()

  const nodeEl = event.currentTarget?.closest?.('.vue-flow__node')
  const rect = nodeEl?.getBoundingClientRect()
  if (!rect) return

  const zoom = viewport.value?.zoom || 1
  dragging = {
    startX: event.clientX,
    startY: event.clientY,
    startW: rect.width / zoom,
    startH: rect.height / zoom,
  }
  resizeSession?.begin?.()
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp, { once: true })
  window.addEventListener('pointercancel', onPointerUp, { once: true })
}

function onPointerMove(event) {
  if (!dragging) return
  const zoom = viewport.value?.zoom || 1
  const width = Math.max(props.minWidth, dragging.startW + (event.clientX - dragging.startX) / zoom)
  const height = Math.max(props.minHeight, dragging.startH + (event.clientY - dragging.startY) / zoom)
  updateNode(props.id, (node) => ({
    style: {
      ...(node.style || {}),
      width: `${Math.round(width)}px`,
      height: `${Math.round(height)}px`,
    },
  }))
}

function onPointerUp() {
  window.removeEventListener('pointermove', onPointerMove)
  if (!dragging) return
  dragging = null
  updateNodeInternals([props.id])
  resizeSession?.end?.()
}

onBeforeUnmount(() => {
  window.removeEventListener('pointermove', onPointerMove)
  if (dragging) {
    dragging = null
    resizeSession?.end?.()
  }
})
</script>

<style scoped lang="scss">
.node-resize-handle {
  position: absolute;
  right: 2px;
  bottom: 2px;
  z-index: 6;
  width: 14px;
  height: 14px;
  padding: 0;
  border: 0;
  border-radius: 3px;
  background:
    linear-gradient(135deg, transparent 0 46%, var(--cf-border-strong) 46% 54%, transparent 54% 70%, var(--cf-border-strong) 70% 78%, transparent 78%);
  cursor: nwse-resize;
  opacity: 0.72;
  pointer-events: auto;

  &:hover {
    opacity: 1;
    background:
      linear-gradient(135deg, transparent 0 46%, var(--cf-brand) 46% 54%, transparent 54% 70%, var(--cf-brand) 70% 78%, transparent 78%);
  }
}
</style>
