<template>
  <div v-if="selectedText" class="inline-refine-box">
    <div class="ir-bar">
      <div class="ir-tag">
        <Wand2 :size="12" />
        <span>已选 {{ selectedText.length }} 字 · 划词 AI 精修</span>
      </div>
      <div class="ir-actions">
        <button
          v-for="act in quickActions"
          :key="act.id"
          type="button"
          class="ir-chip"
          :disabled="streaming"
          @click="runRefine(act.id)"
        >{{ act.label }}</button>
      </div>
      <button type="button" class="ir-close" title="关闭" @click="$emit('clear')">
        <X :size="13" />
      </button>
    </div>

    <div class="ir-custom-row">
      <input
        v-model="customPrompt"
        type="text"
        class="ir-input"
        placeholder="或输入自定义精修要求（如：让女主语气更冷淡克制、加一个摔杯子的动作）..."
        :disabled="streaming"
        @keydown.enter.prevent="runRefine('custom')"
      />
      <button
        type="button"
        class="btn btn-primary btn-xs"
        :disabled="streaming || !customPrompt.trim()"
        @click="runRefine('custom')"
      >
        <Loader2 v-if="streaming" :size="12" class="spin" />
        <span>执行精修</span>
      </button>
    </div>

    <!-- 流式结果 + 红绿 Diff 对比采纳区 -->
    <div v-if="streaming || refinedText" class="ir-diff-panel">
      <div class="ir-diff-grid">
        <div class="diff-col is-old">
          <div class="diff-col-head">修改前（原文）</div>
          <pre class="diff-pre">{{ selectedText }}</pre>
        </div>
        <div class="diff-col is-new">
          <div class="diff-col-head">
            <span>AI 精修后</span>
            <span v-if="streaming" class="streaming-dot">生成中...</span>
          </div>
          <pre class="diff-pre">{{ refinedText || '...' }}</pre>
        </div>
      </div>

      <div class="ir-diff-foot">
        <button v-if="streaming" type="button" class="btn btn-xs" @click="stopStream">停止生成</button>
        <template v-else>
          <button type="button" class="btn btn-xs" @click="refinedText = ''">放弃</button>
          <button type="button" class="btn btn-xs" @click="runRefine(lastAction)">
            <RotateCcw :size="12" />
            <span>换一版</span>
          </button>
          <button type="button" class="btn btn-primary btn-xs" @click="acceptRefine">
            <Check :size="12" />
            <span>一键采纳替换</span>
          </button>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { Check, Loader2, RotateCcw, Wand2, X } from 'lucide-vue-next'
import { writerAPI } from '~/composables/useApi'
import { toastError } from '~/composables/useToast'

const props = defineProps<{
  dramaId: number
  selectedText: string
  fullScript: string
  model?: string
  configId?: number
}>()

const emit = defineEmits<{
  (e: 'accept', newText: string): void
  (e: 'clear'): void
}>()

const quickActions = [
  { id: 'add_conflict', label: '加冲突张力' },
  { id: 'colloquial', label: '改口语网感' },
  { id: 'add_twist', label: '加小反转' },
  { id: 'tighten', label: '压缩提节奏' },
  { id: 'expand_visual', label: '强化AI可拍画面' },
  { id: 'banned_words', label: '屏蔽词合规' },
]

const customPrompt = ref('')
const streaming = ref(false)
const refinedText = ref('')
const lastAction = ref('add_conflict')
let abortCtrl: AbortController | null = null

async function runRefine(action: string) {
  if (!props.selectedText.trim()) return
  lastAction.value = action
  refinedText.value = ''
  streaming.value = true
  abortCtrl = new AbortController()
  try {
    await writerAPI.refineSelection(props.dramaId, {
      selectedText: props.selectedText,
      fullScript: props.fullScript,
      action,
      customInstruction: customPrompt.value.trim() || undefined,
      model: props.model,
      configId: props.configId,
    }, {
      signal: abortCtrl.signal,
      onChunk: (chunk) => {
        refinedText.value += chunk
      },
      onDone: (payload) => {
        if (payload?.text) refinedText.value = payload.text
      },
    })
  } catch (err: any) {
    if (err?.name !== 'AbortError') toastError(err)
  } finally {
    streaming.value = false
    abortCtrl = null
  }
}

function stopStream() {
  abortCtrl?.abort()
}

function acceptRefine() {
  if (!refinedText.value.trim()) return
  emit('accept', refinedText.value)
  refinedText.value = ''
}
</script>

<style scoped>
.inline-refine-box {
  border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--border));
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--accent-bg) 22%, var(--surface-raised));
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.ir-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.ir-tag {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  font-weight: 700;
  color: var(--accent-text);
  flex-shrink: 0;
}
.ir-actions {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  flex: 1;
}
.ir-chip {
  height: 24px;
  padding: 0 9px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface-raised);
  color: var(--text-1);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.14s ease;
}
.ir-chip:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent-text);
}
.ir-close {
  width: 24px;
  height: 24px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.ir-custom-row {
  display: flex;
  gap: 7px;
}
.ir-input {
  flex: 1;
  min-width: 0;
  height: 28px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface-raised);
  color: var(--text-0);
  font-size: 12px;
}
.ir-diff-panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 6px;
  border-top: 1px solid var(--border);
}
.ir-diff-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.diff-col {
  border-radius: 8px;
  padding: 8px 10px;
  border: 1px solid var(--border);
}
.diff-col.is-old {
  background: rgba(239, 68, 68, 0.06);
  border-color: rgba(239, 68, 68, 0.25);
}
.diff-col.is-new {
  background: rgba(22, 163, 74, 0.07);
  border-color: rgba(22, 163, 74, 0.28);
}
.diff-col-head {
  display: flex;
  justify-content: space-between;
  font-size: 10.5px;
  font-weight: 700;
  color: var(--text-2);
  margin-bottom: 5px;
}
.streaming-dot {
  color: var(--accent-text);
}
.diff-pre {
  margin: 0;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: inherit;
  font-size: 12px;
  line-height: 1.55;
  color: var(--text-0);
  max-height: 180px;
  overflow-y: auto;
}
.ir-diff-foot {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
}
.btn-xs {
  height: 26px;
  padding: 0 10px;
  font-size: 11.5px;
}
.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

@media (max-width: 860px) {
  .ir-diff-grid { grid-template-columns: 1fr; }
}
@media (max-width: 768px) {
  .ir-actions {
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
    -webkit-overflow-scrolling: touch;
    width: 100%;
  }
  .ir-actions::-webkit-scrollbar { display: none; }
  .ir-chip { flex-shrink: 0; }
  .ir-custom-row {
    flex-direction: column;
    align-items: stretch;
  }
  .ir-custom-row .btn { justify-content: center; height: 32px; }
}
</style>
