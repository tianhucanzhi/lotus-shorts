<template>
  <div
    v-if="node && toolbarMode"
    class="canvas-node-toolbar"
    :style="style"
    :aria-busy="running || undefined"
  >
    <div class="toolbar-actions">
      <template v-if="toolbarMode === 'assetExtract'">
        <button type="button" @click="emit('batch-images', { kind: 'character' })">
          <svg-icon icon="tabler:user" />
          {{ $t('canvas.assets.batchCharacters') }}
        </button>
        <button type="button" @click="emit('batch-images', { kind: 'scene' })">
          <svg-icon icon="tabler:building-estate" />
          {{ $t('canvas.assets.batchScenes') }}
        </button>
        <button type="button" @click="emit('batch-images', { kind: 'prop' })">
          <svg-icon icon="tabler:diamond" />
          {{ $t('canvas.assets.batchProps') }}
        </button>
        <button type="button" class="is-accent" @click="emit('batch-images', { kind: 'all' })">
          <svg-icon icon="tabler:photo-ai" />
          {{ $t('canvas.assets.batchAll') }}
        </button>
      </template>
      <template v-else-if="toolbarMode === 'storyboardBreak'">
        <button type="button" @click="emit('batch-videos', { run: false })">
          <svg-icon icon="tabler:video-plus" />
          {{ $t('canvas.storyboard.batchCreateVideos') }}
        </button>
        <button type="button" class="is-accent" @click="emit('batch-videos', { run: true })">
          <svg-icon icon="tabler:player-play" />
          {{ $t('canvas.storyboard.batchRunVideos') }}
        </button>
        <button
          type="button"
          :class="{ 'is-active': burnSubtitles }"
          :title="$t('canvas.storyboard.burnSubtitlesHint')"
          @click="emit('toggle-burn-subtitles')"
        >
          <svg-icon icon="tabler:text-caption" />
          {{ $t('canvas.storyboard.burnSubtitles') }}
        </button>
        <button type="button" :disabled="merging" @click="emit('batch-merge')">
          <svg-icon icon="tabler:movie" />
          {{ $t('canvas.storyboard.batchMergeVideos') }}
        </button>
      </template>
      <template v-else-if="toolbarMode === 'shot'">
        <button type="button" @click="emit('shot-video', { run: false })">
          <svg-icon icon="tabler:video-plus" />
          {{ $t('canvas.storyboard.createVideo') }}
        </button>
        <button type="button" class="is-accent" @click="emit('shot-video', { run: true })">
          <svg-icon icon="tabler:player-play" />
          {{ $t('canvas.storyboard.createVideoAndRun') }}
        </button>
      </template>
    </div>
    <span class="toolbar-anchor" aria-hidden="true">
      <i class="toolbar-stem" />
      <i class="toolbar-caret" />
    </span>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { NODE_STATUS } from '../constants/nodeTypes'
import { WORKFLOW_IDS } from '../constants/workflowPresets.js'

const props = defineProps({
  node: { type: Object, default: null },
  style: { type: Object, default: () => ({}) },
  running: { type: Boolean, default: false },
  merging: { type: Boolean, default: false },
  burnSubtitles: { type: Boolean, default: false },
})

const emit = defineEmits([
  'batch-images',
  'batch-videos',
  'batch-merge',
  'toggle-burn-subtitles',
  'shot-video',
])

const toolbarMode = computed(() => {
  if (props.node?.data?.payload?.shotKind === 'shot') return 'shot'
  if (props.node?.data?.status !== NODE_STATUS.SUCCESS) return ''
  const workflow = props.node?.data?.payload?.workflow
  if (workflow === WORKFLOW_IDS.ASSET_EXTRACT || workflow === 'asset_extract') return 'assetExtract'
  if (workflow === WORKFLOW_IDS.STORYBOARD_BREAK || workflow === 'storyboard_break') return 'storyboardBreak'
  return ''
})
</script>

<style scoped lang="scss">
.canvas-node-toolbar {
  position: fixed;
  z-index: 2600;
  display: flex;
  flex-direction: column;
  align-items: center;
  transform: translateX(-50%);
  pointer-events: none;
  transition: opacity 0.14s ease;
}

.toolbar-actions {
  min-height: 38px;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 4px 5px;
  border: 1px solid var(--cf-border);
  border-radius: 999px;
  background: color-mix(in srgb, var(--cf-bg-elevated) 95%, transparent);
  box-shadow: var(--cf-shadow-lg);
  pointer-events: auto;
}

.toolbar-actions button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.toolbar-anchor {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-top: -1px;
}

.toolbar-stem {
  display: block;
  width: 2px;
  height: 10px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--cf-brand) 55%, var(--cf-border));
}

.toolbar-caret {
  display: block;
  width: 0;
  height: 0;
  margin-top: -1px;
  border-left: 6px solid transparent;
  border-right: 6px solid transparent;
  border-top: 7px solid color-mix(in srgb, var(--cf-brand) 55%, var(--cf-border));
}

button {
  height: 29px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  box-sizing: border-box;
  padding: 0 11px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--cf-text-secondary);
  font: inherit;
  font-size: 12px;
  font-weight: 750;
  cursor: pointer;
  transition: background 0.13s ease, color 0.13s ease;

  &:hover {
    background: var(--cf-bg-subtle);
    color: var(--cf-text-primary);
  }

  &.is-accent {
    color: var(--cf-brand);
    background: var(--cf-brand-soft);
  }

  &.is-active {
    color: var(--cf-text-primary);
    background: color-mix(in srgb, var(--cf-brand-soft) 70%, var(--cf-bg-subtle));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--cf-brand) 35%, transparent);
  }
}
</style>
