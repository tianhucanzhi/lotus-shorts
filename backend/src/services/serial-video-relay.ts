/**
 * 后端串行首尾帧接力队列：
 * 不依赖前端页面生命周期，即使刷新页面/关闭浏览器也会按分镜顺序逐镜生成，
 * 上一镜出片后自动提取尾帧锁为下一镜首帧，无缝衔接切镜。
 */
import { and, desc, eq, lt } from 'drizzle-orm'
import { db, schema } from '../db/index.js'
import { now } from '../utils/response.js'
import { extractVideoLastFrame } from '../utils/video-poster.js'
import { generateVideo } from './generation.js'
import { getActiveConfig, getConfigById } from './ai.js'
import { getDramaStylePrompt } from './style-preset.js'
import { logTaskError, logTaskProgress, logTaskStart, logTaskSuccess } from '../utils/task-logger.js'

export interface RelayShotInput {
  storyboardId: number
  shotNumber: number
  prompt: string
  duration: number
  referenceImageUrls?: string[]
  referenceAudioUrls?: string[]
  firstFrameUrl?: string
  lastFrameUrl?: string
  forceNew?: boolean
}

export interface SerialRelayStatus {
  episodeId: number
  running: boolean
  cancelled: boolean
  total: number
  currentIndex: number
  currentStoryboardId: number | null
  currentShotNumber: number
  queuedIds: number[]
  completedIds: number[]
  failedIds: number[]
  skippedRelayIds: number[]
  startedAt: string
  finishedAt?: string
  error?: string
}

const relayJobs = new Map<number, SerialRelayStatus>()

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

export function getSerialVideoRelayStatus(episodeId: number): SerialRelayStatus | null {
  return relayJobs.get(episodeId) || null
}

export function stopSerialVideoRelay(episodeId: number): SerialRelayStatus | null {
  const job = relayJobs.get(episodeId)
  if (job && job.running) {
    job.cancelled = true
  }
  return job || null
}

export function startSerialVideoRelay(params: {
  episodeId: number
  dramaId: number
  model?: string
  configId?: number
  aspectRatio?: string
  resolution?: string
  generateAudio?: boolean
  items: RelayShotInput[]
}): SerialRelayStatus {
  const existing = relayJobs.get(params.episodeId)
  if (existing?.running) {
    return existing
  }

  const ordered = [...params.items].sort((a, b) => a.shotNumber - b.shotNumber)
  const job: SerialRelayStatus = {
    episodeId: params.episodeId,
    running: true,
    cancelled: false,
    total: ordered.length,
    currentIndex: 0,
    currentStoryboardId: null,
    currentShotNumber: 0,
    queuedIds: ordered.map(x => x.storyboardId),
    completedIds: [],
    failedIds: [],
    skippedRelayIds: [],
    startedAt: now(),
  }
  relayJobs.set(params.episodeId, job)

  void runSerialRelayJob(job, params, ordered)
  return job
}

async function runSerialRelayJob(
  job: SerialRelayStatus,
  params: {
    episodeId: number
    dramaId: number
    model?: string
    configId?: number
    aspectRatio?: string
    resolution?: string
    generateAudio?: boolean
  },
  ordered: RelayShotInput[],
) {
  logTaskStart('SerialVideoRelay', 'start', {
    episodeId: params.episodeId,
    dramaId: params.dramaId,
    total: ordered.length,
    storyboardIds: ordered.map(x => x.storyboardId),
  })

  try {
    const [ep] = await db.select().from(schema.episodes).where(eq(schema.episodes.id, params.episodeId))
    const effectiveConfigId = params.configId ?? ep?.videoConfigId ?? undefined
    const effectiveConfig = effectiveConfigId
      ? (await getConfigById(effectiveConfigId)) ?? await getActiveConfig('video')
      : await getActiveConfig('video')
    const providerKey = (effectiveConfig?.provider || '').toLowerCase()
    const stylePrompt = await getDramaStylePrompt(params.dramaId)

    for (let i = 0; i < ordered.length; i++) {
      if (job.cancelled) break
      const item = ordered[i]
      job.currentIndex = i + 1
      job.currentStoryboardId = item.storyboardId
      job.currentShotNumber = item.shotNumber
      job.queuedIds = ordered.slice(i + 1).map(x => x.storyboardId)

      const [sb] = await db.select().from(schema.storyboards).where(eq(schema.storyboards.id, item.storyboardId))
      if (!sb) {
        job.failedIds.push(item.storyboardId)
        continue
      }

      const RELAY_FRAME_RE = /(?:^|\/)(?:relay|lastframe)_/i
      let firstFrame = (sb.firstFrameImage || item.firstFrameUrl || '').trim()
      const lastFrame = (sb.lastFrameImage || item.lastFrameUrl || '').trim()
      let relayRefFrame = ''

      // 若已保存的首帧本身是上一镜尾帧（relay_/lastframe_），按方案 2 作为参考图与角色三视图共传，防止丢衣服/换脸
      if (firstFrame && RELAY_FRAME_RE.test(firstFrame) && !lastFrame) {
        relayRefFrame = firstFrame
        firstFrame = ''
      }

      // 非首镜且未手动锁抽卡/上传首帧时，自动抽取上一镜尾帧作为「参考图接力」：
      // 同场景下将上一镜尾帧追加到 reference_image_urls 末尾，与角色三视图/场景图共传，
      // 既延续上一镜光影色调与镜头衔接，又 100% 锁定人物五官与全身服装不穿帮。
      if (i > 0 && !firstFrame && !relayRefFrame) {
        try {
          const [prev] = await db.select().from(schema.storyboards)
            .where(and(
              eq(schema.storyboards.episodeId, sb.episodeId),
              lt(schema.storyboards.storyboardNumber, sb.storyboardNumber),
            ))
            .orderBy(desc(schema.storyboards.storyboardNumber))
            .limit(1)

          const sameScene = !(prev?.sceneId != null && sb.sceneId != null && prev.sceneId !== sb.sceneId)
          let skipReason = !sameScene ? 'scene-changed' : ''
          if (sameScene && prev) {
            const prevCharLinks = await db.select().from(schema.storyboardCharacters)
              .where(eq(schema.storyboardCharacters.storyboardId, prev.id))
            const currCharLinks = await db.select().from(schema.storyboardCharacters)
              .where(eq(schema.storyboardCharacters.storyboardId, sb.id))
            const prevCharSet = new Set(prevCharLinks.map(l => l.characterId))
            const hasNewChar = currCharLinks.some(l => !prevCharSet.has(l.characterId))
            if (hasNewChar) skipReason = 'new-character-entered'
          }

          if (skipReason) {
            job.skippedRelayIds.push(sb.id)
            logTaskProgress('SerialVideoRelay', 'smart-skip-relay', {
              storyboardId: sb.id,
              shotNumber: sb.storyboardNumber,
              reason: skipReason,
            })
          } else if (prev?.videoUrl) {
            relayRefFrame = await extractVideoLastFrame(prev.videoUrl, `relay_s${prev.id}_to_s${sb.id}`)
            await db.update(schema.storyboards)
              .set({ firstFrameImage: relayRefFrame, updatedAt: now() })
              .where(eq(schema.storyboards.id, sb.id))
          } else if (prev?.lastFrameImage) {
            relayRefFrame = prev.lastFrameImage
            await db.update(schema.storyboards)
              .set({ firstFrameImage: relayRefFrame, updatedAt: now() })
              .where(eq(schema.storyboards.id, sb.id))
          }
        } catch (err: any) {
          logTaskProgress('SerialVideoRelay', 'relay-fallback', {
            storyboardId: sb.id,
            reason: err?.message || 'extract failed',
          })
        }
      }

      let videoPrompt = (item.prompt || sb.videoPrompt || sb.description || '').trim()
      // 若本镜走硬锁首尾帧模式（抽卡/上传首帧，不传多图参考），剥离提示词里残留的 @图片N 编号
      if (firstFrame || lastFrame) {
        videoPrompt = videoPrompt.replace(/@图片\d+/g, '').replace(/@([^\s@]+)/g, '$1')
      }
      if (videoPrompt && stylePrompt && !videoPrompt.includes(stylePrompt.slice(0, 20))) {
        videoPrompt = `${stylePrompt}，\n${videoPrompt}`
      }
      if (videoPrompt && !/声线/.test(videoPrompt)) {
        const links = await db.select().from(schema.storyboardCharacters)
          .where(eq(schema.storyboardCharacters.storyboardId, sb.id))
        if (links.length) {
          const charIds = links.map(l => l.characterId)
          const charRows = (await db.select().from(schema.characters)
            .where(eq(schema.characters.dramaId, params.dramaId)))
            .filter(ch => !ch.deletedAt && charIds.includes(ch.id) && ch.voiceStyle?.trim())
          if (charRows.length) {
            const hints = charRows.map(ch => `${ch.name}（${ch.voiceStyle!.trim()}）`).join('；')
            videoPrompt = `${videoPrompt}\n（角色声线保持一致：${hints}）`
          }
        }
      }

      const useKeyFrameExclusive = Boolean(firstFrame || lastFrame) && (providerKey === 'aliyun' || providerKey === 'volcengine')
      const refImages = useKeyFrameExclusive ? [] : [...(item.referenceImageUrls || [])]
      const refAudios = useKeyFrameExclusive ? [] : (item.referenceAudioUrls || [])

      // 方案 2：将上一镜尾帧追加为最后一张参考图，不破坏已有 @图片1/@图片2 序号，同时携带全部角色三视图
      if (relayRefFrame && !firstFrame && !lastFrame) {
        if (!refImages.includes(relayRefFrame)) refImages.push(relayRefFrame)
        const relayIdx = refImages.indexOf(relayRefFrame) + 1
        videoPrompt = `${videoPrompt}\n（画面光影、场景色调与镜头衔接参考@图片${relayIdx}，人物五官与全身服装严格以角色参考图为准保持一致）`
      }

      try {
        const taskId = await generateVideo({
          forceNew: true,
          storyboardId: sb.id,
          dramaId: params.dramaId,
          prompt: videoPrompt,
          model: params.model,
          referenceMode: 'reference',
          firstFrameUrl: firstFrame || undefined,
          lastFrameUrl: lastFrame || undefined,
          referenceImageUrls: refImages,
          referenceAudioUrls: refAudios.length ? refAudios : undefined,
          generateAudio: params.generateAudio !== false,
          duration: Number(item.duration || sb.duration || 10),
          aspectRatio: params.aspectRatio,
          resolution: ep?.resolution || params.resolution,
          configId: effectiveConfigId,
        })

        // 等待当前分镜任务到达终态（最多等待 15 分钟）
        let finalStatus: string = 'timeout'
        for (let tick = 0; tick < 600; tick++) {
          await sleep(1500)
          const [t] = await db.select().from(schema.sysTask).where(eq(schema.sysTask.id, taskId))
          if (!t) break
          if (t.status === 'completed' || t.status === 'failed') {
            finalStatus = t.status
            break
          }
        }
        if (finalStatus === 'completed') job.completedIds.push(sb.id)
        else job.failedIds.push(sb.id)
      } catch (err: any) {
        logTaskError('SerialVideoRelay', 'shot-error', { storyboardId: sb.id, error: err?.message })
        job.failedIds.push(sb.id)
      }
    }

    logTaskSuccess('SerialVideoRelay', 'done', {
      episodeId: params.episodeId,
      completed: job.completedIds.length,
      failed: job.failedIds.length,
      cancelled: job.cancelled,
    })
  } catch (err: any) {
    job.error = err?.message || '串行接力异常中断'
    logTaskError('SerialVideoRelay', 'fatal', { episodeId: params.episodeId, error: job.error })
  } finally {
    job.running = false
    job.currentStoryboardId = null
    job.queuedIds = []
    job.finishedAt = now()
  }
}
