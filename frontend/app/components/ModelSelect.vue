<template>
  <div class="model-select">
    <span class="model-select-label">{{ label }}</span>
    <ModelPicker
      class="model-select-picker"
      :options="pickerOptions"
      :model-value="modelValue"
      :placeholder="effectiveDefaultLabel"
      :default-label="effectiveDefaultLabel"
      :hide-default="hideDefault"
      :group-by-brand="groupByBrand"
      :theme="resolvedTheme"
      icon-base="/icons"
      placement="bottom-start"
      :search-placeholder="t('common.modelPicker.search')"
      :no-match-label="t('common.modelPicker.noMatch')"
      :other-factory-label="t('common.modelPicker.other')"
      :local-label="t('common.local')"
      trigger-width="100%"
      :panel-width="panelWidth"
      @update:model-value="onPick"
    />
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ModelPicker } from '@lotus/model-picker'
import { resolvedTheme } from '~/composables/useTheme'

const props = defineProps({
  label: { type: String, required: true },
  modelValue: { type: String, default: '' },
  options: { type: Array, default: () => [] },
  defaultLabel: { type: String, default: '' },
  showConfig: { type: Boolean, default: false },
  hideDefault: { type: Boolean, default: false },
  /** 分辨率等非模型列表可关分组 */
  groupByBrand: { type: Boolean, default: true },
  /** 下拉宽度；带价格时可略加宽 */
  panelWidth: { type: Number, default: 280 },
})
const emit = defineEmits(['update:modelValue'])

const { t } = useI18n()
const effectiveDefaultLabel = computed(() => props.defaultLabel || t('common.default'))

const pickerOptions = computed(() => props.options.map((o) => {
  const value = o.key || o.model
  const modelName = o.model || String(value)
  const label = props.showConfig && o.configName
    ? `${modelName} · ${o.configName}`
    : modelName
  return {
    value,
    modelName,
    provider: o.provider,
    label,
    priceLabel: o.priceLabel || '',
  }
}))

function onPick(value) {
  emit('update:modelValue', value)
}
</script>

<style scoped>
.model-select {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.model-select-label {
  flex-shrink: 0;
  font-size: 11px;
  font-weight: 600;
  color: var(--text-3);
  white-space: nowrap;
}
.model-select-picker {
  min-width: 0;
  flex: 1;
  max-width: 240px;
}

/* 顶栏紧凑胶囊，贴合原 ModelSelect 尺寸 */
.model-select :deep(.mp-trigger) {
  height: 26px;
  padding: 0 8px 0 10px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
}
.model-select :deep(.mp-trigger-icon) {
  width: 14px;
  height: 14px;
}

@media (max-width: 768px) {
  .model-select { min-width: 0; max-width: 100%; }
  .model-select-picker { max-width: 100%; }
}
</style>
