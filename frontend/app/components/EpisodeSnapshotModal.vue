<template>
  <Teleport to="body">
    <div v-if="open" class="overlay" @click.self="$emit('close')">
      <div class="dialog snapshot-dialog" role="dialog" aria-modal="true">
        <header class="dialog-head">
          <div class="snapshot-heading">
            <h2 class="dialog-title">{{ type === 'storyboards' ? t('components.snapshot.storyboardsTitle') : t('components.snapshot.scriptTitle') }}</h2>
            <div class="snapshot-sub">{{ t('components.snapshot.sub') }}</div>
          </div>
          <button class="btn btn-sm" :disabled="creating" @click="saveManualSnapshot">
            <Loader2 v-if="creating" :size="12" class="animate-spin" />
            {{ t('components.snapshot.saveNow') }}
          </button>
          <button class="btn btn-ghost btn-icon dialog-close" :aria-label="t('common.close')" @click="$emit('close')">
            <X :size="14" />
          </button>
        </header>

        <div class="dialog-body snapshot-body">
          <div v-if="loading" class="snapshot-empty"><Loader2 :size="18" class="animate-spin" /></div>
          <div v-else-if="!items.length" class="snapshot-empty">{{ t('components.snapshot.empty') }}</div>
          <div v-else class="snapshot-list">
            <div v-for="item in items" :key="item.id" class="snapshot-item">
              <div class="snapshot-row">
                <div class="snapshot-main">
                  <div class="snapshot-line">
                    <strong>{{ item.label || t('components.snapshot.auto') }}</strong>
                    <span class="tag mono">
                      {{ type === 'storyboards' ? t('components.snapshot.shots', { n: item.count }) : t('components.snapshot.chars', { n: item.count }) }}
                    </span>
                    <span
                      v-if="type === 'storyboards'"
                      :class="['snapshot-video-tag', item.video_count > 0 ? 'has-video' : 'no-video']"
                    >
                      {{ item.video_count > 0 ? `含 ${item.video_count} 个视频` : '无视频' }}
                    </span>
                    <span class="snapshot-time mono">{{ formatTime(item.created_at) }}</span>
                  </div>
                  <div v-if="item.summary && previewId !== item.id" class="snapshot-preview">{{ item.summary }}</div>
                  <div v-if="type === 'storyboards' && confirmId === item.id && !item.video_count" class="snapshot-warn">
                    ⚠️ 该快照保存时尚未生成视频，回滚后当前视频会自动保留在「回滚前现场」快照中。
                  </div>
                </div>
                <button v-if="type === 'script'" class="btn btn-ghost btn-sm" @click="togglePreview(item.id)">
                  {{ previewId === item.id ? t('components.snapshot.collapse') : t('components.snapshot.preview') }}
                </button>
                <button
                  :class="['btn btn-sm', confirmId === item.id && 'btn-primary']"
                  :disabled="restoringId != null"
                  @click="restore(item.id)"
                >
                  <Loader2 v-if="restoringId === item.id" :size="11" class="animate-spin" />
                  {{ confirmId === item.id ? t('components.snapshot.confirmRestore') : t('components.snapshot.restore') }}
                </button>
              </div>
              <pre v-if="previewId === item.id" class="snapshot-full">{{ previewText }}</pre>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { Loader2, X } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { useI18n } from 'vue-i18n'
import { episodeAPI } from '~/composables/useApi'
import { toastError } from '~/composables/useToast'

const props = defineProps<{
  open: boolean
  episodeId: number
  type: 'script' | 'storyboards'
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'restored'): void
}>()

const { t } = useI18n()

const loading = ref(false)
const creating = ref(false)
const restoringId = ref<number | null>(null)
const confirmId = ref<number | null>(null)
const previewId = ref<number | null>(null)
const previewText = ref('')
const items = ref<any[]>([])

function formatTime(iso: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString()
}

async function loadList() {
  if (!props.episodeId) return
  loading.value = true
  confirmId.value = null
  previewId.value = null
  try {
    items.value = await episodeAPI.snapshots(props.episodeId, props.type) || []
  } catch (err) {
    toastError(err)
  } finally {
    loading.value = false
  }
}

async function togglePreview(id: number) {
  if (previewId.value === id) {
    previewId.value = null
    return
  }
  try {
    const res = await episodeAPI.snapshotContent(props.episodeId, id)
    previewText.value = res?.content || ''
    previewId.value = id
  } catch (err) {
    toastError(err)
  }
}

async function saveManualSnapshot() {
  if (!props.episodeId || creating.value) return
  creating.value = true
  try {
    await episodeAPI.createSnapshot(props.episodeId, props.type, t('components.snapshot.saveNow'))
    toast.success(t('components.snapshot.saved'))
    await loadList()
  } catch (err) {
    toastError(err)
  } finally {
    creating.value = false
  }
}

async function restore(id: number) {
  if (!props.episodeId || restoringId.value != null) return
  if (confirmId.value !== id) {
    confirmId.value = id
    return
  }
  restoringId.value = id
  try {
    await episodeAPI.restoreSnapshot(props.episodeId, id)
    toast.success(t('components.snapshot.restored'))
    emit('restored')
    emit('close')
  } catch (err) {
    toastError(err)
  } finally {
    restoringId.value = null
    confirmId.value = null
  }
}

watch(() => [props.open, props.episodeId, props.type], ([isOpen]) => {
  if (isOpen) void loadList()
})
</script>

<style scoped>
.snapshot-dialog { width: min(680px, calc(100vw - 32px)); }
.snapshot-heading { flex: 1; min-width: 0; }
.snapshot-sub { font-size: 12px; color: var(--text-2); margin-top: 4px; line-height: 1.5; }
.snapshot-video-tag {
  font-size: 10.5px;
  font-weight: 700;
  padding: 1px 7px;
  border-radius: 999px;
}
.snapshot-video-tag.has-video {
  background: color-mix(in srgb, var(--success, #16a34a) 14%, var(--surface-raised));
  color: var(--success, #15803d);
  border: 1px solid color-mix(in srgb, var(--success, #16a34a) 32%, var(--border));
}
.snapshot-video-tag.no-video {
  background: var(--bg-2, var(--bg-hover));
  color: var(--text-3);
  border: 1px solid var(--border);
}
.snapshot-warn {
  margin-top: 5px;
  font-size: 11px;
  color: #b45309;
  line-height: 1.45;
}
.snapshot-body { max-height: min(64vh, 560px); overflow-y: auto; }
.snapshot-empty { padding: 36px 16px; text-align: center; color: var(--text-3); font-size: 13px; display: flex; justify-content: center; }
.snapshot-list { display: flex; flex-direction: column; gap: 8px; }
.snapshot-item { padding: 10px 12px; border-radius: var(--radius); border: 1px solid var(--border); background: var(--bg-1); }
.snapshot-row { display: flex; align-items: center; gap: 8px; }
.snapshot-main { flex: 1; min-width: 0; }
.snapshot-line { display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--text-0); }
.snapshot-time { font-size: 11px; color: var(--text-3); margin-left: auto; }
.snapshot-preview { margin-top: 4px; font-size: 11.5px; color: var(--text-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.snapshot-full {
  margin-top: 10px;
  max-height: 300px;
  overflow: auto;
  padding: 10px 12px;
  border-radius: var(--radius);
  background: var(--bg-0);
  font-size: 12px;
  line-height: 1.7;
  color: var(--text-1);
  white-space: pre-wrap;
  word-break: break-word;
  font-family: inherit;
}
</style>
