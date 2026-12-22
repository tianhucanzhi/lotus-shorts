<template>
  <div class="bible-shell">
    <!-- 顶部核心立项概览 -->
    <div class="bible-top card">
      <div class="bible-top-head">
        <div class="bible-head-left">
          <BookMarked :size="16" class="accent-icon" />
          <h3>故事圣经（Story Bible）</h3>
          <span class="pill">{{ local.genreTrack || '短剧' }}</span>
          <span class="pill is-muted">{{ local.episodeCount }} 集 · {{ local.episodeDuration }}秒/集 · EP{{ local.paywallEpisode }} 付费卡点</span>
        </div>
        <div class="bible-head-actions">
          <button type="button" class="btn btn-sm" :disabled="saving" @click="saveNow">
            <Save :size="13" />
            <span>{{ saving ? '保存中...' : '保存圣经' }}</span>
          </button>
          <button type="button" class="btn btn-primary btn-sm" :disabled="syncingAssets" @click="$emit('sync-assets')">
            <Loader2 v-if="syncingAssets" :size="13" class="spin" />
            <RefreshCw v-else :size="13" />
            <span>一键同步到项目素材库</span>
          </button>
        </div>
      </div>

      <div class="bible-core-grid">
        <div class="core-field">
          <label>一句话核心卖点（Logline）</label>
          <textarea v-model="local.logline" rows="2" placeholder="用一句话概括主角反差身份、核心冲突与强爽点预期..." @blur="saveNow" />
        </div>
        <div class="core-field">
          <label>世界观与核心规则</label>
          <textarea v-model="local.worldview" rows="2" placeholder="交代时代背景、阶层势力冲突或特殊规则..." @blur="saveNow" />
        </div>
      </div>
    </div>

    <!-- 四大结构化设定子页签 -->
    <div class="bible-subtabs">
      <button type="button" :class="['subtab', { on: subTab === 'characters' }]" @click="subTab = 'characters'">
        <Users :size="14" />
        <span>人物小传</span>
        <span class="cnt">{{ local.characters.length }}</span>
      </button>
      <button type="button" :class="['subtab', { on: subTab === 'scenes' }]" @click="subTab = 'scenes'">
        <MapPin :size="14" />
        <span>核心场景</span>
        <span class="cnt">{{ local.scenes.length }}</span>
      </button>
      <button type="button" :class="['subtab', { on: subTab === 'props' }]" @click="subTab = 'props'">
        <Gem :size="14" />
        <span>关键道具</span>
        <span class="cnt">{{ local.props.length }}</span>
      </button>
      <button type="button" :class="['subtab', { on: subTab === 'foreshadowing' }]" @click="subTab = 'foreshadowing'">
        <GitBranch :size="14" />
        <span>伏笔追踪表</span>
        <span class="cnt">{{ local.foreshadowing.length }}</span>
      </button>
      <div class="subtab-spacer" />
      <button type="button" class="btn btn-sm" @click="addCurrentItem">
        <Plus :size="13" />
        <span>新增{{ subTabLabel }}</span>
      </button>
    </div>

    <!-- 人物小传 -->
    <div v-if="subTab === 'characters'" class="cards-grid">
      <div v-for="(c, idx) in local.characters" :key="c.id || idx" class="entity-card">
        <div class="entity-head">
          <input v-model="c.name" class="entity-name-input" placeholder="角色姓名" @blur="saveNow" />
          <input v-model="c.role" class="entity-role-input" placeholder="定位（男主/反派）" @blur="saveNow" />
          <span v-if="c.syncedCharacterId" class="sync-badge">已入库</span>
          <button type="button" class="icon-del" title="删除" @click="removeItem('characters', idx)">
            <Trash2 :size="13" />
          </button>
        </div>
        <div class="entity-fields">
          <div class="ef-row">
            <label>核心动机</label>
            <input v-model="c.motivation" placeholder="角色最想得到什么/复仇目标" @blur="saveNow" />
          </div>
          <div class="ef-row">
            <label>性格与口癖</label>
            <input v-model="c.personality" placeholder="性格底色" @blur="saveNow" />
          </div>
          <div class="ef-row">
            <label>专属口癖</label>
            <input v-model="c.catchphrase" placeholder="标志性台词风格或口头禅" @blur="saveNow" />
          </div>
          <div class="ef-row">
            <label>外貌特征</label>
            <textarea v-model="c.appearance" rows="2" placeholder="年龄感、五官、气质（同步生图用）" @blur="saveNow" />
          </div>
          <div class="ef-row">
            <label>妆造穿搭</label>
            <textarea v-model="c.styling" rows="2" placeholder="发型、服装、配饰（同步生图用）" @blur="saveNow" />
          </div>
        </div>
      </div>
    </div>

    <!-- 核心场景 -->
    <div v-if="subTab === 'scenes'" class="cards-grid">
      <div v-for="(s, idx) in local.scenes" :key="s.id || idx" class="entity-card">
        <div class="entity-head">
          <input v-model="s.location" class="entity-name-input" placeholder="场景地点" @blur="saveNow" />
          <input v-model="s.time" class="entity-role-input" placeholder="日/夜/黄昏" @blur="saveNow" />
          <span v-if="s.syncedSceneId" class="sync-badge">已入库</span>
          <button type="button" class="icon-del" title="删除" @click="removeItem('scenes', idx)">
            <Trash2 :size="13" />
          </button>
        </div>
        <div class="entity-fields">
          <div class="ef-row">
            <label>空间视觉</label>
            <textarea v-model="s.prompt" rows="2" placeholder="空间陈设、年代质感、关键视觉元素" @blur="saveNow" />
          </div>
          <div class="ef-row">
            <label>光影氛围</label>
            <input v-model="s.lighting" placeholder="主光源、色调、情绪氛围" @blur="saveNow" />
          </div>
        </div>
      </div>
    </div>

    <!-- 关键道具 -->
    <div v-if="subTab === 'props'" class="cards-grid">
      <div v-for="(p, idx) in local.props" :key="p.id || idx" class="entity-card">
        <div class="entity-head">
          <input v-model="p.name" class="entity-name-input" placeholder="道具名称" @blur="saveNow" />
          <input v-model="p.type" class="entity-role-input" placeholder="信物/证据/武器" @blur="saveNow" />
          <span v-if="p.syncedPropId" class="sync-badge">已入库</span>
          <button type="button" class="icon-del" title="删除" @click="removeItem('props', idx)">
            <Trash2 :size="13" />
          </button>
        </div>
        <div class="entity-fields">
          <div class="ef-row">
            <label>物理外观</label>
            <textarea v-model="p.description" rows="2" placeholder="材质、颜色、形状、磨损细节" @blur="saveNow" />
          </div>
          <div class="ef-row">
            <label>剧情作用</label>
            <input v-model="p.storyRole" placeholder="在剧情反转中的关键作用" @blur="saveNow" />
          </div>
        </div>
      </div>
    </div>

    <!-- 伏笔追踪表 -->
    <div v-if="subTab === 'foreshadowing'" class="clue-list">
      <div v-for="(f, idx) in local.foreshadowing" :key="f.id || idx" class="clue-row">
        <button
          type="button"
          :class="['clue-status', f.status === 'resolved' ? 'is-done' : 'is-open']"
          @click="f.status = f.status === 'resolved' ? 'open' : 'resolved'; saveNow()"
        >
          {{ f.status === 'resolved' ? '已回收' : '待回收' }}
        </button>
        <div class="clue-eps">
          <span>EP</span>
          <input v-model.number="f.setupEpisode" type="number" min="1" class="ep-num-in" @blur="saveNow" />
          <span>埋 → EP</span>
          <input v-model.number="f.payoffEpisode" type="number" min="1" class="ep-num-in" @blur="saveNow" />
          <span>收</span>
        </div>
        <input v-model="f.content" class="clue-content-in" placeholder="描述伏笔/悬念线索，AI 写到对应集数时会自动埋设或回收..." @blur="saveNow" />
        <button type="button" class="icon-del" title="删除" @click="removeItem('foreshadowing', idx)">
          <Trash2 :size="13" />
        </button>
      </div>
      <div v-if="!local.foreshadowing.length" class="empty-tip">
        暂无伏笔记录，点击右上角「新增伏笔」规划整剧悬念回收链。
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import {
  BookMarked,
  Gem,
  GitBranch,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Users,
} from 'lucide-vue-next'

const props = defineProps<{
  bible: any
  saving?: boolean
  syncingAssets?: boolean
}>()

const emit = defineEmits<{
  (e: 'save', payload: any): void
  (e: 'sync-assets'): void
}>()

const subTab = ref<'characters' | 'scenes' | 'props' | 'foreshadowing'>('characters')

const local = reactive({
  sourceMode: 'idea',
  sourceText: '',
  logline: '',
  genreTrack: '重生逆袭',
  targetAudience: '',
  episodeCount: 10,
  episodeDuration: 90,
  paywallEpisode: 10,
  worldview: '',
  characters: [] as any[],
  scenes: [] as any[],
  props: [] as any[],
  foreshadowing: [] as any[],
  structureTemplate: '',
})

watch(() => props.bible, (b) => {
  if (!b) return
  local.sourceMode = b.sourceMode || 'idea'
  local.sourceText = b.sourceText || ''
  local.logline = b.logline || ''
  local.genreTrack = b.genreTrack || ''
  local.targetAudience = b.targetAudience || ''
  local.episodeCount = b.episodeCount || 10
  local.episodeDuration = b.episodeDuration || 90
  local.paywallEpisode = b.paywallEpisode ?? 10
  local.worldview = b.worldview || ''
  local.characters = JSON.parse(JSON.stringify(b.characters || []))
  local.scenes = JSON.parse(JSON.stringify(b.scenes || []))
  local.props = JSON.parse(JSON.stringify(b.props || []))
  local.foreshadowing = JSON.parse(JSON.stringify(b.foreshadowing || []))
  local.structureTemplate = b.structureTemplate || ''
}, { immediate: true, deep: true })

const subTabLabel = computed(() => ({
  characters: '角色',
  scenes: '场景',
  props: '道具',
  foreshadowing: '伏笔',
}[subTab.value]))

function saveNow() {
  emit('save', JSON.parse(JSON.stringify(local)))
}

function addCurrentItem() {
  const id = `item_${Date.now().toString(36)}`
  if (subTab.value === 'characters') {
    local.characters.push({ id, name: '', role: '配角', motivation: '', personality: '', catchphrase: '', appearance: '', styling: '', relation: '', syncedCharacterId: null })
  } else if (subTab.value === 'scenes') {
    local.scenes.push({ id, location: '', time: '日', prompt: '', lighting: '', syncedSceneId: null })
  } else if (subTab.value === 'props') {
    local.props.push({ id, name: '', type: '信物', description: '', storyRole: '', syncedPropId: null })
  } else {
    local.foreshadowing.push({ id, content: '', setupEpisode: 1, payoffEpisode: local.paywallEpisode || 10, status: 'open' })
  }
  saveNow()
}

function removeItem(key: 'characters' | 'scenes' | 'props' | 'foreshadowing', idx: number) {
  local[key].splice(idx, 1)
  saveNow()
}
</script>

<style scoped>
.bible-shell {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.bible-top {
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.bible-top-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.bible-head-left {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.bible-head-left h3 {
  margin: 0;
  font-size: 15px;
  font-weight: 800;
}
.accent-icon { color: var(--accent); }
.pill {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 9px;
  border-radius: 999px;
  background: var(--accent-bg);
  color: var(--accent-text);
}
.pill.is-muted {
  background: var(--bg-2, var(--bg-hover));
  color: var(--text-2);
}
.bible-head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.bible-core-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.core-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.core-field label {
  font-size: 11.5px;
  font-weight: 700;
  color: var(--text-2);
}
.core-field textarea {
  width: 100%;
  box-sizing: border-box;
  padding: 8px 10px;
  border-radius: var(--radius);
  border: 1px solid var(--border);
  background: var(--bg-input, var(--surface-base));
  color: var(--text-0);
  font-family: inherit;
  font-size: 12.5px;
  line-height: 1.55;
  resize: vertical;
}

.bible-subtabs {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.subtab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface-raised);
  color: var(--text-2);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}
.subtab.on {
  border-color: var(--accent);
  background: var(--accent-bg);
  color: var(--accent-text);
}
.subtab .cnt {
  font-size: 11px;
  opacity: 0.8;
}
.subtab-spacer { flex: 1; }

.cards-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.entity-card {
  background: var(--surface-raised);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.entity-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.entity-name-input {
  flex: 1;
  min-width: 0;
  height: 30px;
  padding: 0 9px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg-input, var(--surface-base));
  color: var(--text-0);
  font-size: 13.5px;
  font-weight: 700;
}
.entity-role-input {
  width: 110px;
  height: 30px;
  padding: 0 8px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg-input, var(--surface-base));
  color: var(--text-2);
  font-size: 12px;
}
.sync-badge {
  flex-shrink: 0;
  font-size: 10.5px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--success-bg);
  color: var(--success);
}
.icon-del {
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.icon-del:hover {
  background: var(--danger-bg, rgba(239, 68, 68, 0.1));
  color: var(--danger, #dc2626);
}
.entity-fields {
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.ef-row {
  display: grid;
  grid-template-columns: 72px minmax(0, 1fr);
  align-items: start;
  gap: 8px;
}
.ef-row label {
  font-size: 11.5px;
  color: var(--text-3);
  font-weight: 600;
  padding-top: 6px;
}
.ef-row input,
.ef-row textarea {
  width: 100%;
  box-sizing: border-box;
  padding: 6px 9px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg-input, var(--surface-base));
  color: var(--text-1);
  font-family: inherit;
  font-size: 12px;
  line-height: 1.45;
  resize: vertical;
}

.clue-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.clue-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  background: var(--surface-raised);
  border: 1px solid var(--border);
  border-radius: var(--radius);
}
.clue-status {
  flex-shrink: 0;
  height: 24px;
  padding: 0 10px;
  border-radius: 999px;
  border: none;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}
.clue-status.is-open {
  background: var(--accent-bg);
  color: var(--accent-text);
}
.clue-status.is-done {
  background: var(--success-bg);
  color: var(--success);
}
.clue-eps {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  color: var(--text-2);
  flex-shrink: 0;
}
.ep-num-in {
  width: 42px;
  height: 24px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--bg-input, var(--surface-base));
  color: var(--text-0);
  text-align: center;
  font-weight: 700;
  font-size: 12px;
}
.clue-content-in {
  flex: 1;
  min-width: 0;
  height: 28px;
  padding: 0 9px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg-input, var(--surface-base));
  color: var(--text-0);
  font-size: 12.5px;
}
.empty-tip {
  padding: 28px;
  text-align: center;
  color: var(--text-3);
  font-size: 13px;
  background: var(--surface-raised);
  border: 1px dashed var(--border);
  border-radius: var(--radius-lg);
}
.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

@media (max-width: 900px) {
  .bible-core-grid,
  .cards-grid { grid-template-columns: 1fr; }
}
@media (max-width: 768px) {
  .bible-top { padding: 12px; }
  .bible-head-actions {
    width: 100%;
    display: grid;
    grid-template-columns: 1fr 1fr;
  }
  .bible-head-actions .btn { justify-content: center; }
  .bible-subtabs {
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
    -webkit-overflow-scrolling: touch;
    padding-bottom: 2px;
  }
  .bible-subtabs::-webkit-scrollbar { display: none; }
  .subtab,
  .bible-subtabs > .btn { flex-shrink: 0; }
  .subtab-spacer { display: none; }
  .entity-card { padding: 12px; }
  .entity-head { flex-wrap: wrap; }
  .entity-role-input { width: 96px; }
  .ef-row {
    grid-template-columns: 1fr;
    gap: 3px;
  }
  .ef-row label { padding-top: 0; }
  .clue-row {
    flex-wrap: wrap;
    gap: 8px;
  }
  .clue-content-in {
    flex: 1 1 100%;
    order: 3;
  }
}
</style>
