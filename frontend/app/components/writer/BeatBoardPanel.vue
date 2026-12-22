<template>
  <div class="beats-shell">
    <!-- 三期王牌：整剧情绪/爽点曲线可视化（SVG 交互式心电图） -->
    <div v-if="beats.length >= 2" class="curve-card card">
      <div class="curve-head">
        <div class="curve-title">
          <Activity :size="15" class="accent-icon" />
          <span>整剧情绪 / 爽点强度曲线</span>
          <span class="curve-hint">点击节点直达该集编剧 · 皇冠标记为付费卡点峰</span>
        </div>
        <div class="curve-legend">
          <span class="leg-item"><i class="dot normal" /> 常规集</span>
          <span class="leg-item"><i class="dot paywall" /> 付费卡点集</span>
          <span class="leg-item"><i class="dot ready" /> 已定稿/同步</span>
        </div>
      </div>

      <div class="curve-svg-wrap">
        <svg :viewBox="`0 0 ${svgW} ${svgH}`" class="curve-svg" preserveAspectRatio="none">
          <defs>
            <linearGradient id="lotusCurveGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="var(--accent, #c45a48)" stop-opacity="0.28" />
              <stop offset="100%" stop-color="var(--accent, #c45a48)" stop-opacity="0.02" />
            </linearGradient>
          </defs>
          <!-- 横向参考线 -->
          <line v-for="y in [24, 60, 96]" :key="y" :x1="padX" :x2="svgW - padX" :y1="y" :y2="y" class="grid-line" />
          <!-- 渐变面积 -->
          <path :d="areaPath" fill="url(#lotusCurveGrad)" />
          <!-- 折线 -->
          <path :d="linePath" fill="none" class="curve-line" />
          <!-- 节点 -->
          <g
            v-for="pt in curvePoints"
            :key="pt.beat.id"
            class="curve-node"
            @mouseenter="hoveredBeat = pt.beat"
            @mouseleave="hoveredBeat = null"
            @click="$emit('open-editor', pt.beat)"
          >
            <circle
              :cx="pt.x"
              :cy="pt.y"
              :r="pt.beat.isPaywall ? 6.5 : 5"
              :class="['node-dot', { 'is-paywall': pt.beat.isPaywall, 'is-ready': pt.beat.status === 'ready' || pt.beat.status === 'synced' }]"
            />
            <text :x="pt.x" :y="svgH - 4" text-anchor="middle" class="node-label">EP{{ pt.beat.episodeNumber }}</text>
            <text v-if="pt.beat.isPaywall" :x="pt.x" :y="pt.y - 10" text-anchor="middle" class="node-crown">★</text>
          </g>
        </svg>

        <div v-if="hoveredBeat" class="curve-tooltip">
          <div class="ct-head">
            <strong>EP{{ hoveredBeat.episodeNumber }} · {{ hoveredBeat.title }}</strong>
            <span class="ct-score">爽点强度 {{ hoveredBeat.emotionScore }}</span>
          </div>
          <div v-if="hoveredBeat.hook" class="ct-row"><b>钩子：</b>{{ hoveredBeat.hook }}</div>
          <div v-if="hoveredBeat.cliffhanger" class="ct-row"><b>卡点：</b>{{ hoveredBeat.cliffhanger }}</div>
        </div>
      </div>
    </div>

    <!-- 工具操作条 -->
    <div class="beats-toolbar">
      <div class="bt-left">
        <span class="bt-count">共 {{ beats.length }} 集大纲</span>
        <span class="bt-sep">·</span>
        <span class="bt-sub">已写剧本 {{ draftedCount }} / {{ beats.length }}</span>
      </div>
      <div class="bt-actions">
        <button type="button" class="btn btn-sm" :disabled="generating" @click="$emit('generate-beats', 'append')">
          <Loader2 v-if="generating" :size="13" class="spin" />
          <Sparkles v-else :size="13" />
          <span>{{ beats.length ? 'AI 续写下 5 集大纲' : 'AI 批量生成分集节拍' }}</span>
        </button>
        <button v-if="beats.length" type="button" class="btn btn-sm" :disabled="generating" @click="$emit('generate-beats', 'replace')">
          <RotateCcw :size="13" />
          <span>重新规划全剧</span>
        </button>
        <button type="button" class="btn btn-sm" @click="$emit('add-beat')">
          <Plus :size="13" />
          <span>新增一集</span>
        </button>
        <button
          v-if="beats.length"
          type="button"
          class="btn btn-primary btn-sm"
          :disabled="syncingEpisodes"
          @click="$emit('sync-episodes')"
        >
          <Loader2 v-if="syncingEpisodes" :size="13" class="spin" />
          <Send v-else :size="13" />
          <span>一键推送到剧集列表</span>
        </button>
      </div>
    </div>

    <!-- 分集节拍卡片墙（支持拖拽排序） -->
    <div v-if="beats.length" class="beats-grid">
      <div
        v-for="(beat, idx) in beats"
        :key="beat.id"
        :class="['beat-card', { 'is-paywall': beat.isPaywall, 'is-dragging': dragIdx === idx }]"
        draggable="true"
        @dragstart="dragIdx = idx"
        @dragover.prevent
        @drop="onDrop(idx)"
        @dragend="dragIdx = null"
      >
        <div class="beat-head">
          <div class="beat-ep-badge">
            <GripVertical :size="13" class="drag-grip" />
            <span>EP{{ String(beat.episodeNumber).padStart(2, '0') }}</span>
          </div>
          <input
            :value="beat.title"
            class="beat-title-in"
            placeholder="分集标题"
            @change="updateField(beat, 'title', ($event.target as HTMLInputElement).value)"
          />
          <button
            type="button"
            :class="['paywall-toggle', { on: beat.isPaywall }]"
            title="标记为付费卡点集"
            @click="updateField(beat, 'isPaywall', !beat.isPaywall)"
          >★</button>
          <span :class="['beat-status', `st-${beat.status}`]">{{ statusText(beat.status) }}</span>
        </div>

        <div class="beat-fields">
          <div class="bf-row">
            <span class="bf-tag is-hook">钩子</span>
            <textarea
              :value="beat.hook"
              rows="2"
              placeholder="前3秒抓人画面/劲爆台词"
              @change="updateField(beat, 'hook', ($event.target as HTMLTextAreaElement).value)"
            />
          </div>
          <div class="bf-row">
            <span class="bf-tag is-conflict">冲突</span>
            <textarea
              :value="beat.conflict"
              rows="2"
              placeholder="核心矛盾升级与对抗"
              @change="updateField(beat, 'conflict', ($event.target as HTMLTextAreaElement).value)"
            />
          </div>
          <div class="bf-row">
            <span class="bf-tag is-twist">反转</span>
            <textarea
              :value="beat.twist"
              rows="2"
              placeholder="爽点爆发/打脸/关键揭示"
              @change="updateField(beat, 'twist', ($event.target as HTMLTextAreaElement).value)"
            />
          </div>
          <div class="bf-row">
            <span class="bf-tag is-cliff">卡点</span>
            <textarea
              :value="beat.cliffhanger"
              rows="2"
              placeholder="集尾强悬念截断"
              @change="updateField(beat, 'cliffhanger', ($event.target as HTMLTextAreaElement).value)"
            />
          </div>
        </div>

        <div class="beat-foot">
          <label class="score-slider">
            <span>爽点 {{ beat.emotionScore }}</span>
            <input
              type="range"
              min="20"
              max="100"
              :value="beat.emotionScore"
              @change="updateField(beat, 'emotionScore', Number(($event.target as HTMLInputElement).value))"
            />
          </label>
          <div class="beat-foot-btns">
            <button type="button" class="icon-del" title="删除此集" @click="$emit('delete-beat', beat)">
              <Trash2 :size="13" />
            </button>
            <button type="button" class="btn btn-primary btn-xs" @click="$emit('open-editor', beat)">
              <PenTool :size="12" />
              <span>{{ beat.draftScript ? '精修剧本' : '写这集剧本' }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>

    <div v-else class="empty-beats card">
      <Sparkles :size="24" class="accent-icon" />
      <p>还没有分集节拍板，点击上方「AI 批量生成分集节拍」一键规划整剧节奏。</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  Activity,
  GripVertical,
  Loader2,
  PenTool,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-vue-next'

const props = defineProps<{
  beats: any[]
  generating?: boolean
  syncingEpisodes?: boolean
}>()

const emit = defineEmits<{
  (e: 'generate-beats', mode: 'replace' | 'append'): void
  (e: 'add-beat'): void
  (e: 'update-beat', beatId: number, patch: Record<string, any>): void
  (e: 'delete-beat', beat: any): void
  (e: 'reorder-beats', ids: number[]): void
  (e: 'open-editor', beat: any): void
  (e: 'sync-episodes'): void
}>()

const dragIdx = ref<number | null>(null)
const hoveredBeat = ref<any>(null)

const draftedCount = computed(() => props.beats.filter(b => (b.draftScript || '').trim().length > 0).length)

// SVG 情绪曲线计算
const svgW = 860
const svgH = 126
const padX = 34
const padTop = 22
const padBottom = 22

const curvePoints = computed(() => {
  const list = props.beats
  if (!list.length) return []
  const usableW = svgW - padX * 2
  const usableH = svgH - padTop - padBottom
  return list.map((beat, idx) => {
    const x = list.length === 1 ? svgW / 2 : padX + (usableW * idx) / (list.length - 1)
    const score = Math.min(100, Math.max(10, Number(beat.emotionScore) || 60))
    const y = padTop + usableH * (1 - (score - 10) / 90)
    return { x, y, beat }
  })
})

const linePath = computed(() => {
  const pts = curvePoints.value
  if (pts.length < 2) return ''
  return pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
})

const areaPath = computed(() => {
  const pts = curvePoints.value
  if (pts.length < 2) return ''
  const baseY = svgH - padBottom
  const head = `M ${pts[0].x.toFixed(1)} ${baseY}`
  const body = pts.map(p => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
  const tail = `L ${pts[pts.length - 1].x.toFixed(1)} ${baseY} Z`
  return `${head} ${body} ${tail}`
})

function statusText(st: string) {
  return ({ outline: '大纲', drafting: '草稿中', ready: '已写完', synced: '已同步' } as Record<string, string>)[st] || '大纲'
}

function updateField(beat: any, key: string, val: any) {
  emit('update-beat', beat.id, { [key]: val })
}

function onDrop(targetIdx: number) {
  if (dragIdx.value === null || dragIdx.value === targetIdx) return
  const next = [...props.beats]
  const [moved] = next.splice(dragIdx.value, 1)
  next.splice(targetIdx, 0, moved)
  dragIdx.value = null
  emit('reorder-beats', next.map(b => b.id))
}
</script>

<style scoped>
.beats-shell {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.curve-card {
  padding: 14px 16px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.curve-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.curve-title {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 13px;
  font-weight: 700;
  color: var(--text-0);
}
.curve-hint {
  font-size: 11px;
  font-weight: 500;
  color: var(--text-3);
}
.curve-legend {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 11px;
  color: var(--text-3);
}
.leg-item { display: inline-flex; align-items: center; gap: 4px; }
.leg-item .dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }
.leg-item .dot.normal { background: var(--accent, #c45a48); }
.leg-item .dot.paywall { background: #d97706; }
.leg-item .dot.ready { background: var(--success, #16a34a); }

.curve-svg-wrap {
  position: relative;
}
.curve-svg {
  width: 100%;
  height: 126px;
  display: block;
}
.grid-line {
  stroke: var(--border);
  stroke-dasharray: 3 4;
  stroke-width: 1;
}
.curve-line {
  stroke: var(--accent, #c45a48);
  stroke-width: 2.2;
  stroke-linejoin: round;
  stroke-linecap: round;
}
.curve-node { cursor: pointer; }
.node-dot {
  fill: var(--surface-raised, #fff);
  stroke: var(--accent, #c45a48);
  stroke-width: 2.4;
  transition: r 0.15s ease;
}
.node-dot.is-ready {
  stroke: var(--success, #16a34a);
}
.node-dot.is-paywall {
  fill: #f59e0b;
  stroke: #b45309;
}
.node-label {
  font-size: 10px;
  fill: var(--text-3);
  font-weight: 600;
}
.node-crown {
  font-size: 11px;
  fill: #d97706;
  font-weight: 800;
}
.curve-tooltip {
  position: absolute;
  top: 6px;
  right: 8px;
  max-width: 340px;
  padding: 8px 11px;
  border-radius: 10px;
  background: var(--surface-raised);
  border: 1px solid var(--border);
  box-shadow: var(--shadow-card);
  font-size: 11.5px;
  pointer-events: none;
}
.ct-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 4px;
}
.ct-score {
  font-size: 10.5px;
  font-weight: 700;
  color: var(--accent-text);
  background: var(--accent-bg);
  padding: 1px 6px;
  border-radius: 999px;
}
.ct-row {
  color: var(--text-2);
  line-height: 1.4;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.beats-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.bt-left {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
}
.bt-count { font-weight: 700; color: var(--text-0); }
.bt-sep, .bt-sub { color: var(--text-3); }
.bt-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.beats-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.beat-card {
  background: var(--surface-raised);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 13px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.beat-card.is-paywall {
  border-color: color-mix(in srgb, #f59e0b 65%, var(--border));
  box-shadow: 0 0 0 1px color-mix(in srgb, #f59e0b 25%, transparent);
}
.beat-card.is-dragging { opacity: 0.45; }

.beat-head {
  display: flex;
  align-items: center;
  gap: 7px;
}
.beat-ep-badge {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 24px;
  padding: 0 8px 0 5px;
  border-radius: 7px;
  background: var(--bg-2, var(--bg-hover));
  color: var(--text-0);
  font-size: 11.5px;
  font-weight: 800;
  cursor: grab;
  flex-shrink: 0;
}
.drag-grip { color: var(--text-3); }
.beat-title-in {
  flex: 1;
  min-width: 0;
  height: 26px;
  padding: 0 8px;
  border-radius: 7px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-0);
  font-size: 13.5px;
  font-weight: 700;
}
.beat-title-in:hover,
.beat-title-in:focus {
  border-color: var(--border);
  background: var(--bg-input, var(--surface-base));
  outline: none;
}
.paywall-toggle {
  width: 24px;
  height: 24px;
  border-radius: 7px;
  border: 1px solid var(--border);
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
  font-size: 12px;
  flex-shrink: 0;
}
.paywall-toggle.on {
  background: rgba(245, 158, 11, 0.16);
  border-color: #f59e0b;
  color: #d97706;
}
.beat-status {
  flex-shrink: 0;
  font-size: 10.5px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 999px;
}
.beat-status.st-outline { background: var(--bg-2); color: var(--text-3); }
.beat-status.st-drafting { background: var(--accent-bg); color: var(--accent-text); }
.beat-status.st-ready { background: rgba(37, 99, 235, 0.12); color: #2563eb; }
.beat-status.st-synced { background: var(--success-bg); color: var(--success); }

.beat-fields {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.bf-row {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr);
  gap: 7px;
  align-items: start;
}
.bf-tag {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 20px;
  margin-top: 3px;
  border-radius: 6px;
  font-size: 10.5px;
  font-weight: 700;
}
.bf-tag.is-hook { background: rgba(239, 68, 68, 0.12); color: #dc2626; }
.bf-tag.is-conflict { background: rgba(234, 88, 12, 0.12); color: #ea580c; }
.bf-tag.is-twist { background: rgba(147, 51, 234, 0.12); color: #9333ea; }
.bf-tag.is-cliff { background: rgba(217, 119, 6, 0.14); color: #b45309; }
.bf-row textarea {
  width: 100%;
  box-sizing: border-box;
  padding: 5px 8px;
  border-radius: 7px;
  border: 1px solid var(--border);
  background: var(--bg-input, var(--surface-base));
  color: var(--text-1);
  font-family: inherit;
  font-size: 12px;
  line-height: 1.45;
  resize: vertical;
}

.beat-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--border);
}
.score-slider {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: var(--text-3);
  font-weight: 600;
}
.score-slider input[type="range"] {
  width: 78px;
  accent-color: var(--accent);
}
.beat-foot-btns {
  display: flex;
  align-items: center;
  gap: 6px;
}
.btn-xs {
  height: 26px;
  padding: 0 10px;
  font-size: 11.5px;
}
.icon-del {
  width: 26px;
  height: 26px;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.icon-del:hover {
  background: rgba(239, 68, 68, 0.1);
  color: #dc2626;
}
.empty-beats {
  padding: 40px 20px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  color: var(--text-3);
  font-size: 13px;
}
.accent-icon { color: var(--accent); }
.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

@media (max-width: 960px) {
  .beats-grid { grid-template-columns: 1fr; }
}
@media (max-width: 768px) {
  .curve-card { padding: 12px; }
  .curve-hint { display: none; }
  .curve-svg-wrap {
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
  }
  .curve-svg { min-width: 520px; }
  .curve-tooltip {
    position: static;
    max-width: none;
    margin-top: 8px;
  }
  .beats-toolbar {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
  }
  .bt-actions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
  }
  .bt-actions .btn { justify-content: center; }
  .beat-card { padding: 11px; }
  .beat-head { flex-wrap: wrap; gap: 6px; }
  .beat-foot { flex-wrap: wrap; gap: 8px; }
}
</style>
