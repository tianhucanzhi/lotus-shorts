<template>
  <Teleport to="body">
    <div v-if="open" class="overlay vc-overlay" @click.self="$emit('close')">
      <div class="dialog vc-dialog" role="dialog" aria-modal="true" aria-label="多版本视频分屏对比">
        <header class="dialog-head vc-head">
          <div class="vc-head-left">
            <h2 class="dialog-title">分镜 #{{ String(shotNumber).padStart(2, '0') }} · 多版本分屏对比</h2>
            <span class="vc-sub">共 {{ versions.length }} 个抽卡版本，支持同步播放与一键锁定主版本</span>
          </div>
          <button type="button" class="btn btn-ghost btn-icon" aria-label="关闭" @click="$emit('close')">
            <X :size="15" />
          </button>
        </header>

        <div class="vc-body">
          <div class="vc-grid">
            <!-- 左版本 -->
            <div class="vc-pane">
              <div class="vc-pane-head">
                <select v-model="leftId" class="input vc-select">
                  <option v-for="v in versions" :key="v.id" :value="v.id">
                    {{ v.label }}{{ v.isMain ? '（当前主版本）' : '' }} · {{ v.timeLabel }}
                  </option>
                </select>
                <button
                  type="button"
                  class="btn btn-sm"
                  :class="leftVer?.isMain ? '' : 'btn-primary'"
                  :disabled="!leftVer || leftVer.isMain"
                  @click="leftVer && $emit('set-main', leftVer.path)"
                >
                  {{ leftVer?.isMain ? '已是主版本' : '选定此版本' }}
                </button>
              </div>
              <div class="vc-video-box">
                <video
                  v-if="leftVer"
                  ref="leftVideoRef"
                  :key="leftVer.src"
                  :src="leftVer.src"
                  :poster="leftVer.poster || undefined"
                  :muted="audioSide !== 'left'"
                  playsinline
                  preload="auto"
                  class="vc-video"
                  @timeupdate="onLeftTimeUpdate"
                  @loadedmetadata="onMetaLoaded"
                  @ended="isPlaying = false"
                />
                <span v-if="leftVer" class="vc-tag">{{ leftVer.label }}{{ leftVer.model ? ` · ${leftVer.model}` : '' }}</span>
              </div>
            </div>

            <!-- 右版本 -->
            <div class="vc-pane">
              <div class="vc-pane-head">
                <select v-model="rightId" class="input vc-select">
                  <option v-for="v in versions" :key="v.id" :value="v.id">
                    {{ v.label }}{{ v.isMain ? '（当前主版本）' : '' }} · {{ v.timeLabel }}
                  </option>
                </select>
                <button
                  type="button"
                  class="btn btn-sm"
                  :class="rightVer?.isMain ? '' : 'btn-primary'"
                  :disabled="!rightVer || rightVer.isMain"
                  @click="rightVer && $emit('set-main', rightVer.path)"
                >
                  {{ rightVer?.isMain ? '已是主版本' : '选定此版本' }}
                </button>
              </div>
              <div class="vc-video-box">
                <video
                  v-if="rightVer"
                  ref="rightVideoRef"
                  :key="rightVer.src"
                  :src="rightVer.src"
                  :poster="rightVer.poster || undefined"
                  :muted="audioSide !== 'right'"
                  playsinline
                  preload="auto"
                  class="vc-video"
                  @loadedmetadata="onMetaLoaded"
                />
                <span v-if="rightVer" class="vc-tag">{{ rightVer.label }}{{ rightVer.model ? ` · ${rightVer.model}` : '' }}</span>
              </div>
            </div>
          </div>

          <!-- 同步播放控制栏 -->
          <div class="vc-controls">
            <button type="button" class="btn btn-sm btn-primary" @click="toggleSyncPlay">
              <Pause v-if="isPlaying" :size="13" />
              <Play v-else :size="13" />
              <span>{{ isPlaying ? '同步暂停' : '同步播放' }}</span>
            </button>
            <button type="button" class="btn btn-sm" @click="restartSync">
              <RotateCcw :size="12" />
              <span>重头对比</span>
            </button>
            <input
              type="range"
              class="vc-scrubber"
              min="0"
              :max="maxDuration || 10"
              step="0.05"
              :value="currentTime"
              @input="onScrub"
            />
            <span class="vc-time mono">{{ currentTime.toFixed(1) }}s / {{ (maxDuration || 0).toFixed(1) }}s</span>
            <div class="vc-audio-switch" title="切换监听哪一侧声道，避免双轨混响">
              <Volume2 :size="12" />
              <button type="button" :class="{ active: audioSide === 'left' }" @click="audioSide = 'left'">听左侧</button>
              <button type="button" :class="{ active: audioSide === 'right' }" @click="audioSide = 'right'">听右侧</button>
              <button type="button" :class="{ active: audioSide === 'mute' }" @click="audioSide = 'mute'">静音</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Pause, Play, RotateCcw, Volume2, X } from 'lucide-vue-next'

export interface CompareVersionItem {
  id: number
  label: string
  path: string
  src: string
  poster?: string
  model?: string
  timeLabel: string
  isMain: boolean
}

const props = defineProps<{
  open: boolean
  shotNumber: number
  versions: CompareVersionItem[]
}>()

defineEmits<{
  (e: 'close'): void
  (e: 'set-main', path: string): void
}>()

const leftId = ref<number | null>(null)
const rightId = ref<number | null>(null)
const leftVideoRef = ref<HTMLVideoElement | null>(null)
const rightVideoRef = ref<HTMLVideoElement | null>(null)
const isPlaying = ref(false)
const currentTime = ref(0)
const maxDuration = ref(0)
const audioSide = ref<'left' | 'right' | 'mute'>('left')

const leftVer = computed(() => props.versions.find(v => v.id === leftId.value) || props.versions[0] || null)
const rightVer = computed(() => props.versions.find(v => v.id === rightId.value) || props.versions[1] || props.versions[0] || null)

watch(() => props.open, (opened) => {
  if (opened && props.versions.length) {
    const main = props.versions.find(v => v.isMain) || props.versions[0]
    const other = props.versions.find(v => v.id !== main.id) || props.versions[0]
    leftId.value = main.id
    rightId.value = other.id
    isPlaying.value = false
    currentTime.value = 0
  } else {
    leftVideoRef.value?.pause()
    rightVideoRef.value?.pause()
    isPlaying.value = false
  }
})

function onMetaLoaded() {
  const d1 = leftVideoRef.value?.duration || 0
  const d2 = rightVideoRef.value?.duration || 0
  maxDuration.value = Math.max(Number.isFinite(d1) ? d1 : 0, Number.isFinite(d2) ? d2 : 0)
}

function onLeftTimeUpdate() {
  if (leftVideoRef.value) currentTime.value = leftVideoRef.value.currentTime
}

function toggleSyncPlay() {
  const l = leftVideoRef.value
  const r = rightVideoRef.value
  if (!l || !r) return
  if (isPlaying.value) {
    l.pause()
    r.pause()
    isPlaying.value = false
  } else {
    if (maxDuration.value && l.currentTime >= maxDuration.value - 0.1) {
      l.currentTime = 0
      r.currentTime = 0
    } else {
      r.currentTime = l.currentTime
    }
    void l.play().catch(() => {})
    void r.play().catch(() => {})
    isPlaying.value = true
  }
}

function restartSync() {
  const l = leftVideoRef.value
  const r = rightVideoRef.value
  if (!l || !r) return
  l.currentTime = 0
  r.currentTime = 0
  currentTime.value = 0
  void l.play().catch(() => {})
  void r.play().catch(() => {})
  isPlaying.value = true
}

function onScrub(e: Event) {
  const t = Number((e.target as HTMLInputElement).value || 0)
  currentTime.value = t
  if (leftVideoRef.value) leftVideoRef.value.currentTime = t
  if (rightVideoRef.value) rightVideoRef.value.currentTime = t
}
</script>

<style scoped>
.vc-overlay { z-index: 140; }
.vc-dialog {
  width: min(1040px, calc(100vw - 32px));
  max-height: calc(100vh - 36px);
  display: flex;
  flex-direction: column;
}
.vc-head {
  justify-content: space-between;
  align-items: center;
}
.vc-head-left {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.vc-sub {
  font-size: 11.5px;
  color: var(--text-3);
}
.vc-body {
  padding: 14px 16px 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  overflow-y: auto;
}
.vc-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.vc-pane {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.vc-pane-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.vc-select {
  flex: 1;
  min-width: 0;
  height: 30px;
  font-size: 12px;
}
.vc-video-box {
  position: relative;
  aspect-ratio: 16 / 9;
  border-radius: 10px;
  overflow: hidden;
  background: #141210;
  border: 1px solid var(--border);
}
.vc-video {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
}
.vc-tag {
  position: absolute;
  top: 8px;
  left: 8px;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(16, 14, 12, 0.72);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
}
.vc-controls {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: var(--bg-1);
  flex-wrap: wrap;
}
.vc-scrubber {
  flex: 1;
  min-width: 140px;
  accent-color: var(--accent, #c45a48);
}
.vc-time {
  font-size: 11.5px;
  color: var(--text-2);
  white-space: nowrap;
}
.vc-audio-switch {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 6px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface-raised);
  color: var(--text-2);
}
.vc-audio-switch button {
  border: none;
  background: transparent;
  color: var(--text-2);
  font-size: 11px;
  font-weight: 600;
  padding: 2px 7px;
  border-radius: 999px;
  cursor: pointer;
}
.vc-audio-switch button.active {
  background: var(--accent);
  color: #fff;
}
@media (max-width: 760px) {
  .vc-grid { grid-template-columns: 1fr; }
}
</style>
