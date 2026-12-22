<template>
  <div class="studio-editor">
    <!-- 左栏：分集目录树 + 故事圣经速查 -->
    <aside class="se-left">
      <div class="se-left-head">
        <span>分集目录</span>
        <span class="se-cnt">{{ beats.length }} 集</span>
      </div>
      <div class="se-ep-list">
        <button
          v-for="b in beats"
          :key="b.id"
          type="button"
          :class="['se-ep-item', { active: activeBeat?.id === b.id }]"
          @click="selectBeat(b)"
        >
          <span :class="['ep-dot', `st-${b.status}`]" />
          <span class="ep-num">EP{{ String(b.episodeNumber).padStart(2, '0') }}</span>
          <span class="ep-name">{{ b.title }}</span>
          <span v-if="b.isPaywall" class="ep-star" title="付费卡点">★</span>
        </button>
      </div>

      <!-- 故事圣经速查 -->
      <div v-if="bible?.characters?.length" class="se-bible-mini">
        <div class="se-mini-head">人物速查</div>
        <div v-for="c in bible.characters" :key="c.id || c.name" class="mini-char">
          <strong>{{ c.name }}</strong>
          <span>{{ c.role }}</span>
          <p v-if="c.catchphrase">口癖：{{ c.catchphrase }}</p>
        </div>
      </div>
    </aside>

    <!-- 中栏：核心沉浸式剧本编辑区 -->
    <main class="se-center">
      <template v-if="activeBeat">
        <div class="se-toolbar">
          <div class="se-title-wrap">
            <span class="se-ep-pill">EP{{ String(activeBeat.episodeNumber).padStart(2, '0') }}</span>
            <strong class="se-title">{{ activeBeat.title }}</strong>
            <span v-if="activeBeat.isPaywall" class="paywall-pill">★ 付费卡点</span>
          </div>

          <div class="se-metrics">
            <span>{{ charCount }} 字</span>
            <span>·</span>
            <span>约 {{ estimatedDurationText }}</span>
            <span>·</span>
            <span>{{ sceneCount }} 场</span>
          </div>

          <div class="se-actions">
            <button
              type="button"
              :class="['btn btn-xs', { 'btn-active': previewMode }]"
              @click="previewMode = !previewMode"
            >
              <Eye :size="12" />
              <span>{{ previewMode ? '返回编辑' : '排版预览' }}</span>
            </button>
            <button
              v-if="syncedEpisodeScript"
              type="button"
              class="btn btn-xs"
              @click="diffModalOpen = true"
            >
              <GitCompare :size="12" />
              <span>版本对比</span>
            </button>
            <button type="button" class="btn btn-xs" :disabled="saving" @click="saveDraft">
              <Save :size="12" />
              <span>{{ saving ? '保存中' : '保存' }}</span>
            </button>
            <button type="button" class="btn btn-primary btn-xs" :disabled="syncing" @click="$emit('sync-one', activeBeat.id)">
              <Send :size="12" />
              <span>同步本集</span>
            </button>
          </div>
        </div>

        <!-- 划词 AI 精修 + Diff 对比条 -->
        <InlineDiffPopover
          :drama-id="dramaId"
          :selected-text="selectedText"
          :full-script="draftText"
          :model="model"
          :config-id="configId"
          @accept="applyInlineReplace"
          @clear="clearSelection"
        />

        <!-- 编辑器 / 标准剧本高亮预览 -->
        <div class="se-editor-body">
          <textarea
            v-if="!previewMode"
            ref="textareaEl"
            v-model="draftText"
            class="se-textarea"
            :disabled="streaming"
            placeholder="点击下方「AI 流式生成本集剧本」，或直接在此按标准短剧格式撰写：
## S1 | 内景 · 宴会厅 | 夜
动作描写（自然段，不写运镜）...
角色名：（神态/语气）台词内容...

提示：用鼠标划选任意一段文字，即可唤起「AI 划词精修 + 红绿 Diff 对比」。"
            @mouseup="captureSelection"
            @keyup="captureSelection"
            @blur="saveDraft"
          />
          <div v-else class="se-preview">
            <template v-for="(line, i) in previewLines" :key="i">
              <h4 v-if="line.type === 'scene'" class="pv-scene">{{ line.text }}</h4>
              <p v-else-if="line.type === 'dialogue'" class="pv-dialogue">
                <span class="pv-speaker">{{ line.speaker }}：</span>{{ line.text }}
              </p>
              <div v-else-if="line.type === 'blank'" class="pv-blank" />
              <p v-else class="pv-action">{{ line.text }}</p>
            </template>
          </div>
        </div>

        <!-- 底部流式 AI 生成控制栏 -->
        <div class="se-gen-bar">
          <input
            v-model="extraInstruction"
            type="text"
            class="se-gen-input"
            placeholder="补充导演/编剧指令（选填，如：本集节奏更快、加强女主反击台词的压迫感）..."
            :disabled="streaming"
          />
          <button v-if="streaming" type="button" class="btn btn-xs" @click="stopStream">
            <Square :size="11" />
            <span>停止生成</span>
          </button>
          <button v-else type="button" class="btn btn-primary btn-xs" @click="runStreamEpisode">
            <Sparkles :size="12" />
            <span>{{ draftText.trim() ? 'AI 重新流式生成本集' : 'AI 流式生成本集剧本' }}</span>
          </button>
        </div>
      </template>

      <div v-else class="se-empty">
        <p>请先在「分集节拍板」生成或新增分集，即可进入沉浸式剧本创作。</p>
      </div>
    </main>

    <!-- 右栏：AI 编剧副驾驶（节拍与记忆链 / AI 剧本医生） -->
    <aside class="se-right">
      <div class="se-right-tabs">
        <button type="button" :class="['rtab', { on: rightTab === 'context' }]" @click="rightTab = 'context'">
          <Layers :size="13" />
          <span>节拍与记忆链</span>
        </button>
        <button type="button" :class="['rtab', { on: rightTab === 'doctor' }]" @click="rightTab = 'doctor'">
          <Stethoscope :size="13" />
          <span>剧本医生</span>
          <span v-if="activeBeat?.diagnosis?.overallScore" class="doc-badge">{{ activeBeat.diagnosis.overallScore }}</span>
        </button>
      </div>

      <div class="se-right-body">
        <!-- Tab 1：本集节拍 + 前情记忆链 + 伏笔提醒 -->
        <div v-if="rightTab === 'context' && activeBeat" class="ctx-panel">
          <div class="ctx-card">
            <div class="ctx-head-row">
              <span class="ctx-head">本集四拍蓝图</span>
              <button
                v-if="draftText.trim().length >= 30"
                type="button"
                class="ctx-extract-btn"
                :disabled="extractingMeta || streaming"
                @click="extractBeatMetaNow"
              >
                <Sparkles :size="11" />
                <span>{{ extractingMeta ? '提取中...' : '从剧本提取' }}</span>
              </button>
            </div>
            <div class="ctx-item"><b class="c-hook">钩子：</b>{{ activeBeat.hook || '未填写' }}</div>
            <div class="ctx-item"><b class="c-conflict">冲突：</b>{{ activeBeat.conflict || '未填写' }}</div>
            <div class="ctx-item"><b class="c-twist">反转：</b>{{ activeBeat.twist || '未填写' }}</div>
            <div class="ctx-item"><b class="c-cliff">卡点：</b>{{ activeBeat.cliffhanger || '未填写' }}</div>
          </div>

          <div v-if="activeClues.length" class="ctx-card is-clue">
            <div class="ctx-head">本集伏笔任务</div>
            <div v-for="f in activeClues" :key="f.id" class="ctx-item">
              <span class="clue-pill">{{ f.setupEpisode === activeBeat.episodeNumber ? '需埋设' : '需回收' }}</span>
              <span>{{ f.content }}</span>
            </div>
          </div>

          <div v-if="prevMemoryBeats.length" class="ctx-card">
            <div class="ctx-head">前情记忆链（自动注入 AI）</div>
            <div v-for="pb in prevMemoryBeats" :key="pb.id" class="ctx-item">
              <b>EP{{ pb.episodeNumber }}：</b>{{ pb.summary || pb.cliffhanger || pb.twist }}
            </div>
          </div>

          <div v-if="activeBeat.summary" class="ctx-card">
            <div class="ctx-head">本集前情提要（供下集衔接）</div>
            <p class="ctx-summary">{{ activeBeat.summary }}</p>
          </div>
        </div>

        <!-- Tab 2：剧本医生 -->
        <ScriptDoctorPanel
          v-if="rightTab === 'doctor' && activeBeat"
          :drama-id="dramaId"
          :beat-id="activeBeat.id"
          :episode-number="activeBeat.episodeNumber"
          :script="draftText"
          :initial-diagnosis="activeBeat.diagnosis"
          :model="model"
          :config-id="configId"
          @diagnosed="(res) => $emit('diagnosis-updated', activeBeat.id, res)"
          @apply-replacement="applyDoctorReplacement"
        />
      </div>
    </aside>

    <!-- 版本对比弹窗 -->
    <ScriptVersionDiffModal
      :open="diffModalOpen"
      :episode-number="activeBeat?.episodeNumber || 1"
      left-label="已同步剧集版本（线上）"
      :left-text="syncedEpisodeScript"
      right-label="编剧室当前草稿"
      :right-text="draftText"
      @close="diffModalOpen = false"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  Eye,
  GitCompare,
  Layers,
  Save,
  Send,
  Sparkles,
  Square,
  Stethoscope,
} from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { writerAPI } from '~/composables/useApi'
import { toastError } from '~/composables/useToast'
import InlineDiffPopover from './InlineDiffPopover.vue'
import ScriptDoctorPanel from './ScriptDoctorPanel.vue'
import ScriptVersionDiffModal from './ScriptVersionDiffModal.vue'

const props = defineProps<{
  dramaId: number
  bible: any
  beats: any[]
  episodes: any[]
  activeBeatId: number | null
  model?: string
  configId?: number
  syncing?: boolean
}>()

const emit = defineEmits<{
  (e: 'select-beat', beatId: number): void
  (e: 'update-beat-local', beatId: number, patch: Record<string, any>): void
  (e: 'diagnosis-updated', beatId: number, diagnosis: any): void
  (e: 'sync-one', beatId: number): void
}>()

const textareaEl = ref<HTMLTextAreaElement | null>(null)
const draftText = ref('')
const extraInstruction = ref('')
const previewMode = ref(false)
const rightTab = ref<'context' | 'doctor'>('context')
const saving = ref(false)
const streaming = ref(false)
const extractingMeta = ref(false)
const diffModalOpen = ref(false)

const selectedText = ref('')
const selStart = ref(0)
const selEnd = ref(0)
let abortCtrl: AbortController | null = null

const activeBeat = computed(() =>
  props.beats.find(b => b.id === props.activeBeatId) || props.beats[0] || null,
)

watch(activeBeat, (b) => {
  draftText.value = b?.draftScript || ''
  clearSelection()
}, { immediate: true })

const syncedEpisodeScript = computed(() => {
  if (!activeBeat.value) return ''
  const ep = props.episodes.find(e => e.id === activeBeat.value.episodeId || e.episodeNumber === activeBeat.value.episodeNumber)
  return ep?.scriptContent || ''
})

const charCount = computed(() => draftText.value.replace(/\s+/g, '').length)
const estimatedDurationText = computed(() => {
  const sec = Math.max(0, Math.round((charCount.value / 480) * 60))
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return m > 0 ? `${m}分${s}秒` : `${s}秒`
})
const sceneCount = computed(() => (draftText.value.match(/^##\s+/gm) || []).length)

const previewLines = computed(() => {
  return draftText.value.split(/\r?\n/).map((raw) => {
    const line = raw.trim()
    if (!line) return { type: 'blank', text: '' }
    if (/^#{1,3}\s+/.test(line)) return { type: 'scene', text: line.replace(/^#{1,3}\s+/, '') }
    const dlg = line.match(/^([^：:]{1,16})[：:](.*)$/)
    if (dlg) return { type: 'dialogue', speaker: dlg[1], text: dlg[2] }
    return { type: 'action', text: line }
  })
})

const activeClues = computed(() => {
  if (!activeBeat.value || !props.bible?.foreshadowing?.length) return []
  const ep = activeBeat.value.episodeNumber
  return props.bible.foreshadowing.filter((f: any) => f.setupEpisode === ep || f.payoffEpisode === ep)
})

const prevMemoryBeats = computed(() => {
  if (!activeBeat.value) return []
  return props.beats
    .filter(b => b.episodeNumber < activeBeat.value.episodeNumber)
    .slice(-3)
})

function selectBeat(b: any) {
  emit('select-beat', b.id)
}

function captureSelection() {
  const el = textareaEl.value
  if (!el) return
  const s = el.selectionStart
  const e = el.selectionEnd
  if (e > s) {
    const sub = draftText.value.slice(s, e).trim()
    if (sub.length >= 2) {
      selStart.value = s
      selEnd.value = e
      selectedText.value = draftText.value.slice(s, e)
      return
    }
  }
  clearSelection()
}

function clearSelection() {
  selectedText.value = ''
  selStart.value = 0
  selEnd.value = 0
}

async function saveDraft() {
  if (!activeBeat.value || streaming.value) return
  if (draftText.value === (activeBeat.value.draftScript || '')) return
  saving.value = true
  try {
    const saved = await writerAPI.updateBeat(props.dramaId, activeBeat.value.id, {
      draftScript: draftText.value,
    })
    emit('update-beat-local', activeBeat.value.id, {
      draftScript: saved.draftScript,
      status: saved.status,
    })
  } catch (err) {
    toastError(err)
  } finally {
    saving.value = false
  }
}

async function applyInlineReplace(newText: string) {
  if (!activeBeat.value) return
  const before = draftText.value.slice(0, selStart.value)
  const after = draftText.value.slice(selEnd.value)
  draftText.value = `${before}${newText}${after}`
  clearSelection()
  await saveDraft()
  toast.success('已采纳 AI 划词精修')
}

async function applyDoctorReplacement(payload: { quote: string; replacement: string }) {
  if (!payload.replacement) return
  if (payload.quote && draftText.value.includes(payload.quote)) {
    draftText.value = draftText.value.replace(payload.quote, payload.replacement)
    await saveDraft()
    toast.success('已精准定位并替换原剧本片段')
  } else {
    draftText.value = `${draftText.value.trim()}\n\n${payload.replacement}`
    await saveDraft()
    toast.success('未找到完全一致的原文，已将优化片段追加到文末')
  }
}

async function runStreamEpisode() {
  if (!activeBeat.value) return
  const prevDraft = draftText.value
  previewMode.value = false
  streaming.value = true
  draftText.value = ''
  abortCtrl = new AbortController()

  try {
    await writerAPI.streamEpisode(props.dramaId, {
      beatId: activeBeat.value.id,
      extraInstruction: extraInstruction.value.trim() || undefined,
      model: props.model,
      configId: props.configId,
    }, {
      signal: abortCtrl.signal,
      onChunk: (chunk) => {
        draftText.value += chunk
      },
      onDone: (payload) => {
        if (payload?.script) draftText.value = payload.script
        emit('update-beat-local', activeBeat.value.id, {
          draftScript: draftText.value,
          title: payload?.title || activeBeat.value.title,
          hook: payload?.hook ?? activeBeat.value.hook,
          conflict: payload?.conflict ?? activeBeat.value.conflict,
          twist: payload?.twist ?? activeBeat.value.twist,
          cliffhanger: payload?.cliffhanger ?? activeBeat.value.cliffhanger,
          emotionScore: payload?.emotionScore ?? activeBeat.value.emotionScore,
          summary: payload?.summary || activeBeat.value.summary,
          status: 'ready',
        })
        toast.success(`第 ${activeBeat.value.episodeNumber} 集剧本生成完成，四拍蓝图与前情记忆已同步`)
      },
    })
  } catch (err: any) {
    if (!draftText.value.trim() && prevDraft) draftText.value = prevDraft
    if (err?.name !== 'AbortError') toastError(err)
  } finally {
    streaming.value = false
    abortCtrl = null
  }
}

function stopStream() {
  abortCtrl?.abort()
}

async function extractBeatMetaNow() {
  if (!activeBeat.value || !draftText.value.trim()) return
  extractingMeta.value = true
  try {
    const saved = await writerAPI.extractBeatMeta(props.dramaId, {
      beatId: activeBeat.value.id,
      script: draftText.value,
      model: props.model,
      configId: props.configId,
    })
    emit('update-beat-local', activeBeat.value.id, {
      title: saved.title,
      hook: saved.hook,
      conflict: saved.conflict,
      twist: saved.twist,
      cliffhanger: saved.cliffhanger,
      summary: saved.summary,
      emotionScore: saved.emotionScore,
    })
    toast.success('已从当前剧本自动提炼四拍蓝图与标题')
  } catch (err) {
    toastError(err)
  } finally {
    extractingMeta.value = false
  }
}
</script>

<style scoped>
.studio-editor {
  display: grid;
  grid-template-columns: 210px minmax(0, 1fr) 310px;
  gap: 12px;
  min-height: 620px;
  height: calc(100vh - 230px);
}
.se-left,
.se-center,
.se-right {
  background: var(--surface-raised);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}

.se-left-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 12px;
  border-bottom: 1px solid var(--border);
  font-size: 12px;
  font-weight: 800;
  color: var(--text-0);
}
.se-cnt { color: var(--text-3); font-weight: 600; font-size: 11px; }
.se-ep-list {
  flex: 1;
  overflow-y: auto;
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.se-ep-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 8px;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: var(--text-2);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}
.se-ep-item:hover { background: var(--bg-hover); color: var(--text-0); }
.se-ep-item.active {
  background: var(--accent-bg);
  color: var(--accent-text);
  font-weight: 700;
}
.ep-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; background: var(--border-strong, #ccc); }
.ep-dot.st-drafting { background: var(--accent); }
.ep-dot.st-ready { background: #2563eb; }
.ep-dot.st-synced { background: var(--success, #16a34a); }
.ep-num { font-size: 10.5px; font-weight: 800; flex-shrink: 0; }
.ep-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ep-star { color: #d97706; font-size: 11px; }

.se-bible-mini {
  border-top: 1px solid var(--border);
  padding: 8px 10px;
  max-height: 180px;
  overflow-y: auto;
  background: var(--bg-subtle, var(--bg-1));
}
.se-mini-head { font-size: 11px; font-weight: 800; color: var(--text-3); margin-bottom: 6px; }
.mini-char { font-size: 11px; color: var(--text-2); margin-bottom: 6px; }
.mini-char strong { color: var(--text-0); margin-right: 4px; }
.mini-char p { margin: 2px 0 0; color: var(--text-3); font-size: 10.5px; }

/* Center */
.se-center { padding: 10px 12px; gap: 8px; }
.se-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--border);
}
.se-title-wrap { display: flex; align-items: center; gap: 6px; min-width: 0; }
.se-ep-pill {
  font-size: 10.5px;
  font-weight: 800;
  padding: 2px 7px;
  border-radius: 6px;
  background: var(--accent-bg);
  color: var(--accent-text);
}
.se-title { font-size: 13.5px; color: var(--text-0); }
.paywall-pill {
  font-size: 10.5px;
  font-weight: 700;
  padding: 1px 7px;
  border-radius: 999px;
  background: rgba(245, 158, 11, 0.14);
  color: #b45309;
}
.se-metrics {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  color: var(--text-3);
}
.se-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.btn-xs { height: 26px; padding: 0 9px; font-size: 11.5px; }
.btn-active { border-color: var(--accent); color: var(--accent-text); background: var(--accent-bg); }

.se-editor-body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.se-textarea {
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-input, var(--surface-base));
  color: var(--text-0);
  padding: 14px 16px;
  font-family: inherit;
  font-size: 13.5px;
  line-height: 1.85;
  resize: none;
}
.se-textarea:focus {
  outline: none;
  border-color: var(--accent);
}
.se-preview {
  flex: 1;
  overflow-y: auto;
  padding: 16px 20px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-input, var(--surface-base));
  line-height: 1.8;
}
.pv-scene {
  margin: 14px 0 8px;
  padding: 5px 10px;
  border-radius: 6px;
  background: var(--accent-bg);
  color: var(--accent-text);
  font-size: 13px;
  font-weight: 800;
}
.pv-action { margin: 5px 0; font-size: 13.5px; color: var(--text-1); }
.pv-dialogue { margin: 5px 0 5px 12px; font-size: 13.5px; color: var(--text-0); }
.pv-speaker { font-weight: 800; color: var(--accent-text); }
.pv-blank { height: 8px; }

.se-gen-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-top: 6px;
  border-top: 1px solid var(--border);
}
.se-gen-input {
  flex: 1;
  min-width: 0;
  height: 30px;
  padding: 0 11px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg-input, var(--surface-base));
  color: var(--text-0);
  font-size: 12px;
}
.se-empty {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-3);
  font-size: 13px;
}

/* Right */
.se-right-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  border-bottom: 1px solid var(--border);
}
.rtab {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 38px;
  border: none;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--text-3);
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.rtab.on {
  color: var(--accent-text);
  border-bottom-color: var(--accent);
}
.doc-badge {
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 999px;
  background: var(--accent-bg);
  color: var(--accent-text);
}
.se-right-body {
  flex: 1;
  overflow-y: auto;
  padding: 12px;
}
.ctx-panel { display: flex; flex-direction: column; gap: 10px; }
.ctx-card {
  padding: 10px 11px;
  border-radius: var(--radius);
  background: var(--bg-subtle, var(--bg-1));
  border: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 11.5px;
}
.ctx-card.is-clue { border-color: color-mix(in srgb, var(--accent) 40%, var(--border)); }
.ctx-head-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.ctx-extract-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface-raised);
  color: var(--accent-text);
  font-size: 10.5px;
  font-weight: 700;
  cursor: pointer;
}
.ctx-extract-btn:hover:not(:disabled) {
  border-color: var(--accent);
  background: var(--accent-bg);
}
.ctx-head { font-size: 11.5px; font-weight: 800; color: var(--text-0); }
.ctx-item { color: var(--text-2); line-height: 1.5; }
.c-hook { color: #dc2626; }
.c-conflict { color: #ea580c; }
.c-twist { color: #9333ea; }
.c-cliff { color: #b45309; }
.clue-pill {
  display: inline-block;
  font-size: 10px;
  font-weight: 700;
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--accent-bg);
  color: var(--accent-text);
  margin-right: 5px;
}
.ctx-summary { margin: 0; color: var(--text-2); line-height: 1.55; }

@media (max-width: 1200px) {
  .studio-editor {
    grid-template-columns: 180px minmax(0, 1fr);
    height: auto;
  }
  .se-right { grid-column: 1 / -1; max-height: 440px; }
}
@media (max-width: 800px) {
  .studio-editor {
    grid-template-columns: 1fr;
    height: auto;
    min-height: 0;
    gap: 10px;
  }
  .se-left {
    max-height: none;
  }
  .se-ep-list {
    flex-direction: row;
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
    -webkit-overflow-scrolling: touch;
    gap: 6px;
    padding: 8px;
  }
  .se-ep-list::-webkit-scrollbar { display: none; }
  .se-ep-item {
    flex-shrink: 0;
    max-width: 170px;
    border: 1px solid var(--border);
  }
  .se-bible-mini { display: none; }
  .se-center { padding: 10px; }
  .se-toolbar { gap: 6px; }
  .se-actions { width: 100%; }
  .se-actions .btn { flex: 1 1 auto; justify-content: center; }
  .se-textarea {
    min-height: 360px;
    font-size: 15px;
    padding: 12px;
  }
  .se-preview { min-height: 320px; padding: 12px; }
  .se-gen-bar {
    flex-direction: column;
    align-items: stretch;
    gap: 6px;
  }
  .se-gen-bar .btn {
    width: 100%;
    height: 34px;
    justify-content: center;
  }
  .se-right { max-height: none; overflow: visible; }
  .se-right-body { overflow: visible; }
}
</style>
