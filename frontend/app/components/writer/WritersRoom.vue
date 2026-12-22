<template>
  <div class="writers-room">
    <!-- 顶部编剧室工具条 -->
    <div class="wr-bar card">
      <div class="wr-nav">
        <button type="button" :class="['wr-step', { on: view === 'wizard' }]" @click="view = 'wizard'">
          <Sparkles :size="13" />
          <span>1. 立项向导</span>
        </button>
        <button type="button" :class="['wr-step', { on: view === 'bible' }]" :disabled="!bible" @click="view = 'bible'">
          <BookMarked :size="13" />
          <span>2. 故事圣经</span>
        </button>
        <button type="button" :class="['wr-step', { on: view === 'beats' }]" :disabled="!bible" @click="view = 'beats'">
          <LayoutGrid :size="13" />
          <span>3. 分集节拍 & 情绪曲线</span>
          <span v-if="beats.length" class="wr-cnt">{{ beats.length }}</span>
        </button>
        <button type="button" :class="['wr-step', { on: view === 'editor' }]" :disabled="!beats.length" @click="view = 'editor'">
          <PenTool :size="13" />
          <span>4. 沉浸编剧台</span>
        </button>
      </div>

      <div class="wr-tools">
        <ModelSelect
          v-if="textModelOptions.length"
          v-model="selectedModelKey"
          label="编剧模型"
          :options="textModelOptions"
          :default-label="`默认 · ${textModelOptions[0].model}`"
          :show-config="textModelMultiCfg"
        />
        <button type="button" class="btn btn-sm" @click="templateModalOpen = true">
          <BookOpen :size="13" />
          <span>拉片模板库</span>
        </button>
        <div v-if="bible" class="export-wrap">
          <button type="button" class="btn btn-sm" @click="exportMenuOpen = !exportMenuOpen">
            <Download :size="13" />
            <span>导出剧本</span>
          </button>
          <div v-if="exportMenuOpen" class="export-menu" @mouseleave="exportMenuOpen = false">
            <button type="button" @click="doExport('docx')">Word 标准剧本 (.docx)</button>
            <button type="button" @click="doExport('html')">打印排版 / 另存 PDF</button>
            <button type="button" @click="doExport('md')">Markdown 剧本 (.md)</button>
          </div>
        </div>
      </div>
    </div>

    <div v-if="loadingWorkspace" class="wr-loading card">
      <Loader2 :size="20" class="spin" />
      <span>正在加载编剧室数据...</span>
    </div>

    <template v-else>
      <WriterBootstrapWizard
        v-if="view === 'wizard'"
        :drama-id="dramaId"
        :drama-title="dramaTitle"
        :drama-style="dramaStyle"
        :drama-description="dramaDescription"
        :model="resolvedModel.model"
        :config-id="resolvedModel.configId"
        :loading="bootstrapping"
        :loading-text="bootstrapStatus"
        :selected-template-name="selectedTemplate?.name"
        :selected-template-content="selectedTemplate?.content"
        @submit="onBootstrapSubmit"
        @create-blank="onCreateBlank"
        @open-templates="templateModalOpen = true"
      />

      <StoryBiblePanel
        v-else-if="view === 'bible' && bible"
        :bible="bible"
        :saving="savingBible"
        :syncing-assets="syncingAssets"
        @save="onSaveBible"
        @sync-assets="onSyncAssets"
      />

      <BeatBoardPanel
        v-else-if="view === 'beats'"
        :beats="beats"
        :generating="generatingBeats"
        :syncing-episodes="syncingEpisodes"
        @generate-beats="onGenerateBeats"
        @add-beat="onAddBeat"
        @update-beat="onUpdateBeat"
        @delete-beat="onDeleteBeat"
        @reorder-beats="onReorderBeats"
        @open-editor="onOpenEditor"
        @sync-episodes="onSyncEpisodes()"
      />

      <ScriptEditorStudio
        v-else-if="view === 'editor'"
        :drama-id="dramaId"
        :bible="bible"
        :beats="beats"
        :episodes="episodes"
        :active-beat-id="activeBeatId"
        :model="resolvedModel.model"
        :config-id="resolvedModel.configId"
        :syncing="syncingEpisodes"
        @select-beat="(id) => activeBeatId = id"
        @update-beat-local="onUpdateBeatLocal"
        @diagnosis-updated="onDiagnosisUpdated"
        @sync-one="(id) => onSyncEpisodes([id])"
      />
    </template>

    <TemplateLibraryModal
      :open="templateModalOpen"
      :model="resolvedModel.model"
      :config-id="resolvedModel.configId"
      @close="templateModalOpen = false"
      @select="onTemplateSelected"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  BookMarked,
  BookOpen,
  Download,
  LayoutGrid,
  Loader2,
  PenTool,
  Sparkles,
} from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import ModelSelect from '~/components/ModelSelect.vue'
import { aiConfigAPI, writerAPI } from '~/composables/useApi'
import { toastError } from '~/composables/useToast'
import { resolveTextModelSelection } from '~/utils/text-model-selection'
import WriterBootstrapWizard from './WriterBootstrapWizard.vue'
import StoryBiblePanel from './StoryBiblePanel.vue'
import BeatBoardPanel from './BeatBoardPanel.vue'
import ScriptEditorStudio from './ScriptEditorStudio.vue'
import TemplateLibraryModal from './TemplateLibraryModal.vue'

const props = defineProps<{
  dramaId: number
  dramaTitle: string
  dramaStyle?: string
  dramaDescription?: string
}>()

const emit = defineEmits<{
  (e: 'synced'): void
}>()

const view = ref<'wizard' | 'bible' | 'beats' | 'editor'>('wizard')
const loadingWorkspace = ref(true)
const bible = ref<any>(null)
const beats = ref<any[]>([])
const episodes = ref<any[]>([])
const activeBeatId = ref<number | null>(null)

const bootstrapping = ref(false)
const bootstrapStatus = ref('AI 正在构建故事圣经...')
const savingBible = ref(false)
const generatingBeats = ref(false)
const syncingAssets = ref(false)
const syncingEpisodes = ref(false)

const templateModalOpen = ref(false)
const exportMenuOpen = ref(false)
const selectedTemplate = ref<{ name: string; content: string } | null>(null)

// 文本模型选择
const textModelOptions = ref<any[]>([])
const selectedModelKey = ref('')
const textModelMultiCfg = computed(() => new Set(textModelOptions.value.map(o => o.configId)).size > 1)
const resolvedModel = computed(() => resolveTextModelSelection(textModelOptions.value, selectedModelKey.value))

async function loadTextModels() {
  try {
    const cfgs = await aiConfigAPI.list('text')
    const opts: any[] = []
    for (const c of (cfgs || []).filter((x: any) => x.is_active !== false)) {
      const models = Array.isArray(c.model) ? c.model : (typeof c.model === 'string' ? [c.model] : [])
      for (const m of models) {
        if (!m) continue
        opts.push({
          key: `${c.id}::${m}`,
          model: m,
          provider: c.provider,
          configId: c.id,
          configName: c.name,
        })
      }
    }
    textModelOptions.value = opts
  } catch { /* ignore */ }
}

async function loadWorkspace(autoRoute = false) {
  loadingWorkspace.value = true
  try {
    const ws = await writerAPI.workspace(props.dramaId)
    bible.value = ws.bible
    beats.value = ws.beats || []
    episodes.value = ws.episodes || []
    if (!activeBeatId.value && beats.value.length) {
      activeBeatId.value = beats.value[0].id
    }
    if (autoRoute) {
      if (!bible.value) view.value = 'wizard'
      else if (beats.value.length) view.value = 'beats'
      else view.value = 'bible'
    }
  } catch (err) {
    toastError(err)
  } finally {
    loadingWorkspace.value = false
  }
}

const route = useRoute()

onMounted(async () => {
  await Promise.all([loadTextModels(), loadWorkspace(true)])
  if (route.query.mode === 'novel') {
    view.value = 'wizard'
  }
})

function onTemplateSelected(tpl: { name: string; content: string }) {
  selectedTemplate.value = tpl
  if (bible.value) {
    bible.value.structureTemplate = tpl.content
    onSaveBible(bible.value)
  }
  toast.success(`已套用节奏模板「${tpl.name}」`)
}

async function onBootstrapSubmit(payload: any) {
  bootstrapping.value = true
  bootstrapStatus.value = 'AI 正在构建故事圣经与人设...'
  try {
    const savedBible = await writerAPI.bootstrap(props.dramaId, {
      ...payload,
      model: resolvedModel.value.model,
      configId: resolvedModel.value.configId,
    })
    bible.value = savedBible
    toast.success('故事圣经生成完成')

    if (payload.autoGenerateBeats) {
      bootstrapStatus.value = '正在规划分集节拍板与情绪曲线...'
      const count = Math.min(10, Number(payload.episodeCount) || 10)
      const generatedBeats = await writerAPI.generateBeats(props.dramaId, {
        mode: 'replace',
        startEpisode: 1,
        count,
        model: resolvedModel.value.model,
        configId: resolvedModel.value.configId,
      })
      beats.value = generatedBeats
      if (generatedBeats.length) activeBeatId.value = generatedBeats[0].id
      view.value = 'beats'
      toast.success(`已生成 ${generatedBeats.length} 集节拍板`)
    } else {
      view.value = 'bible'
    }
  } catch (err) {
    toastError(err)
  } finally {
    bootstrapping.value = false
  }
}

async function onCreateBlank(payload: any) {
  try {
    const saved = await writerAPI.saveBible(props.dramaId, {
      ...payload,
      sourceMode: 'blank',
      characters: [],
      scenes: [],
      props: [],
      foreshadowing: [],
    })
    bible.value = saved
    view.value = 'bible'
  } catch (err) {
    toastError(err)
  }
}

async function onSaveBible(payload: any) {
  savingBible.value = true
  try {
    bible.value = await writerAPI.saveBible(props.dramaId, payload)
  } catch (err) {
    toastError(err)
  } finally {
    savingBible.value = false
  }
}

async function onSyncAssets() {
  syncingAssets.value = true
  try {
    const res = await writerAPI.syncAssets(props.dramaId)
    bible.value = res.bible
    emit('synced')
    toast.success(`素材库同步完成：新增角色 ${res.createdChars}、更新 ${res.updatedChars}、场景 ${res.createdScenes}、道具 ${res.createdProps}`)
  } catch (err) {
    toastError(err)
  } finally {
    syncingAssets.value = false
  }
}

async function onGenerateBeats(mode: 'replace' | 'append') {
  generatingBeats.value = true
  try {
    const count = mode === 'append' ? 5 : Math.min(10, bible.value?.episodeCount || 10)
    const list = await writerAPI.generateBeats(props.dramaId, {
      mode,
      count,
      model: resolvedModel.value.model,
      configId: resolvedModel.value.configId,
    })
    beats.value = list
    if (!activeBeatId.value && list.length) activeBeatId.value = list[0].id
    toast.success(mode === 'append' ? `已续写 ${count} 集分集大纲` : `已重新规划 ${list.length} 集分集节拍`)
  } catch (err) {
    toastError(err)
  } finally {
    generatingBeats.value = false
  }
}

async function onAddBeat() {
  try {
    const created = await writerAPI.createBeat(props.dramaId, {})
    beats.value = [...beats.value, created]
    activeBeatId.value = created.id
  } catch (err) {
    toastError(err)
  }
}

async function onUpdateBeat(beatId: number, patch: Record<string, any>) {
  try {
    const saved = await writerAPI.updateBeat(props.dramaId, beatId, patch)
    onUpdateBeatLocal(beatId, saved)
  } catch (err) {
    toastError(err)
  }
}

function onUpdateBeatLocal(beatId: number, patch: Record<string, any>) {
  beats.value = beats.value.map(b => (b.id === beatId ? { ...b, ...patch } : b))
}

function onDiagnosisUpdated(beatId: number, diagnosis: any) {
  onUpdateBeatLocal(beatId, { diagnosis })
}

async function onDeleteBeat(beat: any) {
  try {
    await writerAPI.deleteBeat(props.dramaId, beat.id)
    beats.value = beats.value.filter(b => b.id !== beat.id)
    if (activeBeatId.value === beat.id) activeBeatId.value = beats.value[0]?.id || null
  } catch (err) {
    toastError(err)
  }
}

async function onReorderBeats(ids: number[]) {
  try {
    beats.value = await writerAPI.reorderBeats(props.dramaId, ids)
  } catch (err) {
    toastError(err)
  }
}

function onOpenEditor(beat: any) {
  activeBeatId.value = beat.id
  view.value = 'editor'
}

async function onSyncEpisodes(beatIds?: number[]) {
  syncingEpisodes.value = true
  try {
    const res = await writerAPI.syncEpisodes(props.dramaId, beatIds)
    await loadWorkspace(false)
    emit('synced')
    toast.success(`已同步到剧集列表（新增 ${res.created} 集，更新 ${res.updated} 集）`)
  } catch (err) {
    toastError(err)
  } finally {
    syncingEpisodes.value = false
  }
}

async function doExport(format: 'docx' | 'html' | 'md') {
  exportMenuOpen.value = false
  try {
    if (format === 'html') {
      await writerAPI.openPrintableHtml(props.dramaId)
    } else {
      await writerAPI.exportFile(props.dramaId, format, props.dramaTitle)
      toast.success(`已导出 ${format.toUpperCase()} 标准剧本`)
    }
  } catch (err) {
    toastError(err)
  }
}
</script>

<style scoped>
.writers-room {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.wr-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  flex-wrap: wrap;
}
.wr-nav {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.wr-step {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-2);
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
}
.wr-step:hover:not(:disabled) {
  background: var(--bg-hover);
  color: var(--text-0);
}
.wr-step.on {
  background: var(--accent-bg);
  border-color: color-mix(in srgb, var(--accent) 45%, transparent);
  color: var(--accent-text);
}
.wr-step:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}
.wr-cnt {
  font-size: 10.5px;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--surface-raised);
}

.wr-tools {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.export-wrap { position: relative; }
.export-menu {
  position: absolute;
  right: 0;
  top: calc(100% + 6px);
  z-index: 50;
  min-width: 180px;
  padding: 5px;
  border-radius: var(--radius);
  background: var(--surface-raised);
  border: 1px solid var(--border);
  box-shadow: var(--shadow-card);
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.export-menu button {
  border: none;
  background: transparent;
  color: var(--text-1);
  text-align: left;
  padding: 7px 10px;
  border-radius: 7px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.export-menu button:hover {
  background: var(--bg-hover);
  color: var(--text-0);
}
.wr-loading {
  padding: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: var(--text-3);
  font-size: 13px;
}
.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

@media (max-width: 768px) {
  .writers-room { gap: 10px; }
  .wr-bar {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
    padding: 10px;
  }
  .wr-nav {
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
    -webkit-overflow-scrolling: touch;
    padding-bottom: 2px;
  }
  .wr-nav::-webkit-scrollbar { display: none; }
  .wr-step {
    flex-shrink: 0;
    height: 32px;
    padding: 0 11px;
    font-size: 12px;
  }
  .wr-tools {
    width: 100%;
    justify-content: space-between;
    gap: 6px;
  }
  .wr-tools :deep(.model-select) {
    flex: 1 1 100%;
    min-width: 0;
  }
  .wr-tools :deep(.model-select-picker) {
    max-width: none;
  }
  .wr-tools > .btn,
  .export-wrap {
    flex: 1 1 calc(50% - 4px);
  }
  .wr-tools > .btn,
  .export-wrap > .btn {
    width: 100%;
    justify-content: center;
  }
}
</style>
