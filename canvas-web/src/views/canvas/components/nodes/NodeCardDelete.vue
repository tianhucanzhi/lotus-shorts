<template>
  <button
    v-if="selected"
    type="button"
    class="node-card-icon-btn is-danger node-card-delete nodrag nopan"
    :title="$t('common.delete')"
    :aria-label="$t('common.delete')"
    @click.stop="handleClick"
    @mousedown.stop
    @pointerdown.stop
  >
    <svg-icon icon="tabler:trash" />
  </button>
</template>

<script setup>
import { inject } from 'vue'

const props = defineProps({
  id: { type: String, required: true },
  selected: { type: Boolean, default: false },
})

const requestDelete = inject('canvasRequestDelete', null)

function handleClick() {
  requestDelete?.(props.id)
}
</script>
