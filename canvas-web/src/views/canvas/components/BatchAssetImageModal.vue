<template>
  <n-modal
    :show="show"
    preset="card"
    class="batch-asset-image-modal"
    :title="$t('canvas.assets.batchTitle')"
    :style="{ width: '520px' }"
    :z-index="3200"
    to="body"
    :mask-closable="!submitting"
    :close-on-esc="!submitting"
    @update:show="(v) => !v && !submitting && $emit('close')"
  >
    <div class="batch-body">
      <p class="batch-summary">{{ summaryText }}</p>

      <label class="field-label">{{ $t('canvas.assets.styleLabel') }}</label>
      <n-select
        v-model:value="styleValue"
        :options="styleOptions"
        :loading="loadingStyles"
        :placeholder="$t('canvas.assets.stylePlaceholder')"
        filterable
        clearable
      />
      <p v-if="selectedStyleDesc" class="field-hint">{{ selectedStyleDesc }}</p>

      <label class="field-label">{{ $t('canvas.assets.customStyleLabel') }}</label>
      <n-input
        v-model:value="customStyle"
        type="textarea"
        :rows="3"
        :placeholder="$t('canvas.assets.customStylePlaceholder')"
      />

      <label class="field-label">{{ $t('canvas.assets.runModeLabel') }}</label>
      <div class="mode-row">
        <button
          type="button"
          class="mode-chip"
          :class="{ 'is-active': runMode === 'create' }"
          @click="runMode = 'create'"
        >{{ $t('canvas.assets.runModeCreate') }}</button>
        <button
          type="button"
          class="mode-chip"
          :class="{ 'is-active': runMode === 'run' }"
          @click="runMode = 'run'"
        >{{ $t('canvas.assets.runModeCreateAndRun') }}</button>
      </div>
      <p class="field-hint">{{ runModeHint }}</p>
    </div>

    <template #footer>
      <div class="batch-footer">
        <button type="button" class="btn ghost" :disabled="submitting" @click="$emit('close')">
          {{ $t('common.cancel') }}
        </button>
        <button
          type="button"
          class="btn primary"
          :disabled="!canConfirm || submitting"
          @click="confirm"
        >
          {{ submitting ? $t('canvas.assets.batchWorking') : confirmLabel }}
        </button>
      </div>
    </template>
  </n-modal>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  fetchStylePresets,
  rememberStyleValue,
} from '@/lotus/stylePresets.js'

const props = defineProps({
  show: { type: Boolean, default: false },
  assets: { type: Array, default: () => [] },
  submitting: { type: Boolean, default: false },
})

const emit = defineEmits(['close', 'confirm'])
const { t } = useI18n()

const loadingStyles = ref(false)
const presets = ref([])
const styleValue = ref('')
const customStyle = ref('')
const runMode = ref('create')

const styleOptions = computed(() => presets.value.map((item) => ({
  label: item.name,
  value: item.value,
})))

const selectedPreset = computed(() =>
  presets.value.find((item) => item.value === styleValue.value) || null,
)
const selectedStyleDesc = computed(() => selectedPreset.value?.description || '')

const counts = computed(() => {
  const result = { character: 0, scene: 0, prop: 0, total: props.assets.length }
  for (const node of props.assets) {
    const kind = node?.data?.payload?.assetKind
    if (kind === 'scene') result.scene += 1
    else if (kind === 'prop') result.prop += 1
    else if (kind === 'character') result.character += 1
  }
  return result
})

const summaryText = computed(() => t('canvas.assets.batchSummary', {
  total: counts.value.total,
  character: counts.value.character,
  scene: counts.value.scene,
  prop: counts.value.prop,
}))

const runModeHint = computed(() => (
  runMode.value === 'run'
    ? t('canvas.assets.runModeRunHint')
    : t('canvas.assets.runModeCreateHint')
))

const canConfirm = computed(() => props.assets.length > 0)

const confirmLabel = computed(() => (
  runMode.value === 'run'
    ? t('canvas.assets.confirmCreateAndRun', { n: props.assets.length })
    : t('canvas.assets.confirmCreate', { n: props.assets.length })
))

async function loadStyles() {
  loadingStyles.value = true
  try {
    presets.value = await fetchStylePresets()
  } finally {
    loadingStyles.value = false
  }
}

function confirm() {
  if (!canConfirm.value || props.submitting) return
  const preset = selectedPreset.value
  if (styleValue.value) rememberStyleValue(styleValue.value)
  emit('confirm', {
    assetNodeIds: props.assets.map((node) => node.id),
    styleValue: styleValue.value || '',
    stylePrompt: preset?.prompt || '',
    customStyle: customStyle.value.trim(),
    runMode: runMode.value,
  })
}

watch(() => props.show, (visible) => {
  if (!visible) return
  styleValue.value = ''
  customStyle.value = ''
  runMode.value = 'create'
  void loadStyles()
})
</script>

<style scoped lang="scss">
.batch-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.batch-summary {
  margin: 0 0 6px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--cf-bg-subtle);
  color: var(--cf-text-secondary);
  font-size: 13px;
  line-height: 1.5;
}

.field-label {
  margin-top: 6px;
  color: var(--cf-text-primary);
  font-size: 12px;
  font-weight: 750;
}

.field-hint {
  margin: 0;
  color: var(--cf-text-tertiary);
  font-size: 12px;
  line-height: 1.45;
}

.mode-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.mode-chip {
  height: 32px;
  padding: 0 12px;
  border: 1px solid var(--cf-border);
  border-radius: 999px;
  background: transparent;
  color: var(--cf-text-secondary);
  font: inherit;
  font-size: 12px;
  font-weight: 750;
  cursor: pointer;

  &.is-active {
    border-color: color-mix(in srgb, var(--cf-brand) 45%, var(--cf-border));
    background: var(--cf-brand-soft);
    color: var(--cf-brand);
  }
}

.batch-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.btn {
  height: 34px;
  padding: 0 14px;
  border: 0;
  border-radius: 10px;
  font: inherit;
  font-size: 13px;
  font-weight: 750;
  cursor: pointer;

  &.ghost {
    background: transparent;
    color: var(--cf-text-secondary);

    &:hover {
      background: var(--cf-bg-subtle);
    }
  }

  &.primary {
    background: var(--cf-brand);
    color: #fff;

    &:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
  }
}
</style>
