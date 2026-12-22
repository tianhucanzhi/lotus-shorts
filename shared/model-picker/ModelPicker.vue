<template>
  <div ref="rootRef" class="mp-root" :class="{ 'is-disabled': disabled }">
    <button
      type="button"
      class="mp-trigger"
      :class="{ 'is-open': open, 'is-empty': !current && !showDefaultAsCurrent }"
      :disabled="disabled"
      :style="triggerStyle"
      @click="toggle"
    >
      <img
        v-if="triggerIcon"
        :src="triggerIcon"
        class="mp-trigger-icon"
        alt=""
        @error="onIconError"
      />
      <span v-else-if="groupByBrand && triggerFallback" class="mp-trigger-icon is-fallback">{{ triggerFallback }}</span>
      <span v-if="triggerLocal" class="mp-local">{{ localLabel }}</span>
      <span class="mp-trigger-name">{{ triggerLabel }}</span>
      <svg class="mp-chevron" viewBox="0 0 16 16" aria-hidden="true">
        <path fill="currentColor" d="M4.47 5.97a.75.75 0 0 1 1.06 0L8 8.44l2.47-2.47a.75.75 0 1 1 1.06 1.06l-3 3a.75.75 0 0 1-1.06 0l-3-3a.75.75 0 0 1 0-1.06Z" />
      </svg>
    </button>

    <Teleport to="body">
      <div
        v-if="open"
        ref="panelRef"
        class="mp-panel"
        :class="{ 'is-dark': theme === 'dark' }"
        :style="panelStyle"
        @keydown.esc.stop.prevent="open = false"
      >
        <div v-if="groupByBrand || items.length > 6" class="mp-search">
          <svg class="mp-search-icon" viewBox="0 0 16 16" aria-hidden="true">
            <path fill="currentColor" d="M11.74 10.68a6 6 0 1 0-1.06 1.06l2.79 2.79a.75.75 0 1 0 1.06-1.06l-2.79-2.79ZM7 11.5a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9Z" />
          </svg>
          <input
            ref="searchInput"
            v-model="query"
            type="text"
            :placeholder="searchPlaceholder"
            spellcheck="false"
          />
        </div>

        <div class="mp-list">
          <button
            v-if="!hideDefault && !query.trim()"
            type="button"
            class="mp-option"
            :class="{ 'is-active': modelValue === '' }"
            @click="pick('')"
          >
            <img v-if="defaultIcon" :src="defaultIcon" class="mp-option-icon" alt="" @error="onIconError" />
            <span v-else class="mp-option-icon is-fallback">★</span>
            <span class="mp-option-name is-dim">{{ effectiveDefaultLabel }}</span>
            <svg v-if="modelValue === ''" class="mp-check" viewBox="0 0 16 16" aria-hidden="true">
              <path fill="currentColor" d="M6.73 11.06 3.47 7.8a.75.75 0 0 1 1.06-1.06l2.2 2.2 4.74-4.74a.75.75 0 0 1 1.06 1.06l-5.27 5.8a.75.75 0 0 1-1.13 0Z" />
            </svg>
          </button>

          <template v-for="group in filteredGroups" :key="group.factory">
            <div v-if="groupByBrand" class="mp-group">
              <span class="mp-group-name">{{ group.factoryLabel }}</span>
              <span class="mp-group-count">{{ group.items.length }}</span>
            </div>
            <button
              v-for="item in group.items"
              :key="item.value"
              type="button"
              class="mp-option"
              :class="{ 'is-active': item.value === modelValue }"
              :disabled="item.disabled"
              :title="item.label || item.modelName"
              @click="pick(item.value)"
            >
              <img
                v-if="item.iconUrl"
                :src="item.iconUrl"
                class="mp-option-icon"
                alt=""
                @error="onIconError"
              />
              <span v-else-if="groupByBrand" class="mp-option-icon is-fallback">{{ (item.modelName || '?').slice(0, 1) }}</span>
              <span class="mp-option-name">{{ item.modelName }}</span>
              <span v-if="item.local" class="mp-local">{{ localLabel }}</span>
              <span v-if="item.priceLabel" class="mp-price">{{ item.priceLabel }}</span>
              <svg v-if="item.value === modelValue" class="mp-check" viewBox="0 0 16 16" aria-hidden="true">
                <path fill="currentColor" d="M6.73 11.06 3.47 7.8a.75.75 0 0 1 1.06-1.06l2.2 2.2 4.74-4.74a.75.75 0 0 1 1.06 1.06l-5.27 5.8a.75.75 0 0 1-1.13 0Z" />
              </svg>
            </button>
          </template>

          <div v-if="!filteredGroups.length && (hideDefault || query.trim())" class="mp-empty">
            {{ noMatchLabel }}
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import {
  factoryLabel as resolveFactoryLabel,
  resolveBrandKey,
  resolveOptionIconUrl,
} from './modelIcon.js'

const LOCAL_PROVIDERS = new Set(['ollama', 'comfyui'])

const props = defineProps({
  /** [{ value, modelName?, model?, provider?, factory?, icon?, label?, priceLabel?, disabled? }] */
  options: { type: Array, default: () => [] },
  modelValue: { type: String, default: '' },
  placeholder: { type: String, default: '选择模型' },
  disabled: { type: Boolean, default: false },
  theme: { type: String, default: 'light' },
  iconBase: { type: String, default: '/icons' },
  /** 是否按厂商分组 */
  groupByBrand: { type: Boolean, default: true },
  /** 是否隐藏「默认」项 */
  hideDefault: { type: Boolean, default: true },
  defaultLabel: { type: String, default: '默认' },
  searchPlaceholder: { type: String, default: '搜索模型或厂商…' },
  noMatchLabel: { type: String, default: '无匹配模型' },
  otherFactoryLabel: { type: String, default: '其他' },
  localLabel: { type: String, default: '本地' },
  /** bottom-start | top-start */
  placement: { type: String, default: 'bottom-start' },
  triggerWidth: { type: String, default: '' },
  panelWidth: { type: Number, default: 264 },
  zIndex: { type: Number, default: 3200 },
})

const emit = defineEmits(['update:modelValue', 'select'])

const open = ref(false)
const query = ref('')
const searchInput = ref(null)
const rootRef = ref(null)
const panelRef = ref(null)
const panelPos = ref({ top: 0, left: 0 })

const iconOpts = computed(() => ({
  theme: props.theme === 'dark' ? 'dark' : 'light',
  iconBase: props.iconBase,
}))

const triggerStyle = computed(() => (
  props.triggerWidth ? { width: props.triggerWidth } : null
))

function isLocalProvider(provider) {
  return LOCAL_PROVIDERS.has(String(provider || '').toLowerCase())
}

function onIconError(e) {
  if (e?.target) e.target.style.display = 'none'
}

const items = computed(() => props.options.map((option) => {
  const value = option.value ?? option.key ?? option.model ?? ''
  const modelName = option.modelName || option.model || String(value)
  const brand = props.groupByBrand ? resolveBrandKey({ ...option, value, modelName }) : 'all'
  return {
    ...option,
    value: String(value),
    modelName,
    label: option.label || modelName,
    priceLabel: String(option.priceLabel || '').trim(),
    iconUrl: resolveOptionIconUrl({ ...option, value, modelName }, iconOpts.value),
    factoryKey: brand,
    factory: brand,
    local: isLocalProvider(option.provider),
  }
}))

const current = computed(() => items.value.find((item) => item.value === props.modelValue) || null)

const showDefaultAsCurrent = computed(() => !props.hideDefault && props.modelValue === '')

const effectiveDefaultLabel = computed(() => props.defaultLabel || props.placeholder)

const defaultIcon = computed(() => (
  items.value[0]
    ? resolveOptionIconUrl(items.value[0], iconOpts.value)
    : ''
))

const triggerIcon = computed(() => {
  if (current.value?.iconUrl) return current.value.iconUrl
  if (showDefaultAsCurrent.value) return defaultIcon.value
  return ''
})

const triggerFallback = computed(() => {
  if (triggerIcon.value) return ''
  if (current.value) return (current.value.modelName || '?').slice(0, 1)
  return ''
})

const triggerLabel = computed(() => {
  if (current.value) return current.value.modelName
  if (showDefaultAsCurrent.value) return effectiveDefaultLabel.value
  return props.placeholder
})

const triggerLocal = computed(() => {
  if (current.value) return current.value.local
  if (showDefaultAsCurrent.value) return isLocalProvider(items.value[0]?.provider)
  return false
})

const groups = computed(() => {
  if (!props.groupByBrand) {
    return [{ factory: 'all', factoryLabel: '', items: items.value }]
  }
  const map = new Map()
  for (const item of items.value) {
    if (!map.has(item.factoryKey)) {
      map.set(item.factoryKey, {
        factory: item.factoryKey,
        factoryLabel: resolveFactoryLabel(item.factoryKey, props.otherFactoryLabel),
        items: [],
      })
    }
    map.get(item.factoryKey).items.push(item)
  }
  return [...map.values()]
})

const filteredGroups = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return groups.value
  return groups.value
    .map((group) => ({
      ...group,
      items: group.items.filter((item) =>
        String(item.modelName || '').toLowerCase().includes(q)
        || String(item.label || '').toLowerCase().includes(q)
        || String(group.factoryLabel || '').toLowerCase().includes(q)
        || String(group.factory || '').includes(q)),
    }))
    .filter((group) => group.items.length > 0)
})

const panelStyle = computed(() => ({
  top: `${panelPos.value.top}px`,
  left: `${panelPos.value.left}px`,
  width: `${props.panelWidth}px`,
  zIndex: props.zIndex,
}))

function updatePanelPosition() {
  const el = rootRef.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  const width = props.panelWidth
  const gap = 6
  let left = rect.left
  let top = props.placement.startsWith('top')
    ? rect.top - gap
    : rect.bottom + gap

  if (props.placement.startsWith('top')) {
    // 先按触发器上方估算；实际高度在下一帧校正
    top = rect.top - gap - 320
  }

  const maxLeft = window.innerWidth - width - 8
  left = Math.max(8, Math.min(left, maxLeft))

  if (props.placement.startsWith('top')) {
    panelPos.value = { top: Math.max(8, rect.top - gap - 340), left }
  } else {
    const spaceBelow = window.innerHeight - rect.bottom - 8
    if (spaceBelow < 220 && rect.top > spaceBelow) {
      panelPos.value = { top: Math.max(8, rect.top - gap - 340), left }
    } else {
      panelPos.value = { top, left }
    }
  }
}

function refinePanelPosition() {
  const el = rootRef.value
  const panel = panelRef.value
  if (!el || !panel) return
  const rect = el.getBoundingClientRect()
  const panelRect = panel.getBoundingClientRect()
  const gap = 6
  let top = props.placement.startsWith('top')
    ? rect.top - gap - panelRect.height
    : rect.bottom + gap
  if (top + panelRect.height > window.innerHeight - 8) {
    top = Math.max(8, rect.top - gap - panelRect.height)
  }
  if (top < 8) top = 8
  let left = Math.max(8, Math.min(rect.left, window.innerWidth - panelRect.width - 8))
  panelPos.value = { top, left }
}

function onDocPointerDown(event) {
  const root = rootRef.value
  const panel = panelRef.value
  if (root?.contains(event.target)) return
  if (panel?.contains(event.target)) return
  open.value = false
}

function onScrollOrResize() {
  if (!open.value) return
  updatePanelPosition()
  nextTick(refinePanelPosition)
}

function toggle() {
  if (props.disabled) return
  open.value = !open.value
}

function pick(value) {
  emit('update:modelValue', value)
  emit('select', value)
  open.value = false
}

watch(open, async (show) => {
  if (show) {
    query.value = ''
    updatePanelPosition()
    await nextTick()
    refinePanelPosition()
    searchInput.value?.focus()
    document.addEventListener('pointerdown', onDocPointerDown, true)
    window.addEventListener('resize', onScrollOrResize)
    window.addEventListener('scroll', onScrollOrResize, true)
  } else {
    document.removeEventListener('pointerdown', onDocPointerDown, true)
    window.removeEventListener('resize', onScrollOrResize)
    window.removeEventListener('scroll', onScrollOrResize, true)
  }
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocPointerDown, true)
  window.removeEventListener('resize', onScrollOrResize)
  window.removeEventListener('scroll', onScrollOrResize, true)
})
</script>

<style scoped>
.mp-root {
  position: relative;
  display: inline-flex;
  min-width: 0;
  max-width: 100%;
  vertical-align: middle;
}
.mp-root.is-disabled {
  opacity: 0.55;
  pointer-events: none;
}

.mp-trigger {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  max-width: 100%;
  height: 32px;
  padding: 0 10px;
  box-sizing: border-box;
  border: 1px solid var(--cf-border, var(--border-strong, #d8d5cf));
  border-radius: 9px;
  background: var(--cf-bg-subtle, var(--bg-input, #f5f3ef));
  color: var(--cf-text-primary, var(--text-1, #1f1c18));
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;
  transition: border-color 0.14s ease, background 0.14s ease, box-shadow 0.14s ease;
}
.mp-trigger:hover:not(:disabled),
.mp-trigger.is-open {
  border-color: var(--cf-border-strong, var(--border-hover, #c5bfb4));
}
.mp-trigger.is-open,
.mp-trigger:focus-visible {
  border-color: var(--cf-brand, var(--border-focus, #c45a48));
  box-shadow: 0 0 0 3px var(--cf-brand-soft, var(--button-focus, rgba(196, 90, 72, 0.18)));
  outline: none;
}
.mp-trigger:disabled {
  cursor: not-allowed;
}
.mp-trigger.is-empty .mp-trigger-name {
  color: var(--cf-text-tertiary, var(--text-3, #8a8f99));
  font-weight: 500;
}

.mp-trigger-icon {
  width: 16px;
  height: 16px;
  border-radius: 4px;
  flex-shrink: 0;
  object-fit: contain;
}
.mp-trigger-icon.is-fallback,
.mp-option-icon.is-fallback {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--cf-bg-subtle, var(--bg-hover, #efece6));
  color: var(--cf-text-secondary, var(--text-2, #6b6560));
  font-size: 11px;
  font-weight: 700;
}

.mp-trigger-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mp-chevron {
  margin-left: auto;
  flex-shrink: 0;
  width: 14px;
  height: 14px;
  color: var(--cf-text-secondary, var(--text-3, #8a8f99));
  transition: transform 0.16s ease;
}
.mp-trigger.is-open .mp-chevron {
  transform: rotate(180deg);
}

.mp-local {
  flex-shrink: 0;
  padding: 1px 5px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--cf-text-primary, var(--text-1, #1f1c18)) 10%, transparent);
  color: var(--cf-text-secondary, var(--text-2, #6b6560));
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.04em;
  line-height: 1.3;
}

.mp-price {
  flex-shrink: 0;
  margin-left: auto;
  padding: 1px 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--cf-brand, var(--accent, #c45a48)) 12%, transparent);
  color: var(--cf-brand, var(--accent-text, var(--accent, #c45a48)));
  font-size: 10px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.01em;
  line-height: 1.35;
}
.mp-option .mp-check {
  margin-left: 0;
}
.mp-option:not(:has(.mp-price)) .mp-check {
  margin-left: auto;
}

.mp-panel {
  position: fixed;
  border: 1px solid var(--cf-border, var(--border, #e6e2da));
  border-radius: 12px;
  /* 莲花主站无 --cf-* / --bg-elevated：回退到 --bg-1，避免深色字色配上白底 */
  background: var(--cf-bg-elevated, var(--bg-elevated, var(--bg-1, var(--surface-raised, #fffdf8))));
  color: var(--cf-text-primary, var(--text-1, #3c362c));
  backdrop-filter: blur(16px);
  box-shadow: 0 12px 36px rgba(0, 0, 0, 0.18);
  overflow: hidden;
}
.mp-panel.is-dark {
  background: var(--cf-bg-elevated, var(--bg-elevated, var(--bg-1, #1a1714)));
  border-color: var(--cf-border, var(--border, rgba(243, 236, 217, 0.12)));
  color: var(--cf-text-primary, var(--text-1, #cfc6b5));
  box-shadow: 0 12px 36px rgba(0, 0, 0, 0.45);
}

.mp-search {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 10px;
  border-bottom: 1px solid var(--cf-border, var(--border, #e6e2da));
  color: var(--cf-text-secondary, var(--text-2, #6b6560));
}
.mp-search-icon {
  width: 14px;
  height: 14px;
  flex-shrink: 0;
}
.mp-search input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  color: var(--cf-text-primary, var(--text-1, #1f1c18));
  font: inherit;
  font-size: 12px;
}
.mp-search input::placeholder {
  color: var(--cf-text-tertiary, var(--text-3, #8a8f99));
}

.mp-list {
  max-height: 300px;
  overflow-y: auto;
  padding: 4px;
}
.mp-list::-webkit-scrollbar { width: 5px; }
.mp-list::-webkit-scrollbar-thumb {
  background: var(--cf-border-strong, var(--border-strong, #c5bfb4));
  border-radius: 3px;
}

.mp-group {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 7px 8px 3px;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.04em;
  color: var(--cf-text-tertiary, var(--text-3, #8a8f99));
  text-transform: uppercase;
}
.mp-group-count {
  font-weight: 500;
  opacity: 0.7;
}

.mp-option {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 8px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
  transition: background 0.12s ease;
}
.mp-option:hover:not(:disabled) {
  background: var(--cf-bg-hover, var(--bg-hover, rgba(0, 0, 0, 0.05)));
}
.mp-panel.is-dark .mp-option:hover:not(:disabled) {
  background: var(--cf-bg-hover, var(--bg-hover, rgba(255, 255, 255, 0.06)));
}
.mp-option.is-active {
  background: var(--cf-brand-soft, var(--accent-bg, rgba(196, 90, 72, 0.12)));
  color: var(--cf-text-primary, var(--text-0, var(--text-1, #3c362c)));
}
.mp-panel.is-dark .mp-option.is-active {
  color: var(--cf-text-primary, var(--text-0, #f3ecd9));
}
.mp-option:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.mp-option-icon {
  width: 18px;
  height: 18px;
  border-radius: 5px;
  flex-shrink: 0;
  object-fit: contain;
}
.mp-option-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mp-option-name.is-dim {
  color: var(--cf-text-tertiary, var(--text-3, #8a8f99));
}
.mp-check {
  flex-shrink: 0;
  width: 14px;
  height: 14px;
  color: var(--cf-brand, var(--accent, #c45a48));
}
.mp-empty {
  padding: 18px 0;
  text-align: center;
  font-size: 12px;
  color: var(--cf-text-tertiary, var(--text-3, #8a8f99));
}
</style>
