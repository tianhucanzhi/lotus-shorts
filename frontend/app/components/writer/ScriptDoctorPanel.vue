<template>
  <div class="doctor-shell">
    <div class="doc-head">
      <div class="doc-title">
        <Stethoscope :size="15" class="accent-icon" />
        <span>AI 剧本医生 · 5 维量化诊断</span>
      </div>
      <button
        type="button"
        class="btn btn-primary btn-xs"
        :disabled="loading || !script?.trim()"
        @click="runDiagnose"
      >
        <Loader2 v-if="loading" :size="12" class="spin" />
        <Sparkles v-else :size="12" />
        <span>{{ loading ? '诊断中...' : (result ? '重新诊断' : '开始诊断') }}</span>
      </button>
    </div>

    <div v-if="!result && !loading" class="doc-empty">
      <p>从<strong>前3秒钩子、冲突爽点、台词网感、集尾卡点、AI视频可拍性</strong> 5 个维度全面体检，并生成可一键替换的精修方案。</p>
    </div>

    <template v-if="result">
      <!-- 总分卡片 -->
      <div class="doc-score-card">
        <div :class="['score-ring', scoreTier(result.overallScore)]">
          <b>{{ result.overallScore }}</b>
          <span>分</span>
        </div>
        <div class="score-verdict">
          <div class="verdict-label">主编总评</div>
          <p>{{ result.verdict }}</p>
        </div>
      </div>

      <!-- 五维进度条 -->
      <div class="dim-list">
        <div v-for="(dim, key) in result.dimensions" :key="key" class="dim-item">
          <div class="dim-row">
            <span class="dim-name">
              {{ dim.label }}
              <em v-if="key === 'filmability'" class="film-tag">AI出片关键</em>
            </span>
            <b :class="['dim-val', scoreTier(dim.score)]">{{ dim.score }}</b>
          </div>
          <div class="dim-bar">
            <div :class="['dim-fill', scoreTier(dim.score)]" :style="{ width: `${dim.score}%` }" />
          </div>
          <div v-if="dim.comment" class="dim-comment">{{ dim.comment }}</div>
        </div>
      </div>

      <!-- 可一键采纳的优化建议 -->
      <div v-if="result.issues?.length" class="issue-section">
        <div class="issue-sec-head">可一键采纳的修改建议（{{ result.issues.length }}）</div>
        <div v-for="(it, idx) in result.issues" :key="idx" class="issue-card">
          <div class="issue-top">
            <span :class="['sev-tag', `sev-${it.severity}`]">
              {{ it.severity === 'high' ? '高优先' : it.severity === 'medium' ? '建议改' : '润色' }}
            </span>
            <span class="dim-pill">{{ dimLabel(it.dimension) }}</span>
          </div>
          <div v-if="it.quote" class="issue-quote">「{{ it.quote }}」</div>
          <div class="issue-desc">{{ it.issue }}</div>
          <div v-if="it.suggestion" class="issue-sug">建议：{{ it.suggestion }}</div>
          <div v-if="it.replacement" class="issue-replace">
            <div class="ir-label">推荐替换：</div>
            <pre>{{ it.replacement }}</pre>
            <button
              type="button"
              class="btn btn-primary btn-xs apply-btn"
              :disabled="appliedIdx.has(idx)"
              @click="applySuggestion(it, idx)"
            >
              <Check :size="12" />
              <span>{{ appliedIdx.has(idx) ? '已采纳' : '一键采纳修改' }}</span>
            </button>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { Check, Loader2, Sparkles, Stethoscope } from 'lucide-vue-next'
import { writerAPI } from '~/composables/useApi'
import { toastError } from '~/composables/useToast'

const props = defineProps<{
  dramaId: number
  beatId?: number | null
  episodeNumber?: number
  script: string
  initialDiagnosis?: any
  model?: string
  configId?: number
}>()

const emit = defineEmits<{
  (e: 'diagnosed', result: any): void
  (e: 'apply-replacement', payload: { quote: string; replacement: string }): void
}>()

const loading = ref(false)
const result = ref<any>(props.initialDiagnosis || null)
const appliedIdx = ref<Set<number>>(new Set())

watch(() => props.initialDiagnosis, (val) => {
  result.value = val || null
  appliedIdx.value = new Set()
})

function scoreTier(n: number) {
  if (n >= 85) return 'is-high'
  if (n >= 70) return 'is-mid'
  return 'is-low'
}

function dimLabel(d: string) {
  return ({
    hook: '前3秒钩子',
    conflict: '冲突爽点',
    dialogue: '台词网感',
    cliffhanger: '集尾卡点',
    filmability: 'AI可拍性',
  } as Record<string, string>)[d] || d
}

async function runDiagnose() {
  if (!props.script?.trim()) return
  loading.value = true
  appliedIdx.value = new Set()
  try {
    const res = await writerAPI.diagnose(props.dramaId, {
      beatId: props.beatId || undefined,
      episodeNumber: props.episodeNumber || 1,
      script: props.script,
      model: props.model,
      configId: props.configId,
    })
    result.value = res
    emit('diagnosed', res)
  } catch (err) {
    toastError(err)
  } finally {
    loading.value = false
  }
}

function applySuggestion(it: any, idx: number) {
  emit('apply-replacement', { quote: it.quote, replacement: it.replacement })
  appliedIdx.value = new Set([...appliedIdx.value, idx])
}
</script>

<style scoped>
.doctor-shell {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.doc-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.doc-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 800;
  color: var(--text-0);
}
.accent-icon { color: var(--accent); }
.doc-empty {
  padding: 16px 12px;
  border-radius: var(--radius);
  border: 1px dashed var(--border);
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-3);
}
.doc-empty p { margin: 0; }

.doc-score-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  border-radius: var(--radius);
  background: var(--bg-subtle, var(--bg-1));
  border: 1px solid var(--border);
}
.score-ring {
  width: 54px;
  height: 54px;
  border-radius: 50%;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border: 3px solid var(--accent);
  line-height: 1;
}
.score-ring b { font-size: 19px; font-weight: 800; }
.score-ring span { font-size: 9.5px; opacity: 0.75; margin-top: 1px; }
.score-ring.is-high { border-color: var(--success, #16a34a); color: var(--success, #16a34a); }
.score-ring.is-mid { border-color: #d97706; color: #d97706; }
.score-ring.is-low { border-color: #dc2626; color: #dc2626; }
.score-verdict { min-width: 0; }
.verdict-label { font-size: 10.5px; font-weight: 700; color: var(--text-3); margin-bottom: 3px; }
.score-verdict p { margin: 0; font-size: 12px; line-height: 1.5; color: var(--text-1); }

.dim-list {
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.dim-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 11.5px;
  margin-bottom: 4px;
}
.dim-name { font-weight: 700; color: var(--text-1); display: inline-flex; align-items: center; gap: 5px; }
.film-tag {
  font-style: normal;
  font-size: 9.5px;
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--accent-bg);
  color: var(--accent-text);
}
.dim-val.is-high { color: var(--success, #16a34a); }
.dim-val.is-mid { color: #d97706; }
.dim-val.is-low { color: #dc2626; }
.dim-bar {
  height: 6px;
  border-radius: 999px;
  background: var(--bg-2, var(--bg-hover));
  overflow: hidden;
}
.dim-fill {
  height: 100%;
  border-radius: 999px;
  transition: width 0.35s ease;
}
.dim-fill.is-high { background: var(--success, #16a34a); }
.dim-fill.is-mid { background: #f59e0b; }
.dim-fill.is-low { background: #ef4444; }
.dim-comment {
  font-size: 11px;
  color: var(--text-3);
  margin-top: 3px;
  line-height: 1.4;
}

.issue-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.issue-sec-head {
  font-size: 11.5px;
  font-weight: 800;
  color: var(--text-2);
}
.issue-card {
  padding: 10px;
  border-radius: var(--radius);
  border: 1px solid var(--border);
  background: var(--surface-raised);
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 11.5px;
}
.issue-top {
  display: flex;
  align-items: center;
  gap: 6px;
}
.sev-tag {
  font-size: 10px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 999px;
}
.sev-tag.sev-high { background: rgba(239, 68, 68, 0.12); color: #dc2626; }
.sev-tag.sev-medium { background: rgba(245, 158, 11, 0.14); color: #b45309; }
.sev-tag.sev-low { background: var(--bg-2); color: var(--text-2); }
.dim-pill {
  font-size: 10px;
  font-weight: 600;
  color: var(--text-3);
}
.issue-quote {
  padding: 5px 8px;
  border-radius: 6px;
  background: rgba(239, 68, 68, 0.06);
  color: var(--text-2);
  font-size: 11px;
  line-height: 1.45;
}
.issue-desc { color: var(--text-0); font-weight: 600; line-height: 1.45; }
.issue-sug { color: var(--text-3); line-height: 1.45; }
.issue-replace {
  margin-top: 3px;
  padding: 7px 8px;
  border-radius: 7px;
  background: rgba(22, 163, 74, 0.07);
  border: 1px solid rgba(22, 163, 74, 0.22);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.ir-label { font-size: 10.5px; font-weight: 700; color: var(--success, #16a34a); }
.issue-replace pre {
  margin: 0;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: inherit;
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--text-0);
}
.apply-btn { align-self: flex-end; }
.btn-xs { height: 25px; padding: 0 9px; font-size: 11px; }
.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
