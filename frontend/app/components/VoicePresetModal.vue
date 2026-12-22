<template>
  <div v-if="open" class="vp-mask" @click.self="closeModal">
    <div class="vp-card">
      <header class="vp-head">
        <div class="vp-title-wrap">
          <Volume2 :size="17" class="vp-accent" />
          <div>
            <h3>为「{{ character?.name || '角色' }}」选择参考音色</h3>
            <p class="vp-sub">锁定角色参考干声后，各分镜视频将尽量保持同一人声</p>
          </div>
        </div>
        <button type="button" class="vp-close" @click="closeModal"><X :size="16" /></button>
      </header>

      <div class="vp-filter-bar">
        <div class="vp-tabs">
          <button type="button" :class="['vp-tab', { on: genderFilter === 'all' }]" @click="genderFilter = 'all'">全部 ({{ presets.length }})</button>
          <button type="button" :class="['vp-tab', { on: genderFilter === 'male' }]" @click="genderFilter = 'male'">男声</button>
          <button type="button" :class="['vp-tab', { on: genderFilter === 'female' }]" @click="genderFilter = 'female'">女声</button>
        </div>
        <input
          v-model="searchQuery"
          type="text"
          class="vp-search"
          placeholder="搜索音色/标签（如：霸总、帝王、粤语、系统）..."
        />
        <div class="vp-head-tools">
          <button type="button" class="btn btn-xs" @click="$emit('upload-custom')">
            <Upload :size="12" />
            <span>上传自定义音频</span>
          </button>
          <button v-if="currentAudioUrl" type="button" class="btn btn-xs" @click="$emit('clear-voice')">
            清除音色
          </button>
        </div>
      </div>

      <div class="vp-body">
        <div v-if="loading" class="vp-loading">
          <Loader2 :size="18" class="spin" />
          <span>加载内置音色库...</span>
        </div>
        <div v-else class="vp-grid">
          <div
            v-for="p in filteredPresets"
            :key="p.id"
            :class="['vp-item', { selected: currentAudioUrl === p.audioUrl }]"
          >
            <div class="vp-item-top">
              <button
                type="button"
                :class="['vp-play', { playing: playingId === p.id }]"
                :title="playingId === p.id ? '停止试听' : '点击试听'"
                @click.stop="togglePlay(p)"
              >
                <Square v-if="playingId === p.id" :size="11" />
                <Play v-else :size="12" />
              </button>
              <div class="vp-item-meta">
                <div class="vp-item-name-row">
                  <strong>{{ p.name }}</strong>
                  <span :class="['vp-gender', p.gender]">{{ p.gender === 'male' ? '男' : '女' }}</span>
                </div>
                <div class="vp-tags">{{ p.tags.slice(0, 4).join(' · ') }}</div>
              </div>
              <button
                type="button"
                :class="['btn btn-xs', currentAudioUrl === p.audioUrl ? 'btn-primary' : '']"
                :disabled="savingId === p.id"
                @click="pickPreset(p)"
              >
                <Loader2 v-if="savingId === p.id" :size="11" class="spin" />
                <Check v-else-if="currentAudioUrl === p.audioUrl" :size="11" />
                <span>{{ currentAudioUrl === p.audioUrl ? '已选用' : '选用' }}</span>
              </button>
            </div>
            <div class="vp-sample">“{{ p.sampleText }}”</div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Check, Loader2, Play, Square, Upload, Volume2, X } from 'lucide-vue-next'
import { characterAPI } from '~/composables/useApi'
import { toastError } from '~/composables/useToast'

const props = defineProps<{
  open: boolean
  character: any
  currentAudioUrl?: string
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'selected', preset: any): void
  (e: 'upload-custom'): void
  (e: 'clear-voice'): void
}>()

const presets = ref<any[]>([])
const loading = ref(false)
const genderFilter = ref<'all' | 'male' | 'female'>('all')
const searchQuery = ref('')
const playingId = ref<string | null>(null)
const savingId = ref<string | null>(null)
let audioPlayer: HTMLAudioElement | null = null

const filteredPresets = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return presets.value.filter((p) => {
    if (genderFilter.value !== 'all' && p.gender !== genderFilter.value) return false
    if (!q) return true
    const hay = [p.name, p.voiceStyle, ...(p.tags || [])].join(' ').toLowerCase()
    return hay.includes(q)
  })
})

function stopAudio() {
  if (audioPlayer) {
    audioPlayer.pause()
    audioPlayer.currentTime = 0
    audioPlayer = null
  }
  playingId.value = null
}

function togglePlay(p: any) {
  if (playingId.value === p.id) {
    stopAudio()
    return
  }
  stopAudio()
  audioPlayer = new Audio(p.audioUrl)
  playingId.value = p.id
  audioPlayer.onended = () => { playingId.value = null }
  audioPlayer.onerror = () => { playingId.value = null }
  audioPlayer.play().catch(() => { playingId.value = null })
}

async function ensurePresets() {
  if (presets.value.length) return
  loading.value = true
  try {
    const res = await characterAPI.voicePresets()
    presets.value = res?.items || []
  } catch (err) {
    toastError(err)
  } finally {
    loading.value = false
  }
}

watch(() => props.open, (v) => {
  if (v) {
    ensurePresets()
  } else {
    stopAudio()
  }
})

onBeforeUnmount(stopAudio)

function closeModal() {
  stopAudio()
  emit('close')
}

async function pickPreset(p: any) {
  if (!props.character?.id) return
  savingId.value = p.id
  try {
    await characterAPI.update(props.character.id, {
      reference_audios: [p.audioUrl],
      voice_style: p.voiceStyle,
    })
    emit('selected', p)
    closeModal()
  } catch (err) {
    toastError(err)
  } finally {
    savingId.value = null
  }
}
</script>

<style scoped>
.vp-mask {
  position: fixed;
  inset: 0;
  z-index: 920;
  background: rgba(15, 14, 12, 0.55);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}
.vp-card {
  width: min(820px, 100%);
  max-height: 86vh;
  background: var(--surface-raised);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.vp-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 18px;
  border-bottom: 1px solid var(--border);
}
.vp-title-wrap { display: flex; align-items: flex-start; gap: 9px; }
.vp-accent { color: var(--accent); margin-top: 2px; flex-shrink: 0; }
.vp-head h3 { margin: 0; font-size: 15px; font-weight: 800; color: var(--text-0); }
.vp-sub { margin: 3px 0 0; font-size: 11.5px; color: var(--text-3); }
.vp-close { border: none; background: transparent; color: var(--text-3); cursor: pointer; padding: 2px; }

.vp-filter-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 18px;
  border-bottom: 1px solid var(--border);
  flex-wrap: wrap;
}
.vp-tabs { display: flex; gap: 6px; }
.vp-tab {
  height: 26px;
  padding: 0 11px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--bg-subtle, var(--bg-1));
  color: var(--text-2);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.vp-tab.on {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}
.vp-head-tools { display: flex; gap: 6px; }
.vp-search {
  flex: 1;
  min-width: 170px;
  height: 27px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--bg-input, var(--surface-base));
  color: var(--text-0);
  font-size: 12px;
  outline: none;
}
.vp-search:focus { border-color: var(--accent); }

.vp-body {
  padding: 14px 18px;
  overflow-y: auto;
  flex: 1;
}
.vp-loading {
  padding: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: var(--text-3);
  font-size: 13px;
}
.vp-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.vp-item {
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 10px 12px;
  background: var(--bg-subtle, var(--bg-1));
  display: flex;
  flex-direction: column;
  gap: 7px;
  transition: border-color 0.14s ease;
}
.vp-item.selected {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent-bg) 35%, var(--surface-raised));
}
.vp-item-top {
  display: flex;
  align-items: center;
  gap: 9px;
}
.vp-play {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: 1px solid var(--border);
  background: var(--surface-raised);
  color: var(--text-0);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  cursor: pointer;
}
.vp-play.playing {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}
.vp-item-meta { flex: 1; min-width: 0; }
.vp-item-name-row { display: flex; align-items: center; gap: 6px; }
.vp-item-name-row strong { font-size: 13px; color: var(--text-0); }
.vp-gender {
  font-size: 10px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 999px;
}
.vp-gender.male { background: rgba(37, 99, 235, 0.12); color: #2563eb; }
.vp-gender.female { background: rgba(219, 39, 119, 0.12); color: #db2777; }
.vp-tags { font-size: 11px; color: var(--text-3); margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.vp-sample {
  font-size: 11.5px;
  color: var(--text-2);
  line-height: 1.45;
  padding-left: 39px;
}
.btn-xs { height: 25px; padding: 0 9px; font-size: 11px; flex-shrink: 0; }
.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

@media (max-width: 680px) {
  .vp-mask { padding: 8px; }
  .vp-card { max-height: 92dvh; }
  .vp-grid { grid-template-columns: 1fr; }
}
</style>
