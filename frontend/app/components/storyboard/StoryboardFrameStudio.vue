<template>
  <section class="frame-studio">
    <div class="fs-head">
      <div class="fs-head-left">
        <span class="fs-title">关键帧抽卡 & 首尾帧接力</span>
        <span :class="['fs-mode-badge', modeClass]">{{ modeLabel }}</span>
      </div>
      <div class="fs-draw-group">
        <button
          type="button"
          class="btn btn-sm fs-draw-btn"
          :disabled="drawingCount > 0"
          title="用低成本生图先出 1 张首帧确认画面，再图生视频"
          @click="drawKeyframes('first_frame', 1)"
        >
          <Loader2 v-if="drawingCount > 0" :size="11" class="animate-spin" />
          <Sparkles v-else :size="11" />
          <span>抽 1 张</span>
        </button>
        <button
          type="button"
          class="btn btn-sm fs-draw-btn is-accent"
          :disabled="drawingCount > 0"
          title="一次并发抽 2 张首帧候选图，择优锁定后再生成视频"
          @click="drawKeyframes('first_frame', 2)"
        >
          <span>抽 2 张</span>
        </button>
        <button
          type="button"
          class="btn btn-sm fs-draw-btn"
          :disabled="drawingCount > 0"
          title="一次并发抽 4 张首帧候选图（四宫格抽卡），大幅降低视频抽废率"
          @click="drawKeyframes('first_frame', 4)"
        >
          <span>抽 4 张</span>
        </button>
      </div>
    </div>

    <!-- 首帧 / 尾帧双卡槽 -->
    <div class="fs-slots">
      <!-- 首帧槽 -->
      <div :class="['fs-slot', { active: !!firstFrameUrl }]">
        <div class="fs-slot-head">
          <span class="fs-slot-name">首帧 <small>First Frame</small></span>
          <div class="fs-slot-actions">
            <button
              v-if="hasPrevShot"
              type="button"
              :class="['fs-mini-btn', 'is-relay', { 'is-warn': !!prevShotMismatchHint }]"
              :disabled="relaying || !prevShotReady"
              :title="prevShotMismatchHint || (prevShotReady ? '提取上一镜视频最后一帧设为本镜首帧，无缝衔接切镜' : '上一镜尚未生成视频或尾帧')"
              @click="relayFromPrev"
            >
              <Loader2 v-if="relaying" :size="10" class="animate-spin" />
              <Link2 v-else :size="10" />
              <span>{{ relaying ? '接力中...' : (prevShotMismatchHint ? '谨慎接力上一镜' : '接力上一镜尾帧') }}</span>
            </button>
            <button type="button" class="fs-mini-btn" :disabled="uploadingSlot === 'first'" title="上传本地图片作为首帧" @click="triggerUpload('first')">
              <Upload :size="10" />
            </button>
            <button v-if="firstFrameUrl" type="button" class="fs-mini-btn is-danger" title="清除首帧（切回多图参考模式）" @click="clearSlot('first')">
              <X :size="10" />
            </button>
          </div>
        </div>
        <div class="fs-slot-preview" @click="firstFrameUrl && $emit('preview-image', mediaSrc(firstFrameUrl), `分镜 #${shotNumber} 首帧`)">
          <img
            v-if="firstFrameUrl"
            :src="thumbOf(mediaSrc(firstFrameUrl))"
            alt="首帧"
            @error="thumbFallback($event, mediaSrc(firstFrameUrl))"
          />
          <div v-else class="fs-slot-empty">
            <span>未锁定首帧</span>
            <small>{{ hasPrevShot && prevShotReady ? '可点上方「接力上一镜尾帧」或抽卡' : '点击右上「抽卡」先定画面，或留空走多图参考' }}</small>
          </div>
        </div>
      </div>

      <!-- 尾帧槽 -->
      <div :class="['fs-slot', { active: !!lastFrameUrl }]">
        <div class="fs-slot-head">
          <span class="fs-slot-name">尾帧 <small>可选 · 控镜头落点</small></span>
          <div class="fs-slot-actions">
            <button
              type="button"
              class="fs-mini-btn"
              :disabled="drawingCount > 0"
              title="按当前分镜提示词生成 1 张尾帧候选"
              @click="drawKeyframes('last_frame', 1)"
            >
              <Sparkles :size="10" />
              <span>抽尾帧</span>
            </button>
            <button type="button" class="fs-mini-btn" :disabled="uploadingSlot === 'last'" title="上传本地图片作为尾帧" @click="triggerUpload('last')">
              <Upload :size="10" />
            </button>
            <button v-if="lastFrameUrl" type="button" class="fs-mini-btn is-danger" title="清除尾帧" @click="clearSlot('last')">
              <X :size="10" />
            </button>
          </div>
        </div>
        <div class="fs-slot-preview" @click="lastFrameUrl && $emit('preview-image', mediaSrc(lastFrameUrl), `分镜 #${shotNumber} 尾帧`)">
          <img
            v-if="lastFrameUrl"
            :src="thumbOf(mediaSrc(lastFrameUrl))"
            alt="尾帧"
            @error="thumbFallback($event, mediaSrc(lastFrameUrl))"
          />
          <div v-else class="fs-slot-empty">
            <span>未设尾帧</span>
            <small>设置尾帧后，视频将从首帧平滑过渡到尾帧</small>
          </div>
        </div>
      </div>
    </div>

    <div v-if="firstFrameUrl || lastFrameUrl" :class="['fs-tip', { 'is-warn': !isRelayRefFrame && !!prevShotMismatchHint && !!firstFrameUrl }]">
      <span v-if="isRelayRefFrame">已启用「多图参考接力」：上一镜尾帧将与本镜角色三视图、场景图共同传入，既延续光影衔接，又严格锁定人物长相与全身服装不穿帮。</span>
      <span v-else-if="prevShotMismatchHint && firstFrameUrl">⚠️ {{ prevShotMismatchHint }}</span>
      <span v-else>提示：抽卡/上传的硬锁首尾帧模式不与角色三视图混传；如需同时携带角色三视图，可清除首帧走多图参考，或点击「接力上一镜尾帧」走多图参考接力。</span>
    </div>

    <!-- 关键帧抽卡候选池 -->
    <div v-if="candidates.length || pendingCount > 0" class="fs-pool">
      <div class="fs-pool-head">
        <span>关键帧抽卡池</span>
        <span class="fs-pool-count">{{ candidates.length }} 张{{ pendingCount > 0 ? ` · ${pendingCount} 张生成中` : '' }}</span>
      </div>
      <div class="fs-pool-grid">
        <div v-for="n in pendingCount" :key="'p-' + n" class="fs-cand is-pending">
          <Loader2 :size="14" class="animate-spin" />
          <span>抽卡中...</span>
        </div>
        <div
          v-for="(item, idx) in candidates"
          :key="item.id"
          :class="['fs-cand', { 'is-first': item.path === firstFrameUrl, 'is-last': item.path === lastFrameUrl }]"
        >
          <img
            :src="thumbOf(mediaSrc(item.path))"
            :alt="`V${candidates.length - idx}`"
            loading="lazy"
            @click="$emit('preview-image', mediaSrc(item.path), `分镜 #${shotNumber} 关键帧 V${candidates.length - idx}`)"
            @error="thumbFallback($event, mediaSrc(item.path))"
          />
          <span class="fs-cand-ver">V{{ candidates.length - idx }}</span>
          <span v-if="item.path === firstFrameUrl" class="fs-cand-role is-first">首帧</span>
          <span v-else-if="item.path === lastFrameUrl" class="fs-cand-role is-last">尾帧</span>
          <div class="fs-cand-bar">
            <button type="button" @click.stop="setSlot('first', item.path)">设首帧</button>
            <button type="button" @click.stop="setSlot('last', item.path)">设尾帧</button>
            <button type="button" class="is-del" title="删除此候选" @click.stop="deleteCandidate(item)">×</button>
          </div>
        </div>
      </div>
    </div>

    <input ref="fileInputRef" type="file" accept="image/*" style="display:none" @change="onFileSelected" />
  </section>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { Link2, Loader2, Sparkles, Upload, X } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { toastError } from '~/composables/useToast'
import { storyboardAPI, taskAPI, uploadAPI } from '~/composables/useApi'
import { thumbFallback, thumbOf } from '~/composables/useMedia'

function mediaSrc(url?: string | null): string {
  if (!url) return ''
  if (/^(https?:|data:|blob:|\/)/i.test(url)) return url
  return `/${url.replace(/^\/+/, '')}`
}

const props = defineProps<{
  storyboard: any
  shotNumber: number
  dramaId: number
  aspectRatio: string
  referenceImages: string[]
  imageModel?: string
  imageConfigId?: number
  hasPrevShot: boolean
  prevShotReady: boolean
  prevShotMismatchHint?: string
}>()

const emit = defineEmits<{
  (e: 'updated', patch: { first_frame_image?: string | null; last_frame_image?: string | null }): void
  (e: 'preview-image', src: string, title: string): void
}>()

const candidates = ref<Array<{ id: number; path: string; frameType?: string; createdAt: string }>>([])
const pendingTaskIds = ref<number[]>([])
const drawingCount = ref(0)
const relaying = ref(false)
const uploadingSlot = ref<'first' | 'last' | null>(null)
const fileInputRef = ref<HTMLInputElement | null>(null)
let uploadTarget: 'first' | 'last' = 'first'
let pollTimer: ReturnType<typeof setInterval> | null = null

const firstFrameUrl = computed(() => props.storyboard?.first_frame_image || props.storyboard?.firstFrameImage || '')
const lastFrameUrl = computed(() => props.storyboard?.last_frame_image || props.storyboard?.lastFrameImage || '')
const pendingCount = computed(() => pendingTaskIds.value.length)

const isRelayRefFrame = computed(() => !lastFrameUrl.value && /(?:^|\/)(?:relay|lastframe)_/i.test(firstFrameUrl.value))

const modeLabel = computed(() => {
  if (isRelayRefFrame.value) return '尾帧参考接力 · 保留三视图'
  if (firstFrameUrl.value && lastFrameUrl.value) return '首尾帧精准控镜'
  if (firstFrameUrl.value) return '首帧图生视频'
  if (lastFrameUrl.value) return '尾帧约束模式'
  return '多图参考模式'
})
const modeClass = computed(() => {
  if (firstFrameUrl.value || lastFrameUrl.value) return 'is-locked'
  return 'is-ref'
})

function imageSizeForAspect(ratio: string): string {
  const r = String(ratio || '16:9').trim()
  if (r === '9:16') return '1080x1920'
  if (r === '1:1') return '1024x1024'
  if (r === '4:3') return '1440x1080'
  if (r === '3:4') return '1080x1440'
  return '1920x1080'
}

function buildKeyframePrompt(frameType: 'first_frame' | 'last_frame'): string {
  const sb = props.storyboard || {}
  const base = (sb.image_prompt || sb.imagePrompt || sb.video_prompt || sb.videoPrompt || sb.description || '').trim()
  const atmo = (sb.atmosphere || '').trim()
  const suffix = frameType === 'last_frame'
    ? '（本镜头结束时的定格尾帧画面，电影质感，构图完整稳定，无文字无水印）'
    : '（本镜头起始首帧画面，电影质感，构图完整稳定，人物五官清晰，无文字无水印）'
  return [base, atmo ? `氛围：${atmo}` : '', suffix].filter(Boolean).join('\n')
}

async function loadCandidates() {
  const sbId = props.storyboard?.id
  if (!sbId) {
    candidates.value = []
    pendingTaskIds.value = []
    return
  }
  try {
    const rows = await taskAPI.list({ type: 'image', storyboard_id: sbId })
    const list = Array.isArray(rows) ? rows : []
    const completed = list
      .filter((t: any) => t.status === 'completed' && (t.local_path || t.localPath || t.result_url || t.resultUrl))
      .sort((a: any, b: any) => String(b.created_at || b.createdAt || '').localeCompare(String(a.created_at || a.createdAt || '')))
      .map((t: any) => ({
        id: t.id,
        path: t.local_path || t.localPath || t.result_url || t.resultUrl,
        createdAt: t.created_at || t.createdAt || '',
      }))
    candidates.value = completed
    const processing = list.filter((t: any) => t.status === 'processing').map((t: any) => Number(t.id))
    pendingTaskIds.value = processing
    if (processing.length) ensurePolling()
    else stopPolling()
  } catch {
    candidates.value = []
  }
}

function ensurePolling() {
  if (pollTimer) return
  pollTimer = setInterval(async () => {
    const prevPending = pendingTaskIds.value.length
    await loadCandidates()
    if (prevPending > 0 && pendingTaskIds.value.length < prevPending) {
      // 有新候选图落地：如果当前槽位还是空的，自动把最新一张同步回显
      if (!firstFrameUrl.value && candidates.value.length) {
        emit('updated', { first_frame_image: candidates.value[0].path })
      }
    }
    if (!pendingTaskIds.value.length) stopPolling()
  }, 3000)
}

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
}

watch(() => props.storyboard?.id, () => {
  stopPolling()
  loadCandidates()
}, { immediate: true })

onUnmounted(stopPolling)

async function drawKeyframes(frameType: 'first_frame' | 'last_frame', count: number) {
  const sbId = props.storyboard?.id
  if (!sbId) return
  const prompt = buildKeyframePrompt(frameType)
  if (!prompt) {
    toast.error('请先填写画面描述或视频提示词后再抽卡')
    return
  }
  drawingCount.value = count
  try {
    const reqs = Array.from({ length: count }, () =>
      taskAPI.generate({
        type: 'image',
        storyboard_id: sbId,
        drama_id: props.dramaId,
        prompt,
        model: props.imageModel || undefined,
        config_id: props.imageConfigId,
        size: imageSizeForAspect(props.aspectRatio),
        reference_images: props.referenceImages.length ? props.referenceImages : undefined,
        frame_type: frameType,
        auto_select: count === 1,
      }),
    )
    const results = await Promise.allSettled(reqs)
    const okIds = results
      .filter((r): r is PromiseFulfilledResult<any> => r.status === 'fulfilled' && !!r.value?.id)
      .map(r => Number(r.value.id))
    const firstErr = results.find(r => r.status === 'rejected') as PromiseRejectedResult | undefined
    if (okIds.length) {
      pendingTaskIds.value = [...new Set([...pendingTaskIds.value, ...okIds])]
      ensurePolling()
      toast.success(`已发起 ${okIds.length} 张${frameType === 'last_frame' ? '尾帧' : '首帧'}抽卡，完成后可在下方候选池择优锁定`)
    } else if (firstErr) {
      toastError(firstErr.reason)
    }
  } catch (e) {
    toastError(e)
  } finally {
    drawingCount.value = 0
  }
}

async function setSlot(slot: 'first' | 'last', url: string) {
  const sbId = props.storyboard?.id
  if (!sbId || !url) return
  const payload = slot === 'first' ? { first_frame_image: url } : { last_frame_image: url }
  try {
    await storyboardAPI.update(sbId, payload)
    emit('updated', payload)
    toast.success(slot === 'first' ? '已锁定为本镜首帧' : '已锁定为本镜尾帧')
  } catch (e) {
    toastError(e)
  }
}

async function clearSlot(slot: 'first' | 'last') {
  const sbId = props.storyboard?.id
  if (!sbId) return
  const payload = slot === 'first' ? { first_frame_image: null } : { last_frame_image: null }
  try {
    await storyboardAPI.update(sbId, payload)
    emit('updated', payload)
    toast.info(slot === 'first' ? '已清除首帧' : '已清除尾帧')
  } catch (e) {
    toastError(e)
  }
}

async function relayFromPrev() {
  const sbId = props.storyboard?.id
  if (!sbId) return
  if (props.prevShotMismatchHint) {
    toast.warning(props.prevShotMismatchHint)
  }
  relaying.value = true
  try {
    const res = await storyboardAPI.relayFromPrev(sbId)
    if (res?.first_frame_image) {
      emit('updated', { first_frame_image: res.first_frame_image })
      toast.success(`已接力分镜 #${res.from_storyboard_number} 的尾帧设为本镜首帧`)
    }
  } catch (e) {
    toastError(e)
  } finally {
    relaying.value = false
  }
}

function triggerUpload(slot: 'first' | 'last') {
  uploadTarget = slot
  fileInputRef.value?.click()
}

async function onFileSelected(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !props.storyboard?.id) return
  uploadingSlot.value = uploadTarget
  try {
    const res = await uploadAPI.image(file)
    const url = res?.path || res?.url
    if (url) await setSlot(uploadTarget, url)
  } catch (err) {
    toastError(err)
  } finally {
    uploadingSlot.value = null
  }
}

async function deleteCandidate(item: { id: number; path: string }) {
  try {
    await taskAPI.del(item.id)
    candidates.value = candidates.value.filter(c => c.id !== item.id)
    if (firstFrameUrl.value === item.path) await clearSlot('first')
    if (lastFrameUrl.value === item.path) await clearSlot('last')
    toast.success('已删除该候选关键帧')
  } catch (e) {
    toastError(e)
  }
}
</script>

<style scoped>
.frame-studio {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
  border-radius: var(--radius-lg, 12px);
  border: 1px solid var(--border);
  background: color-mix(in srgb, var(--surface-raised) 85%, var(--bg-1));
}
.fs-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.fs-head-left {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.fs-title {
  font-size: 12.5px;
  font-weight: 750;
  color: var(--text-0);
}
.fs-mode-badge {
  font-size: 10.5px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--border);
  color: var(--text-2);
  background: var(--bg-2, var(--bg-hover));
}
.fs-mode-badge.is-locked {
  color: var(--accent-text);
  border-color: color-mix(in srgb, var(--accent) 40%, var(--border));
  background: var(--accent-bg);
}
.fs-draw-group {
  display: flex;
  align-items: center;
  gap: 5px;
}
.fs-draw-btn {
  height: 26px;
  padding: 0 9px;
  font-size: 11px;
  font-weight: 650;
  gap: 4px;
}
.fs-draw-btn.is-accent {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
  color: var(--accent-text);
  background: var(--accent-bg);
}
.fs-draw-btn.is-accent:hover:not(:disabled) {
  background: var(--accent);
  color: #fff;
}

.fs-slots {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.fs-slot {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px;
  border-radius: var(--radius, 10px);
  border: 1px dashed var(--border);
  background: var(--surface-raised);
  transition: border-color 0.15s ease;
}
.fs-slot.active {
  border-style: solid;
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
}
.fs-slot-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-height: 22px;
}
.fs-slot-name {
  font-size: 11.5px;
  font-weight: 700;
  color: var(--text-1);
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  white-space: nowrap;
}
.fs-slot-name small {
  font-size: 10px;
  font-weight: 500;
  color: var(--text-3);
}
.fs-slot-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}
.fs-mini-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 22px;
  padding: 0 7px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--bg-1);
  color: var(--text-2);
  font-size: 10.5px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}
.fs-mini-btn:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent-text);
}
.fs-mini-btn:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}
.fs-mini-btn.is-relay {
  border-color: color-mix(in srgb, var(--accent) 38%, var(--border));
  background: var(--accent-bg);
  color: var(--accent-text);
}
.fs-mini-btn.is-relay.is-warn {
  border-color: color-mix(in srgb, #d97706 45%, var(--border));
  background: color-mix(in srgb, #f59e0b 14%, var(--surface-raised));
  color: #b45309;
}
.fs-mini-btn.is-danger:hover:not(:disabled) {
  border-color: var(--danger, #dc2626);
  color: var(--danger, #dc2626);
}
.fs-slot-preview {
  position: relative;
  aspect-ratio: 16 / 9;
  border-radius: 7px;
  overflow: hidden;
  background: var(--bg-1);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.fs-slot-preview img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.fs-slot-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  padding: 8px;
  text-align: center;
  color: var(--text-3);
  cursor: default;
}
.fs-slot-empty span {
  font-size: 11.5px;
  font-weight: 650;
  color: var(--text-2);
}
.fs-slot-empty small {
  font-size: 10px;
  line-height: 1.4;
}
.fs-tip {
  font-size: 11px;
  line-height: 1.5;
  color: var(--text-2);
  padding: 6px 9px;
  border-radius: 7px;
  background: color-mix(in srgb, var(--accent-bg) 45%, var(--bg-1));
  border: 1px solid color-mix(in srgb, var(--accent) 22%, var(--border));
}
.fs-tip.is-warn {
  color: #92400e;
  background: color-mix(in srgb, #f59e0b 14%, var(--surface-raised));
  border-color: color-mix(in srgb, #d97706 40%, var(--border));
}

.fs-pool {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-top: 6px;
  border-top: 1px dashed var(--border);
}
.fs-pool-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  font-weight: 700;
  color: var(--text-2);
}
.fs-pool-count {
  font-weight: 600;
  color: var(--text-3);
}
.fs-pool-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(108px, 1fr));
  gap: 7px;
}
.fs-cand {
  position: relative;
  aspect-ratio: 16 / 9;
  border-radius: 7px;
  overflow: hidden;
  border: 1.5px solid var(--border);
  background: var(--bg-2);
  cursor: pointer;
}
.fs-cand.is-first {
  border-color: var(--accent);
  box-shadow: 0 0 0 1px var(--accent);
}
.fs-cand.is-last {
  border-color: #2563eb;
  box-shadow: 0 0 0 1px #2563eb;
}
.fs-cand.is-pending {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  font-size: 10.5px;
  color: var(--text-3);
  cursor: default;
}
.fs-cand img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.fs-cand-ver {
  position: absolute;
  top: 4px;
  left: 4px;
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(18, 16, 14, 0.72);
  color: #fff;
  font-size: 9.5px;
  font-weight: 700;
  font-family: var(--font-mono);
}
.fs-cand-role {
  position: absolute;
  top: 4px;
  right: 4px;
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 9.5px;
  font-weight: 700;
  color: #fff;
}
.fs-cand-role.is-first { background: var(--accent, #c45a48); }
.fs-cand-role.is-last { background: #2563eb; }
.fs-cand-bar {
  position: absolute;
  inset: auto 0 0 0;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  background: linear-gradient(transparent, rgba(16, 14, 12, 0.86));
  opacity: 0;
  transition: opacity 0.14s ease;
}
.fs-cand:hover .fs-cand-bar {
  opacity: 1;
}
.fs-cand-bar button {
  flex: 1;
  border: none;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.92);
  color: #1c1917;
  font-size: 9.5px;
  font-weight: 700;
  height: 19px;
  cursor: pointer;
  padding: 0 3px;
}
.fs-cand-bar button:hover {
  background: var(--accent);
  color: #fff;
}
.fs-cand-bar button.is-del {
  flex: 0 0 19px;
  background: rgba(220, 38, 38, 0.85);
  color: #fff;
}

@media (max-width: 760px) {
  .fs-slots { grid-template-columns: 1fr; }
}
</style>
