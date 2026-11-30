<template>
  <div v-if="visible" class="selection-toolbar" :style="style">
    <span>{{ $t('canvas.toolbar.nodeCount', { n: count }) }}</span>
    <button v-if="assetCount > 0" type="button" class="is-accent" @click="$emit('batch-images')">
      <svg-icon icon="tabler:photo-ai" />
      {{ $t('canvas.assets.batchAction', { n: assetCount }) }}
    </button>
    <button type="button" @click="$emit('duplicate')">
      <svg-icon icon="tabler:copy" />
      {{ $t('common.copy') }}
    </button>
    <button v-if="canGroup" type="button" @click="$emit('group')">
      <svg-icon icon="tabler:category" />
      {{ $t('canvas.selection.group') }}
    </button>
    <button
      v-if="canMergeVideos"
      type="button"
      class="is-accent"
      :disabled="merging"
      @click="$emit('merge-videos')"
    >
      <svg-icon icon="tabler:movie" />
      {{ merging ? $t('canvas.merge.working') : $t('canvas.merge.action', { n: mergeableVideoCount }) }}
    </button>
    <template v-if="isSingleGroup">
      <button type="button" @click="$emit('ungroup')">
        <svg-icon icon="tabler:category-minus" />
        {{ $t('canvas.selection.ungroup') }}
      </button>
      <button type="button" @click="$emit('layout-horizontal')">
        <svg-icon icon="tabler:layout-columns" />
        {{ $t('canvas.selection.layoutHorizontal') }}
      </button>
      <button type="button" @click="$emit('layout-vertical')">
        <svg-icon icon="tabler:layout-rows" />
        {{ $t('canvas.selection.layoutVertical') }}
      </button>
    </template>
    <button type="button" @click="$emit('delete')">
      <svg-icon icon="tabler:trash" />
      {{ $t('common.delete') }}
    </button>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { CANVAS_NODE_TYPES } from '../constants/nodeTypes'
import { useSelectionRect } from '../composables/useSelectionRect'

const props = defineProps({
  nodes: { type: Array, default: () => [] },
  merging: { type: Boolean, default: false },
})

defineEmits(['duplicate', 'group', 'ungroup', 'layout-horizontal', 'layout-vertical', 'delete', 'batch-images', 'merge-videos'])

function videoNodeUrl(node) {
  if (node?.type !== CANVAS_NODE_TYPES.VIDEO) return ''
  const payload = node.data?.payload || {}
  const first = payload.parsedResults?.[0]
  if (typeof first === 'string' && first.trim()) return first.trim()
  return first?.url || first?.video_url || first?.output_url || payload.url || ''
}

const count = computed(() => props.nodes.length)
const assetCount = computed(() => props.nodes.filter((node) => node?.data?.payload?.assetKind).length)
const mergeableVideoCount = computed(() => props.nodes.filter((node) => Boolean(videoNodeUrl(node))).length)
const canMergeVideos = computed(() => mergeableVideoCount.value >= 2)
const canGroup = computed(() => count.value >= 2 && props.nodes.every((node) => (
  node.type !== CANVAS_NODE_TYPES.GROUP && !node.parentNode
)))
const isSingleGroup = computed(() => (
  count.value === 1 && props.nodes[0]?.type === CANVAS_NODE_TYPES.GROUP
))
const visible = computed(() => (
  count.value >= 2
  || isSingleGroup.value
  || assetCount.value >= 1
  || canMergeVideos.value
))

// 屏幕坐标包围盒：拖拽/平移/缩放实时跟随
const rect = useSelectionRect(() => props.nodes)
const style = computed(() => {
  if (!rect.value) return { left: '-9999px', top: '-9999px' }
  return {
    left: `${(rect.value.left + rect.value.right) / 2}px`,
    top: `${Math.max(12, rect.value.top - 46)}px`,
  }
})
</script>

<style scoped lang="scss">
.selection-toolbar {
  position: fixed;
  z-index: 2600;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 38px;
  padding: 4px 5px 4px 12px;
  border: 1px solid var(--cf-border);
  border-radius: 999px;
  background: color-mix(in srgb, var(--cf-bg-elevated) 95%, transparent);
  box-shadow: var(--cf-shadow-lg);
  color: var(--cf-text-primary);
  transform: translateX(-50%);
}

span {
  color: var(--cf-text-tertiary);
  font-size: 12px;
  font-weight: 800;
  white-space: nowrap;
}

button {
  height: 28px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 0 11px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--cf-text-secondary);
  font-size: 12px;
  font-weight: 800;
  cursor: pointer;
  transition: background 0.13s ease, color 0.13s ease;

  &:hover {
    background: var(--cf-brand-soft);
    color: var(--cf-brand);
  }

  &.is-accent {
    color: var(--cf-brand);
    background: var(--cf-brand-soft);
  }

  &:last-child {
    color: var(--cf-error);

    &:hover {
      background: var(--cf-error-soft);
      color: var(--cf-error);
    }
  }
}
</style>
