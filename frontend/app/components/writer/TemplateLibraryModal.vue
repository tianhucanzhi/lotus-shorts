<template>
  <div v-if="open" class="modal-mask" @click.self="$emit('close')">
    <div class="modal-card">
      <div class="modal-head">
        <div class="mh-title">
          <BookOpen :size="16" class="accent-icon" />
          <h3>爆款拉片模板库</h3>
        </div>
        <button type="button" class="close-btn" @click="$emit('close')"><X :size="16" /></button>
      </div>

      <div class="modal-tabs">
        <button type="button" :class="['mtab', { on: tab === 'list' }]" @click="tab = 'list'">
          精选结构模板（{{ templates.length }}）
        </button>
        <button type="button" :class="['mtab', { on: tab === 'deconstruct' }]" @click="tab = 'deconstruct'">
          AI 爆款拉片拆解
        </button>
      </div>

      <div class="modal-body">
        <!-- 模板列表 -->
        <div v-if="tab === 'list'" class="tpl-list-wrap">
          <div v-if="trackFilters.length > 2" class="tpl-filter-bar">
            <button
              v-for="tr in trackFilters"
              :key="tr"
              type="button"
              :class="['tpl-filter-chip', { on: activeTrack === tr }]"
              @click="activeTrack = tr"
            >{{ tr }}</button>
          </div>
          <div class="tpl-grid">
          <div v-for="tpl in filteredTemplates" :key="tpl.id" class="tpl-card">
            <div class="tpl-head">
              <strong>{{ tpl.name }}</strong>
              <span class="tpl-track">{{ tpl.genreTrack }}</span>
              <span v-if="tpl.isBuiltin" class="tpl-builtin">内置</span>
              <button v-else type="button" class="tpl-del" title="删除" @click="removeTpl(tpl.id)">
                <Trash2 :size="12" />
              </button>
            </div>
            <p class="tpl-desc">{{ tpl.description }}</p>
            <div class="tpl-meta">
              <div v-if="tpl.structure?.hookFormula"><b>开场钩子：</b>{{ tpl.structure.hookFormula }}</div>
              <div v-if="tpl.structure?.pacingCurve"><b>节奏曲线：</b>{{ tpl.structure.pacingCurve }}</div>
              <div v-if="tpl.structure?.cliffhangerStyle"><b>卡点手法：</b>{{ tpl.structure.cliffhangerStyle }}</div>
            </div>
            <div class="tpl-foot">
              <button type="button" class="btn btn-primary btn-xs" @click="selectTpl(tpl)">
                <Check :size="12" />
                <span>套用此节奏模板</span>
              </button>
            </div>
          </div>
          </div>
        </div>

        <!-- AI 拉片拆解 -->
        <div v-else class="decon-form">
          <p class="decon-hint">粘贴任意爆款短剧剧本片段或故事大纲，AI 将自动剥离原剧情专有名词，提炼出一套可反复复用的商业节奏公式并存入模板库。</p>
          <div class="decon-row">
            <input v-model="deconName" type="text" placeholder="模板名称（选填，AI 可自动命名）" />
            <input v-model="deconTrack" type="text" placeholder="赛道（如：重生逆袭 / 都市爽剧）" />
          </div>
          <textarea
            v-model="deconSource"
            rows="8"
            placeholder="粘贴参考爆款剧本或故事原文（至少 30 字）..."
          />
          <div class="decon-foot">
            <button
              type="button"
              class="btn btn-primary"
              :disabled="deconLoading || deconSource.trim().length < 30"
              @click="runDeconstruct"
            >
              <Loader2 v-if="deconLoading" :size="14" class="spin" />
              <Sparkles v-else :size="14" />
              <span>{{ deconLoading ? 'AI 正在拉片拆解...' : 'AI 拆解并保存到模板库' }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { BookOpen, Check, Loader2, Sparkles, Trash2, X } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { writerAPI } from '~/composables/useApi'
import { toastError } from '~/composables/useToast'

const props = defineProps<{
  open: boolean
  model?: string
  configId?: number
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'select', tpl: { name: string; content: string }): void
}>()

const tab = ref<'list' | 'deconstruct'>('list')
const templates = ref<any[]>([])
const activeTrack = ref('全部')
const trackFilters = computed(() => ['全部', ...Array.from(new Set(templates.value.map(t => t.genreTrack).filter(Boolean)))])
const filteredTemplates = computed(() => activeTrack.value === '全部' ? templates.value : templates.value.filter(t => t.genreTrack === activeTrack.value))
const deconName = ref('')
const deconTrack = ref('')
const deconSource = ref('')
const deconLoading = ref(false)

async function loadTemplates() {
  try {
    templates.value = await writerAPI.templates()
  } catch (err) {
    toastError(err)
  }
}

watch(() => props.open, (v) => {
  if (v) loadTemplates()
})

function selectTpl(tpl: any) {
  const st = tpl.structure || {}
  const content = [
    `模板：${tpl.name}（${tpl.genreTrack}）`,
    st.hookFormula ? `开场钩子公式：${st.hookFormula}` : '',
    st.pacingCurve ? `节奏推进曲线：${st.pacingCurve}` : '',
    st.cliffhangerStyle ? `集尾卡点手法：${st.cliffhangerStyle}` : '',
    st.dialogueStyle ? `台词风格：${st.dialogueStyle}` : '',
  ].filter(Boolean).join('\n')
  emit('select', { name: tpl.name, content })
  emit('close')
}

async function runDeconstruct() {
  deconLoading.value = true
  try {
    const saved = await writerAPI.deconstructTemplate({
      sourceText: deconSource.value,
      name: deconName.value.trim() || undefined,
      genreTrack: deconTrack.value.trim() || undefined,
      model: props.model,
      configId: props.configId,
      save: true,
    })
    toast.success(`已拆解并保存模板「${saved.name}」`)
    deconName.value = ''
    deconTrack.value = ''
    deconSource.value = ''
    await loadTemplates()
    tab.value = 'list'
  } catch (err) {
    toastError(err)
  } finally {
    deconLoading.value = false
  }
}

async function removeTpl(id: number) {
  try {
    await writerAPI.deleteTemplate(id)
    templates.value = templates.value.filter(t => t.id !== id)
    toast.success('已删除模板')
  } catch (err) {
    toastError(err)
  }
}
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
  width: min(860px, 100%);
  max-height: 84vh;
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
  padding: 14px 18px;
  border-bottom: 1px solid var(--border);
}
.mh-title { display: flex; align-items: center; gap: 8px; }
.mh-title h3 { margin: 0; font-size: 15px; font-weight: 800; }
.accent-icon { color: var(--accent); }
.close-btn {
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
}
.modal-tabs {
  display: flex;
  gap: 8px;
  padding: 10px 18px 0;
  border-bottom: 1px solid var(--border);
}
.mtab {
  padding: 7px 14px;
  border: none;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--text-3);
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
}
.mtab.on {
  color: var(--accent-text);
  border-bottom-color: var(--accent);
}
.modal-body {
  padding: 16px 18px;
  overflow-y: auto;
  flex: 1;
}
.tpl-list-wrap {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.tpl-filter-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.tpl-filter-chip {
  height: 25px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--bg-subtle, var(--bg-1));
  color: var(--text-2);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}
.tpl-filter-chip.on {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}
.tpl-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.tpl-card {
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 12px 14px;
  background: var(--bg-subtle, var(--bg-1));
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.tpl-head {
  display: flex;
  align-items: center;
  gap: 6px;
}
.tpl-head strong { font-size: 13px; color: var(--text-0); flex: 1; }
.tpl-track {
  font-size: 10.5px;
  font-weight: 700;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--accent-bg);
  color: var(--accent-text);
}
.tpl-builtin {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--bg-2);
  color: var(--text-3);
}
.tpl-del {
  border: none;
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
}
.tpl-desc {
  margin: 0;
  font-size: 11.5px;
  color: var(--text-2);
  line-height: 1.45;
}
.tpl-meta {
  font-size: 11px;
  color: var(--text-3);
  display: flex;
  flex-direction: column;
  gap: 3px;
  line-height: 1.45;
}
.tpl-foot {
  display: flex;
  justify-content: flex-end;
  margin-top: auto;
}
.btn-xs { height: 26px; padding: 0 10px; font-size: 11.5px; }

.decon-form {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.decon-hint { margin: 0; font-size: 12.5px; color: var(--text-2); line-height: 1.5; }
.decon-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.decon-row input,
.decon-form textarea {
  width: 100%;
  box-sizing: border-box;
  padding: 9px 11px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg-input, var(--surface-base));
  color: var(--text-0);
  font-family: inherit;
  font-size: 12.5px;
}
.decon-foot { display: flex; justify-content: flex-end; }
.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

@media (max-width: 720px) {
  .modal-mask { padding: 8px; }
  .modal-card { max-height: 92dvh; }
  .modal-body { padding: 12px; }
  .tpl-grid, .decon-row { grid-template-columns: 1fr; }
}
</style>
