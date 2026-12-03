<template>
  <div class="canvas-toolbar">
    <div class="toolbar-cluster">
      <a href="/app" class="brand-home" :title="$t('canvas.toolbar.brandHomeTitle')">
        <span class="brand-mark">
          <img
            :src="`${baseUrl}brand/lotus-logo.png?v=20261130d`"
            class="brand-icon"
            alt=""
          />
        </span>
        <span class="brand-text">
          <span class="brand-name">{{ $t('canvas.toolbar.brandName') }}</span>
          <span class="brand-sub">Lotus Shorts</span>
        </span>
      </a>
      <div ref="switcherRef" class="project-switcher" data-tour="canvas-project">
        <button
          type="button"
          class="project-trigger"
          :class="{ open: projectPanelVisible }"
          :disabled="controlsLocked"
          @click="projectPanelVisible = !projectPanelVisible"
        >
          <span class="project-trigger-main">
            <svg-icon icon="tabler:layout-dashboard" />
            {{ currentProjectLabel }}
          </span>
          <span class="project-trigger-meta">{{ currentProjectMeta }}</span>
          <svg-icon icon="tabler:chevron-down" class="trigger-chevron" />
        </button>

        <div v-if="projectPanelVisible" class="project-panel">
          <div class="project-panel-head">
            <strong>{{ $t('canvas.toolbar.projectList') }}</strong>
            <span>{{ projectOptions.length }}/50</span>
          </div>
          <div class="project-list">
            <div
              v-for="item in projectOptions"
              :key="item.value"
              class="project-option"
              :class="{ active: item.value === projectId }"
              @click="handleSelectProject(item.value)"
            >
              <span class="project-option-main">
                <input
                  v-if="renamingId === item.value"
                  ref="renameInputRef"
                  v-model="renamingValue"
                  class="project-rename-input"
                  maxlength="50"
                  @keyup.enter="commitRename"
                  @keyup.esc="renamingId = ''"
                  @blur="commitRename"
                  @click.stop
                />
                <template v-else>
                  <span class="project-name">
                    {{ item.label }}
                    <span v-if="item.isSample" class="sample-badge">{{ $t('canvas.toolbar.sampleBadge') }}</span>
                    <span v-if="item.value === projectId" class="current-badge">{{ $t('canvas.toolbar.currentBadge') }}</span>
                  </span>
                  <span class="project-meta">{{ formatProjectMeta(item) }}</span>
                </template>
              </span>
              <span class="project-option-actions" @click.stop>
                <button
                  type="button"
                  class="project-action-btn"
                  :title="$t('common.rename')"
                  :disabled="controlsLocked"
                  @click="startRename(item)"
                >
                  <svg-icon icon="tabler:pencil" />
                </button>
                <button
                  type="button"
                  class="project-action-btn is-danger"
                  :title="$t('canvas.toolbar.deleteCanvas')"
                  :disabled="controlsLocked"
                  @click="$emit('delete-project', item)"
                >
                  <svg-icon icon="tabler:trash" />
                </button>
              </span>
            </div>
          </div>
          <div class="project-panel-actions">
            <button
              type="button"
              class="project-new-btn"
              :disabled="controlsLocked"
              @click="handleCreateProject"
            >
              <svg-icon icon="tabler:plus" />
              <span>{{ $t('canvas.toolbar.newCanvas') }}</span>
            </button>
            <button
              type="button"
              class="project-pack-btn"
              :disabled="controlsLocked || !projectId"
              :title="$t('canvas.toolbar.exportCanvasTitle')"
              @click="handleExportProject"
            >
              <svg-icon icon="tabler:download" />
              <span>{{ $t('canvas.toolbar.exportCanvas') }}</span>
            </button>
            <button
              type="button"
              class="project-pack-btn"
              :disabled="controlsLocked"
              :title="$t('canvas.toolbar.importCanvasTitle')"
              @click="triggerImportProject"
            >
              <svg-icon icon="tabler:upload" />
              <span>{{ $t('canvas.toolbar.importCanvas') }}</span>
            </button>
            <input
              ref="importInputRef"
              type="file"
              class="project-import-input"
              accept=".zip,.lotus-canvas.zip,application/zip"
              @change="handleImportFileChange"
            >
          </div>
        </div>
      </div>

      <button
        type="button"
        class="project-create-button"
        data-tour="canvas-create"
        :title="$t('canvas.toolbar.newCanvas')"
        :disabled="controlsLocked"
        @click="$emit('create-project')"
      >
        <svg-icon icon="tabler:plus" />
        {{ $t('common.create') }}
      </button>
    </div>

    <div class="toolbar-actions">
      <button type="button" class="icon-action" :title="$t('canvas.toolbar.undoTitle')" :disabled="!canUndo" @click="$emit('undo')">
        <svg-icon icon="tabler:arrow-back-up" />
      </button>
      <button type="button" class="icon-action" :title="$t('canvas.toolbar.redoTitle')" :disabled="!canRedo" @click="$emit('redo')">
        <svg-icon icon="tabler:arrow-forward-up" />
      </button>
      <span class="toolbar-divider" aria-hidden="true"></span>
      <button type="button" :title="$t('canvas.toolbar.autoLayout')" @click="$emit('auto-layout')">
        <svg-icon icon="tabler:hierarchy-2" />
        <span>{{ $t('canvas.toolbar.autoLayout') }}</span>
      </button>
      <button type="button" :title="$t('canvas.toolbar.fitCanvas')" @click="$emit('fit-canvas')">
        <svg-icon icon="tabler:focus-centered" />
        <span>{{ $t('canvas.toolbar.fitCanvas') }}</span>
      </button>
      <button
        type="button"
        class="agent-entry"
        :title="$t('canvas.agent.entryTitle')"
        @click="$emit('open-agent-guide')"
      >
        <span class="agent-dot" :class="{ on: agentConnected }" aria-hidden="true"></span>
        <svg-icon icon="tabler:robot" />
        <span>{{ $t('canvas.agent.entry') }}</span>
      </button>
      <button
        type="button"
        class="icon-action tour-help-btn"
        data-tour="canvas-help"
        :title="$t('canvas.toolbar.helpTitle')"
        @click="$emit('open-tour')"
      >
        <svg-icon icon="tabler:help-circle" />
      </button>
    </div>

    <div class="toolbar-right">
      <div class="default-model-picks">
        <div v-if="textModelOptions.length" class="default-model-slot">
          <span class="default-model-label">{{ $t('canvas.toolbar.textModel') }}</span>
          <ModelPicker
            class="default-model-picker"
            :options="textModelOptions"
            :value="textModel"
            :placeholder="$t('canvas.modelPicker.selectModel')"
            :disabled="controlsLocked"
            @select="$emit('select-text-model', $event)"
          />
        </div>
        <div v-if="imageModelOptions.length" class="default-model-slot">
          <span class="default-model-label">{{ $t('canvas.toolbar.imageModel') }}</span>
          <ModelPicker
            class="default-model-picker"
            :options="imageModelOptions"
            :value="imageModel"
            :placeholder="$t('canvas.modelPicker.selectModel')"
            :disabled="controlsLocked"
            @select="$emit('select-image-model', $event)"
          />
        </div>
        <div v-if="videoModelOptions.length" class="default-model-slot">
          <span class="default-model-label">{{ $t('canvas.toolbar.videoModel') }}</span>
          <ModelPicker
            class="default-model-picker"
            :options="videoModelOptions"
            :value="videoModel"
            :placeholder="$t('canvas.modelPicker.selectModel')"
            :disabled="controlsLocked"
            @select="$emit('select-video-model', $event)"
          />
        </div>
        <div ref="globalParamsRef" class="global-params" data-tour="canvas-global-params">
          <button
            type="button"
            class="global-params-trigger"
            :class="{ open: globalParamsVisible }"
            :title="$t('canvas.toolbar.globalParamsTitle')"
            :disabled="controlsLocked"
            @click="globalParamsVisible = !globalParamsVisible"
          >
            <svg-icon icon="tabler:adjustments-horizontal" />
            <span class="global-params-trigger-label">{{ $t('canvas.toolbar.globalParams') }}</span>
            <span class="global-params-trigger-meta">{{ globalParamsSummary }}</span>
            <svg-icon icon="tabler:chevron-down" class="trigger-chevron" />
          </button>
          <div v-if="globalParamsVisible" class="global-params-panel">
            <div class="global-params-head">
              <strong>{{ $t('canvas.toolbar.globalParams') }}</strong>
              <span>{{ $t('canvas.toolbar.globalParamsHint') }}</span>
            </div>
            <div class="global-params-group">
              <div class="global-params-label">{{ $t('canvas.toolbar.imageAspectRatio') }}</div>
              <div class="global-params-options is-ratio">
                <button
                  v-for="option in imageAspectOptions"
                  :key="`image-${option}`"
                  type="button"
                  class="global-params-option is-ratio"
                  :class="{ active: globalParams.imageAspectRatio === option }"
                  :disabled="controlsLocked"
                  @click="emitGlobalParam('imageAspectRatio', option)"
                >
                  <span class="ratio-icon" aria-hidden="true" :style="ratioIconStyle(option)" />
                  <span>{{ option }}</span>
                </button>
              </div>
            </div>
            <div class="global-params-group">
              <div class="global-params-label">{{ $t('canvas.toolbar.videoResolution') }}</div>
              <div class="global-params-options">
                <button
                  v-for="option in videoResolutionOptions"
                  :key="`res-${option}`"
                  type="button"
                  class="global-params-option"
                  :class="{ active: globalParams.videoResolution === option }"
                  :disabled="controlsLocked"
                  @click="emitGlobalParam('videoResolution', option)"
                >
                  {{ option }}
                </button>
              </div>
            </div>
            <div class="global-params-group">
              <div class="global-params-label">{{ $t('canvas.toolbar.videoAspectRatio') }}</div>
              <div class="global-params-options is-ratio">
                <button
                  v-for="option in videoAspectOptions"
                  :key="`video-${option}`"
                  type="button"
                  class="global-params-option is-ratio"
                  :class="{ active: globalParams.videoAspectRatio === option }"
                  :disabled="controlsLocked"
                  @click="emitGlobalParam('videoAspectRatio', option)"
                >
                  <span class="ratio-icon" aria-hidden="true" :style="ratioIconStyle(option)" />
                  <span>{{ option }}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
      <LocaleSwitcher />
      <button
        type="button"
        class="tips-toggle"
        :title="isDark ? $t('canvas.toolbar.toLight') : $t('canvas.toolbar.toDark')"
        @click="toggleTheme"
      >
        <svg-icon :icon="isDark ? 'tabler:sun' : 'tabler:moon'" />
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTheme } from '@/composables/useTheme'
import LocaleSwitcher from '@/components/common/LocaleSwitcher.vue'
import ModelPicker from '@/components/ModelPicker.vue'
import {
  FALLBACK_GLOBAL_GENERATION_DEFAULTS,
  IMAGE_ASPECT_OPTIONS,
  VIDEO_ASPECT_OPTIONS,
  VIDEO_RESOLUTION_OPTIONS,
} from '../utils/globalGenerationDefaults.js'

const { isDark, toggleTheme } = useTheme()
const { t, locale } = useI18n()
const baseUrl = import.meta.env.BASE_URL || '/canvas/'

const props = defineProps({
  projectId: { type: String, default: '' },
  projectName: { type: String, default: '' },
  projectOptions: { type: Array, default: () => [] },
  textModelOptions: { type: Array, default: () => [] },
  imageModelOptions: { type: Array, default: () => [] },
  videoModelOptions: { type: Array, default: () => [] },
  textModel: { type: String, default: '' },
  imageModel: { type: String, default: '' },
  videoModel: { type: String, default: '' },
  globalParams: {
    type: Object,
    default: () => ({ ...FALLBACK_GLOBAL_GENERATION_DEFAULTS }),
  },
  saveState: { type: String, default: 'idle' },
  storageError: { type: String, default: '' },
  controlsLocked: { type: Boolean, default: false },
  canUndo: { type: Boolean, default: false },
  canRedo: { type: Boolean, default: false },
  agentConnected: { type: Boolean, default: false },
})

const emit = defineEmits([
  'select-project',
  'create-project',
  'select-text-model',
  'select-image-model',
  'select-video-model',
  'update-global-params',
  'open-settings',
  'auto-layout',
  'fit-canvas',
  'open-agent-guide',
  'open-tour',
  'rename-project',
  'delete-project',
  'export-project',
  'import-project',
  'undo',
  'redo',
])

const renamingId = ref('')
const renamingValue = ref('')
const renameInputRef = ref(null)
const importInputRef = ref(null)

const imageAspectOptions = IMAGE_ASPECT_OPTIONS
const videoAspectOptions = VIDEO_ASPECT_OPTIONS
const videoResolutionOptions = VIDEO_RESOLUTION_OPTIONS

// ── 画布列表面板（本地渲染，不 teleport）──
const projectPanelVisible = ref(false)
const switcherRef = ref(null)
const globalParamsVisible = ref(false)
const globalParamsRef = ref(null)

const globalParamsSummary = computed(() => [
  props.globalParams?.imageAspectRatio,
  props.globalParams?.videoResolution,
  props.globalParams?.videoAspectRatio,
].filter(Boolean).join(' · '))

function ratioIconStyle(value) {
  const match = String(value || '').match(/(\d+)\s*[:：]\s*(\d+)/)
  if (!match) return { width: '14px', height: '14px' }
  const w = Number(match[1])
  const h = Number(match[2])
  const maxSide = 16
  if (w >= h) {
    return { width: `${maxSide}px`, height: `${Math.max(8, Math.round((maxSide * h) / w))}px` }
  }
  return { width: `${Math.max(8, Math.round((maxSide * w) / h))}px`, height: `${maxSide}px` }
}

function emitGlobalParam(key, value) {
  emit('update-global-params', { [key]: value })
}

let outsideCloseTimer = 0
let outsideCloseBound = false

function handleOutsidePointerDown(event) {
  const target = event.target
  if (!(target instanceof Node)) {
    globalParamsVisible.value = false
    projectPanelVisible.value = false
    return
  }
  // 点在对应触发器/面板内则保留；其余区域（含画布）关闭
  if (globalParamsRef.value?.contains(target)) return
  if (switcherRef.value?.contains(target)) return
  globalParamsVisible.value = false
  projectPanelVisible.value = false
}

function unbindOutsideClose() {
  if (outsideCloseTimer) {
    window.clearTimeout(outsideCloseTimer)
    outsideCloseTimer = 0
  }
  if (!outsideCloseBound) return
  outsideCloseBound = false
  window.removeEventListener('pointerdown', handleOutsidePointerDown, true)
}

function bindOutsideClose() {
  if (outsideCloseBound || outsideCloseTimer) return
  // 延后挂捕获监听，避免「打开」同一次 pointerdown 立刻把面板关掉
  outsideCloseTimer = window.setTimeout(() => {
    outsideCloseTimer = 0
    if (!projectPanelVisible.value && !globalParamsVisible.value) return
    outsideCloseBound = true
    window.addEventListener('pointerdown', handleOutsidePointerDown, true)
  }, 0)
}

watch(projectPanelVisible, (visible) => {
  if (visible) globalParamsVisible.value = false
})

watch(globalParamsVisible, (visible) => {
  if (visible) projectPanelVisible.value = false
})

watch([projectPanelVisible, globalParamsVisible], ([projectOpen, paramsOpen]) => {
  if (projectOpen || paramsOpen) bindOutsideClose()
  else unbindOutsideClose()
})

onBeforeUnmount(() => {
  unbindOutsideClose()
})

function handleSelectProject(value) {
  if (props.controlsLocked || renamingId.value) return
  projectPanelVisible.value = false
  emit('select-project', value)
}

function handleCreateProject() {
  projectPanelVisible.value = false
  emit('create-project')
}

function handleExportProject() {
  if (props.controlsLocked || !props.projectId) return
  projectPanelVisible.value = false
  emit('export-project', props.projectId)
}

function triggerImportProject() {
  if (props.controlsLocked) return
  importInputRef.value?.click()
}

function handleImportFileChange(event) {
  const input = event?.target
  const file = input?.files?.[0]
  if (input) input.value = ''
  if (!file) return
  projectPanelVisible.value = false
  emit('import-project', file)
}

function startRename(item) {
  renamingId.value = item.value
  renamingValue.value = item.label.replace(t('canvas.project.unsavedSuffix'), '')
  nextTick(() => {
    const input = Array.isArray(renameInputRef.value) ? renameInputRef.value[0] : renameInputRef.value
    input?.focus()
    input?.select()
  })
}

function commitRename() {
  const name = String(renamingValue.value || '').trim()
  if (renamingId.value && name) {
    emit('rename-project', { id: renamingId.value, name })
  }
  renamingId.value = ''
  renamingValue.value = ''
}

// 保存状态不在工具栏展示（自动保存静默进行，出错时由页面级 message 提示）
const currentProject = computed(() => (
  props.projectOptions.find((item) => item.value === props.projectId) || {
    label: props.projectName || t('canvas.project.defaultName'),
    nodeCount: 0,
  }
))

const currentProjectLabel = computed(() => currentProject.value.label || t('canvas.project.defaultName'))
const currentProjectMeta = computed(() => t('canvas.toolbar.nodeCount', { n: currentProject.value.nodeCount || 0 }))

function formatDate(value) {
  if (!value) return t('canvas.toolbar.unsaved')
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return t('canvas.toolbar.unsaved')
  return date.toLocaleString(locale.value, {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatProjectMeta(item) {
  return t('canvas.toolbar.projectMeta', { n: item.nodeCount || 0, date: formatDate(item.updatedAt) })
}
</script>

<style scoped lang="scss">
.agent-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--cf-text-tertiary);
  flex-shrink: 0;

  &.on {
    background: var(--cf-success, #34d399);
    box-shadow: 0 0 6px color-mix(in srgb, var(--cf-success, #34d399) 60%, transparent);
  }
}
// ── 现代工作台顶部栏：玻璃拟态 + 统一 32px 控件 ──
.canvas-toolbar {
  position: relative;
  z-index: 6;
  height: 54px;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 16px;
  border-bottom: 1px solid var(--cf-border);
  background: color-mix(in srgb, var(--cf-bg-surface) 95%, transparent);
}

.toolbar-cluster,
.toolbar-actions,
.toolbar-right,
.default-model-picks {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
}

.toolbar-actions {
  flex-shrink: 0;
}

.toolbar-divider {
  width: 1px;
  height: 18px;
  flex-shrink: 0;
  background: var(--cf-border);
}

.brand-home {
  display: inline-flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
  flex-shrink: 0;
  text-decoration: none;
  border-radius: 10px;
  padding: 4px 8px 4px 4px;
  transition: background 0.14s ease;

  &:hover {
    background: var(--cf-bg-subtle);
  }
}

.brand-mark {
  width: 32px;
  height: 32px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  border-radius: 9px;
  overflow: hidden;
}

.brand-icon {
  width: 28px;
  height: 28px;
  object-fit: contain;
  display: block;
  user-select: none;
  -webkit-user-drag: none;
}

.brand-text {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  line-height: 1.15;
  min-width: 0;
}

.brand-name {
  font-size: 15px;
  font-weight: 700;
  letter-spacing: -0.01em;
  white-space: nowrap;
  user-select: none;
  /* 与主站 --accent-gradient 一致（明暗皆陶土金，不跟画布暗色橙） */
  background: linear-gradient(135deg, #c45a48 0%, #b08a45 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.brand-sub {
  margin-top: 1px;
  font-size: 10px;
  font-weight: 400;
  letter-spacing: 0.04em;
  color: var(--cf-text-tertiary);
  white-space: nowrap;
  user-select: none;
}

.toolbar-right {
  margin-left: auto;
  flex-shrink: 1;
  gap: 12px;
}

// ── 图标按钮（主题切换）：品牌橙图标 + 淡橙底 ──
.tips-toggle {
  position: relative;
  width: 34px;
  height: 34px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  border: 1px solid var(--cf-brand-soft-strong);
  border-radius: 999px;
  background: var(--cf-brand-soft);
  color: var(--cf-brand);
  cursor: pointer;
  transition: color 0.13s ease, border-color 0.13s ease, background 0.13s ease;

  svg { width: 20px; height: 20px; }

  &:hover {
    border-color: var(--cf-brand);
    background: var(--cf-brand-soft-strong);
  }
  &.is-active {
    border-color: var(--cf-brand);
    background: var(--cf-brand-soft-strong);
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
}

// ── 项目切换 ──
.project-trigger {
  width: 238px;
  justify-content: space-between;
  padding: 0 10px 0 12px;
  border-radius: 999px;
  border-color: var(--cf-border);
  background: color-mix(in srgb, var(--cf-bg-elevated) 88%, transparent);
  transition: border-color 0.14s ease, box-shadow 0.14s ease;

  &:hover:not(:disabled) {
    border-color: var(--cf-border-strong);
  }
}

.project-trigger-main {
  min-width: 0;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  overflow: hidden;
  color: var(--cf-text-primary);
  font-weight: 850;
  text-overflow: ellipsis;
  white-space: nowrap;

  svg {
    flex-shrink: 0;
    color: var(--cf-brand);
  }
}

.project-trigger-meta {
  margin-left: auto;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--cf-bg-subtle);
  color: var(--cf-text-tertiary);
  font-size: 11px;
  font-weight: 750;
  white-space: nowrap;
}

.project-create-button {
  flex-shrink: 0;
  border-radius: 999px;
  border-color: var(--cf-brand-soft-strong);
  background: var(--cf-brand-soft);
  color: var(--cf-brand);

  &:hover {
    border-color: var(--cf-brand);
    background: var(--cf-brand-soft-strong);
    color: var(--cf-brand);
  }
}

// ── 通用按钮（胶囊形，对齐 drama/gateway 按钮语言；按下微缩回馈） ──
button {
  min-height: 32px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 12px;
  border: 1px solid var(--cf-border);
  border-radius: 999px;
  background: var(--cf-bg-elevated);
  color: var(--cf-text-secondary);
  font-size: 12px;
  font-weight: 850;
  transition: transform 0.1s ease;

  &:active:not(:disabled) {
    transform: scale(0.97);
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.42;
  }
}

// ── 动作区：图标 + 文字按钮 ──
.toolbar-actions button {
  min-height: 32px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 0 12px;
  border-color: transparent;
  border-radius: 999px;
  background: transparent;
  color: var(--cf-text-tertiary);
  font-size: 12px;
  font-weight: 750;
  transition: background 0.14s ease, color 0.14s ease;

  svg {
    width: 15px;
    height: 15px;
    flex-shrink: 0;
  }

  &:hover:not(:disabled) {
    background: var(--cf-bg-subtle);
    color: var(--cf-text-primary);
  }

  &.icon-action {
    width: 32px;
    height: 32px;
    min-height: 32px;
    padding: 0;
    justify-content: center;

    svg {
      width: 17px;
      height: 17px;
    }
  }
}

// ── 默认模型（文本 / 图片 / 视频）──
.default-model-picks {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.default-model-slot {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.default-model-label {
  flex-shrink: 0;
  color: var(--cf-text-tertiary);
  font-size: 11.5px;
  font-weight: 750;
  white-space: nowrap;
}

.default-model-picker {
  width: 148px;
  min-width: 0;
}

// ── 全局生成参数（视频模型右侧）──
.global-params {
  position: relative;
  flex-shrink: 0;
}

.global-params-trigger {
  max-width: 240px;
  min-height: 32px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 10px 0 11px;
  border-radius: 999px;
  border-color: var(--cf-border);
  background: color-mix(in srgb, var(--cf-bg-elevated) 88%, transparent);
  color: var(--cf-text-secondary);
  font-size: 12px;
  font-weight: 800;

  svg {
    width: 15px;
    height: 15px;
    flex-shrink: 0;
    color: var(--cf-brand);
  }

  .trigger-chevron {
    color: var(--cf-text-tertiary);
    transition: transform 0.16s ease;
  }

  &:hover:not(:disabled) {
    border-color: var(--cf-border-strong);
    color: var(--cf-text-primary);
  }

  &.open {
    border-color: var(--cf-brand);
    box-shadow: 0 0 0 3px var(--cf-brand-soft);

    .trigger-chevron {
      transform: rotate(180deg);
    }
  }
}

.global-params-trigger-label {
  flex-shrink: 0;
  white-space: nowrap;
}

.global-params-trigger-meta {
  min-width: 0;
  overflow: hidden;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--cf-bg-subtle);
  color: var(--cf-text-tertiary);
  font-size: 11px;
  font-weight: 750;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.global-params-panel {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  z-index: 3000;
  width: 292px;
  padding: 10px;
  border: 1px solid var(--cf-border);
  border-radius: 14px;
  background: color-mix(in srgb, var(--cf-bg-elevated) 97%, transparent);
  box-shadow: var(--cf-shadow-lg);
}

.global-params-head {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 4px 6px 10px;

  strong {
    color: var(--cf-text-primary);
    font-size: 13px;
    font-weight: 850;
  }

  span {
    color: var(--cf-text-tertiary);
    font-size: 11px;
    line-height: 1.35;
  }
}

.global-params-group {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 8px 6px;
  border-top: 1px solid var(--cf-border);
}

.global-params-label {
  color: var(--cf-text-secondary);
  font-size: 11.5px;
  font-weight: 800;
}

.global-params-options {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;

  &.is-ratio {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

.global-params-option {
  min-width: 0;
  min-height: 30px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 0 10px;
  border: 1px solid var(--cf-border);
  border-radius: 9px;
  background: var(--cf-bg-subtle);
  color: var(--cf-text-secondary);
  font-size: 11.5px;
  font-weight: 800;
  cursor: pointer;
  transition: border-color 0.13s ease, color 0.13s ease, background 0.13s ease;

  &.is-ratio {
    flex-direction: column;
    gap: 5px;
    min-height: 62px;
    padding: 9px 6px 8px;
    border-radius: 11px;
  }

  &:hover:not(:disabled):not(.active) {
    border-color: var(--cf-border-strong);
    color: var(--cf-text-primary);
  }

  &.active {
    border-color: var(--cf-brand);
    background: color-mix(in srgb, var(--cf-brand) 10%, var(--cf-bg-subtle));
    color: var(--cf-brand);
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

.ratio-icon {
  display: block;
  border: 1.5px solid currentColor;
  border-radius: 2px;
  opacity: 0.9;
}

// ── 项目列表下拉面板 ──
.project-switcher {
  position: relative;
  flex-shrink: 0;
}

.project-trigger.open {
  border-color: var(--cf-brand);
  box-shadow: 0 0 0 3px var(--cf-brand-soft);

  .trigger-chevron {
    transform: rotate(180deg);
  }
}

.trigger-chevron {
  color: var(--cf-text-tertiary);
  transition: transform 0.16s ease;
}

.project-panel {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  z-index: 3000;
  width: 316px;
  padding: 8px;
  border: 1px solid var(--cf-border);
  border-radius: 14px;
  background: color-mix(in srgb, var(--cf-bg-elevated) 97%, transparent);
  box-shadow: var(--cf-shadow-lg);
}

.project-panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 8px 10px;
  color: var(--cf-text-tertiary);
  font-size: 11px;

  strong {
    color: var(--cf-text-primary);
    font-size: 12.5px;
    font-weight: 850;
  }
}

.project-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 320px;
  overflow-y: auto;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }
}

.project-option {
  width: 100%;
  min-height: 50px;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  border: 1px solid transparent;
  border-radius: 10px;
  cursor: pointer;
  transition: background 0.13s ease, border-color 0.13s ease;

  &:hover {
    background: var(--cf-bg-subtle);
  }

  &.active {
    border-color: var(--cf-brand-soft-strong);
    background: var(--cf-brand-soft);
  }
}

.project-option-main {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.sample-badge {
  display: inline-flex;
  align-items: center;
  height: 18px;
  padding: 0 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--cf-brand-soft) 80%, transparent);
  color: var(--cf-brand);
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.02em;
}

.project-name {
  min-width: 0;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  overflow: hidden;
  color: var(--cf-text-primary);
  font-size: 13px;
  font-weight: 800;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.current-badge {
  flex-shrink: 0;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--cf-brand-soft);
  color: var(--cf-brand);
  font-size: 10.5px;
  font-weight: 800;
}

.project-meta {
  overflow: hidden;
  color: var(--cf-text-tertiary);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.project-option-actions {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  opacity: 0;
  transition: opacity 0.13s ease;
}

.project-option:hover .project-option-actions {
  opacity: 1;
}

.project-action-btn {
  width: 26px;
  height: 26px;
  min-height: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--cf-text-tertiary);
  font-size: 14px;

  &:hover:not(:disabled) {
    background: var(--cf-bg-subtle);
    color: var(--cf-text-primary);
  }

  &.is-danger:hover:not(:disabled) {
    background: var(--cf-error-soft);
    color: var(--cf-error);
  }
}

.project-rename-input {
  width: 100%;
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--cf-brand);
  border-radius: 7px;
  outline: none;
  background: var(--cf-bg-surface);
  color: var(--cf-text-primary);
  font-size: 13px;
  font-weight: 750;
}

.project-panel-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  margin-top: 8px;
}

.project-new-btn {
  grid-column: 1 / -1;
  width: 100%;
  min-height: 34px;
  justify-content: center;
  gap: 6px;
  border-style: dashed;
  border-color: var(--cf-border-strong);
  border-radius: 10px;
  background: transparent;
  color: var(--cf-text-secondary);
  font-size: 12px;
  font-weight: 800;

  &:hover:not(:disabled) {
    border-color: var(--cf-brand);
    background: var(--cf-brand-soft);
    color: var(--cf-brand);
  }
}

.project-pack-btn {
  min-height: 32px;
  justify-content: center;
  gap: 5px;
  border: 1px solid var(--cf-border-strong);
  border-radius: 10px;
  background: var(--cf-bg-subtle);
  color: var(--cf-text-secondary);
  font-size: 12px;
  font-weight: 750;

  &:hover:not(:disabled) {
    border-color: var(--cf-brand);
    color: var(--cf-brand);
    background: var(--cf-brand-soft);
  }
}

.project-import-input {
  display: none;
}
</style>