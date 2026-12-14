<template>
  <SharedModelPicker
    :options="options"
    :model-value="value"
    :placeholder="placeholder"
    :disabled="disabled"
    :theme="iconTheme"
    :icon-base="iconBase"
    hide-default
    group-by-brand
    :placement="placement"
    :search-placeholder="t('canvas.modelPicker.searchPlaceholder')"
    :no-match-label="t('canvas.modelPicker.noMatch')"
    :other-factory-label="t('canvas.modelPicker.otherFactory')"
    :local-label="t('canvas.modelPicker.local')"
    trigger-width="100%"
    @select="onSelect"
  />
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { i18n } from '@/locales'
import { ModelPicker as SharedModelPicker } from '@lotus/model-picker'
import { useTheme } from '@/composables/useTheme'

const { t } = useI18n()
const { isDark } = useTheme()

defineProps({
  options: { type: Array, default: () => [] },
  value: { type: String, default: '' },
  placeholder: { type: String, default: () => i18n.global.t('canvas.modelPicker.selectModel') },
  disabled: { type: Boolean, default: false },
  placement: { type: String, default: 'bottom-start' },
})
const emit = defineEmits(['select'])

const iconTheme = computed(() => (isDark.value ? 'dark' : 'light'))
const iconBase = `${import.meta.env.BASE_URL}icons`.replace(/\/$/, '')

function onSelect(value) {
  emit('select', value)
}
</script>
