/**
 * OpenAI 兼容视频生成 Adapter（Real-API /v1/videos/generations）
 * 创建: POST /v1/videos/generations/jobs -> { job_id }
 * 轮询: GET  /v1/videos/generations/jobs/{job_id} -> status + data[].url
 *
 * 统一入口覆盖 Seedance / MiniMax-H3(-Lite) / Wan 3.0 / happywan / Grok / Gemini Omni 等，按 model 做分辨率与参考字段归一。
 */
import type {
  VideoProviderAdapter,
  ProviderRequest,
  AIConfig,
  VideoGenerationRecord,
  VideoGenResponse,
  VideoPollResponse,
} from './types'
import { joinProviderUrl } from './url'

function parseUrlArray(raw?: string | null): string[] {
  if (!raw) return []
  try {
    const arr = JSON.parse(raw)
    return Array.isArray(arr) ? arr.filter((u) => typeof u === 'string' && u.trim()) : []
  } catch {
    return []
  }
}

function modelFamily(model: string): 'seedance' | 'seedance26' | 'seedance26flash' | 'seedance20fast' | 'minimax' | 'minimax-lite' | 'wan' | 'happywan' | 'grok' | 'geminiOmni' | 'other' {
  const m = model.toLowerCase()
  // seedance-2-6-flash / seedance-2.6-flash：480p / 720p / 1080p，时长 4–30
  if (m.includes('seedance-2-6-flash') || m.includes('seedance-2.6-flash')) return 'seedance26flash'
  // seedance-2-6 / seedance-2.6：720p / 1080p / 4k（不支持 480p），时长 4–30
  if (m.includes('seedance-2-6') || m.includes('seedance-2.6')) return 'seedance26'
  // seedance-2.0-fast / seedance-2-0-fast：时长 4–15，与 2.5 的更长上限区分
  if (
    m === 'seedance-2.0-fast'
    || m === 'seedance-2-0-fast'
    || m.includes('seedance-2.0-fast')
    || m.includes('seedance-2-0-fast')
  ) return 'seedance20fast'
  if (m.includes('seedance') || m.startsWith('doubao-seedance')) return 'seedance'
  if (m.includes('minimax-h3-lite') || m === 'minimax-h3-lite') return 'minimax-lite'
  if (m.includes('minimax-h3') || m === 'minimax-h3') return 'minimax'
  // Real-API happywan / happywan-prime（480P/720P/1080P，时长 2–45）
  if (m === 'happywan' || m.startsWith('happywan-') || m.includes('happywan')) return 'happywan'
  if (m.startsWith('wan3') || m.includes('wan-3') || m.includes('wan3.0')) return 'wan'
  if (m.includes('grok-imagine-video')) return 'grok'
  if (m.includes('gemini-omni')) return 'geminiOmni'
  return 'other'
}

function isWanLikeFamily(family: ReturnType<typeof modelFamily>): boolean {
  return family === 'wan' || family === 'happywan'
}

function normalizeGeminiAspectRatio(ratio?: string | null): '16:9' | '9:16' {
  const r = String(ratio || '').trim()
  if (r === '9:16' || r === '3:4' || r === '2:3' || r === '1:2') return '9:16'
  return '16:9'
}

function isSeedanceFamily(family: ReturnType<typeof modelFamily>): boolean {
  return family === 'seedance' || family === 'seedance26' || family === 'seedance26flash' || family === 'seedance20fast'
}

function isMinimaxFamily(family: ReturnType<typeof modelFamily>): boolean {
  return family === 'minimax' || family === 'minimax-lite'
}

export class OpenAIVideoAdapter implements VideoProviderAdapter {
  provider = 'openai'

  buildGenerateRequest(config: AIConfig, record: VideoGenerationRecord): ProviderRequest {
    const model = record.model || config.model || 'doubao-seedance-2.5'
    const family = modelFamily(model)
    const prompt = (record.prompt || '').trim()
    const refImages = parseUrlArray(record.referenceImageUrls)
    const refVideos = parseUrlArray(record.referenceVideoUrls)
    const refAudios = parseUrlArray(record.referenceAudioUrls)
    const firstFrame = (record.firstFrameUrl || record.imageUrl || '').trim()
    const lastFrame = (record.lastFrameUrl || '').trim()
    const fileUrl = (record.referenceFileUrl || '').trim()
    const linkUrl = (record.referenceLinkUrl || '').trim()

    if (!prompt && !refImages.length && !refVideos.length && !refAudios.length && !firstFrame && !lastFrame && !fileUrl && !linkUrl) {
      throw new Error('视频生成需要提示词或至少一个参考素材')
    }
    if (family === 'geminiOmni' && !prompt) {
      throw new Error('gemini-omni-1.2-flash 必须填写提示词')
    }

    const body: Record<string, unknown> = {
      model,
      prompt: prompt || undefined,
      duration: this.normalizeDuration(family, record.duration),
      resolution: this.normalizeResolution(family, record.resolution),
    }
    if (family !== 'geminiOmni') {
      body.watermark = record.watermark === 1 || record.watermark === true
    }

    if (typeof record.seed === 'number' && record.seed > 0 && family !== 'geminiOmni') {
      body.seed = record.seed
    }

    const hasFirstLast = !!(firstFrame || lastFrame)
    const hasMultiRef = !!(refImages.length || refVideos.length || refAudios.length || fileUrl || linkUrl)

    if (isMinimaxFamily(family) && hasFirstLast && hasMultiRef) {
      throw new Error('MiniMax-H3 图生字段与多模态参考字段不能同时使用')
    }

    if (hasFirstLast) {
      const roles: Array<{ url: string; role: string }> = []
      if (firstFrame) roles.push({ url: firstFrame, role: 'first_frame' })
      if (lastFrame) roles.push({ url: lastFrame, role: 'last_frame' })
      if (isMinimaxFamily(family) || family === 'geminiOmni') {
        if (firstFrame) body.first_frame_image = firstFrame
        if (lastFrame) body.last_frame_image = lastFrame
        if (family === 'geminiOmni') {
          body.aspect_ratio = normalizeGeminiAspectRatio(record.aspectRatio)
          // 首尾帧插值新增段最长 10 秒
          body.duration = Math.min(10, Math.max(3, Number(body.duration) || 8))
        }
      } else if (family === 'grok') {
        // Grok 仅支持参考图列表，首帧并入 image_urls
        const urls = [firstFrame, lastFrame, ...refImages].filter(Boolean)
        if (urls.length) body.image_urls = [...new Set(urls)]
        const ratio = (record.aspectRatio || '').trim() || '16:9'
        body.aspect_ratio = ratio === 'adaptive' ? '16:9' : ratio
      } else if (family === 'happywan') {
        body.generation_type = 'frame'
        body.image_with_roles = roles
        body.aspect_ratio = (record.aspectRatio || '').trim() || 'adaptive'
      } else {
        body.image_with_roles = roles
        body.size = 'adaptive'
      }
    } else if (hasMultiRef) {
      if (refImages.length) body.image_urls = family === 'geminiOmni' ? refImages.slice(0, 10) : refImages
      if (refVideos.length && family !== 'grok') {
        body.video_urls = family === 'geminiOmni' ? refVideos.slice(0, 1) : refVideos
      }
      if (refAudios.length && family !== 'grok' && family !== 'geminiOmni') body.audio_urls = refAudios
      if (fileUrl && family !== 'grok' && family !== 'geminiOmni') body.file_url = fileUrl
      if (linkUrl && family !== 'grok' && family !== 'geminiOmni') body.link_url = linkUrl
      if (isWanLikeFamily(family) && (refImages.length || refVideos.length || refAudios.length || fileUrl || linkUrl)) {
        body.generation_type = 'reference'
        // happywan 要求参考模式同时带 omni_reference_task_type=reference
        if (family === 'happywan') body.omni_reference_task_type = 'reference'
      } else if ((family === 'seedance26' || family === 'seedance26flash') && (refImages.length || refVideos.length || refAudios.length)) {
        body.omni_reference_task_type = 'reference'
      }
      if (family === 'geminiOmni') {
        body.aspect_ratio = normalizeGeminiAspectRatio(record.aspectRatio)
        if (refImages.length && !refVideos.length) body.omni_reference_task_type = 'reference'
        if (refVideos.length) body.omni_reference_task_type = 'edit'
      } else {
        const ratio = (record.aspectRatio || '').trim()
        if (family === 'grok') {
          body.aspect_ratio = (ratio && ratio !== 'adaptive') ? ratio : '16:9'
        } else if (family === 'happywan') {
          body.aspect_ratio = ratio || 'adaptive'
        } else {
          body.size = ratio || 'adaptive'
          if (isMinimaxFamily(family) && ratio) body.aspect_ratio = ratio
        }
      }
    } else {
      // 文生视频
      const ratio = (record.aspectRatio || '').trim() || '16:9'
      const normalizedRatio = ratio === 'adaptive' ? '16:9' : ratio
      if (family === 'grok') {
        body.aspect_ratio = normalizedRatio
      } else if (family === 'geminiOmni') {
        body.aspect_ratio = normalizeGeminiAspectRatio(normalizedRatio)
      } else {
        body.size = normalizedRatio
        if (isMinimaxFamily(family)) body.aspect_ratio = normalizedRatio
      }
    }

    // Seedance / Wan / happywan 音轨开关；MiniMax H3 默认带音轨；Gemini Omni 输出固定含音频
    if (family !== 'geminiOmni') {
      const generateAudio = record.generateAudio !== 0 && record.generateAudio !== false
      body.generate_audio = generateAudio
      if (isWanLikeFamily(family)) body.audio = generateAudio
    }

    return {
      url: joinProviderUrl(config.baseUrl, '/v1', '/videos/generations/jobs'),
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${config.apiKey}`,
      },
      body,
    }
  }

  parseGenerateResponse(result: any): VideoGenResponse {
    const jobId = result.job_id ?? result.id ?? result.task_id
    const videoUrl = result.data?.[0]?.url || result.video_url || result.url
    if (videoUrl && (result.status === 'success' || result.status === 'succeeded' || !jobId)) {
      return { isAsync: false, videoUrl, taskId: jobId == null ? undefined : String(jobId), duration: result.duration }
    }
    if (jobId != null) return { isAsync: true, taskId: String(jobId) }
    throw new Error('No job_id or video url in response')
  }

  buildPollRequest(config: AIConfig, taskId: string): ProviderRequest {
    return {
      url: joinProviderUrl(config.baseUrl, '/v1', `/videos/generations/jobs/${taskId}`),
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${config.apiKey}`,
      },
      body: undefined,
    }
  }

  parsePollResponse(result: any): VideoPollResponse {
    const status = String(result.status || '').toLowerCase()
    if (status === 'success' || status === 'succeeded' || status === 'completed') {
      return {
        status: 'completed',
        videoUrl: result.data?.[0]?.url || result.video_url || result.url,
        duration: result.duration ?? result.data?.[0]?.duration,
      }
    }
    if (status === 'failed' || status === 'error' || status === 'cancelled') {
      const err = result.error
      const msg = typeof err === 'string' ? err : (err?.message || result.msg || 'Video generation failed')
      return { status: 'failed', error: String(msg) }
    }
    return { status: 'processing' }
  }

  extractVideoUrl(result: any): string | null {
    return result.data?.[0]?.url || result.video_url || result.url || null
  }

  private normalizeDuration(family: ReturnType<typeof modelFamily>, duration?: number | null): number {
    const fallback = family === 'geminiOmni' ? 10 : 5
    const parsed = Math.round(Number(duration ?? fallback))
    if (!Number.isFinite(parsed) || parsed === -1) {
      return isWanLikeFamily(family) ? -1 : (family === 'grok' ? 8 : fallback)
    }
    if (family === 'geminiOmni') return Math.min(15, Math.max(3, parsed))
    if (isMinimaxFamily(family) || family === 'seedance20fast') return Math.min(15, Math.max(4, parsed))
    if (family === 'grok') return Math.min(15, Math.max(1, parsed))
    if (family === 'happywan') return Math.min(45, Math.max(2, parsed))
    if (family === 'wan') return Math.min(30, Math.max(2, parsed))
    // seedance 2.5 / other: 4~30
    return Math.min(30, Math.max(4, parsed))
  }

  private normalizeResolution(family: ReturnType<typeof modelFamily>, resolution?: string | null): string {
    const r = String(resolution || '').trim().toLowerCase()
    if (family === 'minimax') {
      if (r === '1080p' || r === '2k') return '2K'
      return '768P'
    }
    if (family === 'minimax-lite') {
      return r === '480p' ? '480P' : '768P'
    }
    if (family === 'geminiOmni') {
      if (r === '360p' || r === '480p') return '360p'
      if (r === '1080p') return '1080p'
      if (r === '4k' || r === '2160p' || r === '2k') return '4k'
      return '720p'
    }
    if (isWanLikeFamily(family) || family === 'grok') {
      if (r === '480p') return family === 'grok' ? '480p' : '480P'
      if (r === '1080p') return family === 'grok' ? '1080p' : '1080P'
      return family === 'grok' ? '720p' : '720P'
    }
    // seedance-2-6：仅 720p / 1080p / 4k（不支持 480p，自动升档到 720p）
    if (family === 'seedance26') {
      if (r === '4k' || r === '2160p') return '4k'
      if (r === '1080p') return '1080p'
      return '720p'
    }
    // seedance-2-6-flash：480p / 720p / 1080p（不支持 4k）
    if (family === 'seedance26flash') {
      if (r === '480p') return '480p'
      if (r === '1080p') return '1080p'
      return '720p'
    }
    // seedance 2.5 / 2.0-fast: 仅 480p / 720p
    if (isSeedanceFamily(family) || family === 'other') {
      return r === '480p' ? '480p' : '720p'
    }
    return r === '480p' ? '480p' : '720p'
  }
}
