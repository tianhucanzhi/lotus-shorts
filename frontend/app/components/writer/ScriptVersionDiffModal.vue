<template>
  <div v-if="open" class="modal-mask" @click.self="$emit('close')">
    <div class="modal-card">
      <div class="modal-head">
        <div class="mh-title">
          <GitCompare :size="16" class="accent-icon" />
          <h3>剧本版本对比 · EP{{ episodeNumber }}</h3>
        </div>
        <button type="button" class="close-btn" @click="$emit('close')"><X :size="16" /></button>
      </div>

      <div class="diff-body">
        <div class="diff-col">
          <div class="col-head">
            <span>{{ leftLabel }}</span>
            <span class="wc">{{ (leftText || '').length }} 字</span>
          </div>
          <div class="diff-lines">
            <div v-for="(row, i) in diffRows" :key="'l' + i" :class="['dline', row.leftCls]">
              <span class="ln">{{ row.leftNo || '' }}</span>
              <span class="txt">{{ row.left }}</span>
            </div>
          </div>
        </div>
        <div class="diff-col">
          <div class="col-head">
            <span>{{ rightLabel }}</span>
            <span class="wc">{{ (rightText || '').length }} 字</span>
          </div>
          <div class="diff-lines">
            <div v-for="(row, i) in diffRows" :key="'r' + i" :class="['dline', row.rightCls]">
              <span class="ln">{{ row.rightNo || '' }}</span>
              <span class="txt">{{ row.right }}</span>
            </div>
          </div>
        </div>
      </div>

      <div class="modal-foot">
        <span class="diff-stat">共 {{ changedCount }} 行存在差异</span>
        <button type="button" class="btn btn-sm" @click="$emit('close')">关闭</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { GitCompare, X } from 'lucide-vue-next'

const props = defineProps<{
  open: boolean
  episodeNumber: number
  leftLabel: string
  leftText: string
  rightLabel: string
  rightText: string
}>()

defineEmits<{ (e: 'close'): void }>()

const diffRows = computed(() => {
  const a = String(props.leftText || '').split(/\r?\n/)
  const b = String(props.rightText || '').split(/\r?\n/)
  const maxLen = Math.max(a.length, b.length)
  const rows: Array<{ leftNo: number | null; left: string; leftCls: string; rightNo: number | null; right: string; rightCls: string }> = []
  for (let i = 0; i < maxLen; i++) {
    const la = a[i] ?? ''
    const lb = b[i] ?? ''
    const same = la === lb
    rows.push({
      leftNo: i < a.length ? i + 1 : null,
      left: la,
      leftCls: same ? '' : (la ? 'is-del' : 'is-empty'),
      rightNo: i < b.length ? i + 1 : null,
      right: lb,
      rightCls: same ? '' : (lb ? 'is-add' : 'is-empty'),
    })
  }
  return rows
})

const changedCount = computed(() => diffRows.value.filter(r => r.leftCls || r.rightCls).length)
</script>

<style scoped>
.modal-mask {
  position: fixed;
  inset: 0;
  z-index: 900;
  background: rgba(15, 14, 12, 0.52);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}
.modal-card {
  width: min(1040px, 100%);
  max-height: 85vh;
  background: var(--surface-raised);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 13px 18px;
  border-bottom: 1px solid var(--border);
}
.mh-title { display: flex; align-items: center; gap: 8px; }
.mh-title h3 { margin: 0; font-size: 14.5px; font-weight: 800; }
.accent-icon { color: var(--accent); }
.close-btn { border: none; background: transparent; color: var(--text-3); cursor: pointer; }
.diff-body {
  display: grid;
  grid-template-columns: 1fr 1fr;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}
.diff-col {
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-right: 1px solid var(--border);
}
.diff-col:last-child { border-right: 0; }
.col-head {
  display: flex;
  justify-content: space-between;
  padding: 8px 12px;
  font-size: 11.5px;
  font-weight: 700;
  color: var(--text-2);
  background: var(--bg-subtle, var(--bg-1));
  border-bottom: 1px solid var(--border);
}
.wc { color: var(--text-3); font-weight: 500; }
.diff-lines {
  overflow-y: auto;
  padding: 8px 0;
  font-size: 12px;
  line-height: 1.6;
}
.dline {
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr);
  padding: 1px 10px;
}
.dline.is-del { background: rgba(239, 68, 68, 0.1); }
.dline.is-add { background: rgba(22, 163, 74, 0.1); }
.dline.is-empty { background: var(--bg-subtle, var(--bg-1)); opacity: 0.5; }
.ln { color: var(--text-3); font-size: 10.5px; user-select: none; }
.txt { white-space: pre-wrap; word-break: break-word; color: var(--text-0); }
.modal-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
  border-top: 1px solid var(--border);
}
.diff-stat { font-size: 12px; color: var(--text-3); }
@media (max-width: 768px) {
  .modal-mask { padding: 8px; }
  .modal-card { max-height: 92dvh; }
  .diff-body {
    grid-template-columns: 1fr;
    overflow-y: auto;
  }
  .diff-col {
    border-right: 0;
    border-bottom: 1px solid var(--border);
  }
  .diff-lines { max-height: 36dvh; }
}
</style>
