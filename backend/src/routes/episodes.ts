import { Hono } from 'hono'
import { and, eq, isNull } from 'drizzle-orm'
import { db, getInsertId, schema } from '../db/index.js'
import type { AuthVariables } from '../middleware/auth.js'
import { denyUnlessDramaOwner, denyUnlessEpisodeOwner } from '../services/access.js'
import { success, notFound, badRequest, now } from '../utils/response.js'
import { toSnakeCaseArray, toSnakeCase } from '../utils/transform.js'
import { getActiveConfigId } from '../services/ai.js'
import { EXTRACT_TARGETS, getExtractionStatus, startExtraction, type ExtractTarget } from '../services/extraction.js'
import { getVideoPromptBatchStatus, startVideoPromptBatch } from '../services/video-prompts.js'
import { getSerialVideoRelayStatus, startSerialVideoRelay, stopSerialVideoRelay } from '../services/serial-video-relay.js'
import {
  captureScriptSnapshot,
  captureStoryboardsSnapshot,
  getScriptSnapshotContent,
  listEpisodeSnapshots,
  restoreEpisodeSnapshot,
  type SnapshotType,
} from '../services/snapshots.js'

const app = new Hono<{ Variables: AuthVariables }>()

// POST /episodes — Create a new episode
app.post('/', async (c) => {
  const body = await c.req.json()
  if (!body.drama_id) return badRequest(c, 'drama_id 必填')
  const denied = await denyUnlessDramaOwner(c, Number(body.drama_id))
  if (denied) return denied

  // 图片/视频配置：显式传入优先，缺省时自动锁定当前启用的最高优先级官方配置
  const imageConfigId = body.image_config_id ?? await getActiveConfigId('image')
  const videoConfigId = body.video_config_id ?? await getActiveConfigId('video')
  if (!imageConfigId) return badRequest(c, '未找到启用的图片生成配置，请先在设置中心添加')
  if (!videoConfigId) return badRequest(c, '未找到启用的视频生成配置，请先在设置中心添加')
  const ts = now()

  // Get next episode number（忽略已软删的集，删除中间集后新集号可复用空位之后的最大值）
  const existing = await db.select().from(schema.episodes)
    .where(and(eq(schema.episodes.dramaId, body.drama_id), isNull(schema.episodes.deletedAt)))
    .orderBy(schema.episodes.episodeNumber)
  const nextNum = existing.length ? Math.max(...existing.map(e => e.episodeNumber)) + 1 : 1

  const res = await db.insert(schema.episodes).values({
    dramaId: body.drama_id,
    episodeNumber: nextNum,
    title: body.title || `第${nextNum}集`,
    imageConfigId,
    videoConfigId,
    // 视频分辨率在创建集时固定（480p/720p/1080p），后续可通过 PUT 修改；各视频适配器再映射为厂商档位
    resolution: ['480p', '720p', '1080p'].includes(body.resolution) ? body.resolution : '480p',
    createdAt: ts,
    updatedAt: ts,
  })

  const [ep] = await db.select().from(schema.episodes)
    .where(eq(schema.episodes.id, getInsertId(res)))

  // 一创建集即视为进入制作：draft → active（已完成/已手动标记的不改）
  await db.update(schema.dramas)
    .set({ status: 'active', updatedAt: ts })
    .where(and(eq(schema.dramas.id, body.drama_id), eq(schema.dramas.status, 'draft')))

  return success(c, {
    id: ep.id,
    episode_number: ep.episodeNumber,
    title: ep.title,
    image_config_id: ep.imageConfigId,
    video_config_id: ep.videoConfigId,
    resolution: ep.resolution,
  })
})

// PUT /episodes/:id - Update episode fields
app.put('/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const denied = await denyUnlessEpisodeOwner(c, id)
  if (denied) return denied
  const body = await c.req.json()

  const allowed = ['content', 'script_content', 'title', 'description', 'status', 'resolution']
  const updates: Record<string, any> = {}
  for (const key of allowed) {
    if (key in body) updates[key] = body[key]
  }
  if (Object.keys(updates).length === 0) return badRequest(c, '没有可更新的字段')
  if ('resolution' in updates && !['480p', '720p', '1080p'].includes(updates.resolution)) {
    return badRequest(c, 'resolution 只支持 480p / 720p / 1080p')
  }

  // Map snake_case to camelCase for drizzle
  const drizzleUpdates: Record<string, any> = { updatedAt: now() }
  if ('content' in updates) drizzleUpdates.content = updates.content
  if ('script_content' in updates) drizzleUpdates.scriptContent = updates.script_content
  if ('title' in updates) drizzleUpdates.title = updates.title
  if ('description' in updates) drizzleUpdates.description = updates.description
  if ('status' in updates) drizzleUpdates.status = updates.status
  if ('resolution' in updates) drizzleUpdates.resolution = updates.resolution

  await db.update(schema.episodes).set(drizzleUpdates).where(eq(schema.episodes.id, id))
  return success(c)
})

// DELETE /episodes/:id - Soft delete episode（其分镜/生成记录保留但不可达）
app.delete('/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const denied = await denyUnlessEpisodeOwner(c, id)
  if (denied) return denied
  const [ep] = await db.select().from(schema.episodes).where(eq(schema.episodes.id, id))
  if (!ep) return notFound(c, '剧集不存在')
  await db.update(schema.episodes).set({ deletedAt: now(), updatedAt: now() })
    .where(eq(schema.episodes.id, id))
  return success(c)
})

// GET /episodes/:id/characters — characters linked to this episode
app.get('/:id/characters', async (c) => {
  const episodeId = Number(c.req.param('id'))
  const denied = await denyUnlessEpisodeOwner(c, episodeId)
  if (denied) return denied
  const links = await db.select().from(schema.episodeCharacters)
    .where(eq(schema.episodeCharacters.episodeId, episodeId))
  const charIds = links.map(l => l.characterId)
  if (!charIds.length) return success(c, [])
  const allChars = await db.select().from(schema.characters)
  const result = allChars.filter(ch => charIds.includes(ch.id) && !ch.deletedAt)
  const { attachVariantsToCharacters } = await import('../services/character-variants.js')
  return success(c, await attachVariantsToCharacters(result))
})

// GET /episodes/:id/scenes — scenes linked to this episode
app.get('/:id/scenes', async (c) => {
  const episodeId = Number(c.req.param('id'))
  const denied = await denyUnlessEpisodeOwner(c, episodeId)
  if (denied) return denied
  const links = await db.select().from(schema.episodeScenes)
    .where(eq(schema.episodeScenes.episodeId, episodeId))
  const sceneIds = links.map(l => l.sceneId)
  if (!sceneIds.length) return success(c, [])
  const allScenes = await db.select().from(schema.scenes)
  const result = allScenes.filter(sc => sceneIds.includes(sc.id) && !sc.deletedAt)
  return success(c, toSnakeCaseArray(result))
})

// GET /episodes/:id/props — props linked to this episode
app.get('/:id/props', async (c) => {
  const episodeId = Number(c.req.param('id'))
  const denied = await denyUnlessEpisodeOwner(c, episodeId)
  if (denied) return denied
  const links = await db.select().from(schema.episodeProps)
    .where(eq(schema.episodeProps.episodeId, episodeId))
  const propIds = links.map(l => l.propId)
  if (!propIds.length) return success(c, [])
  const allProps = await db.select().from(schema.props)
  const result = allProps.filter(p => propIds.includes(p.id) && !p.deletedAt)
  return success(c, toSnakeCaseArray(result))
})

// POST /episodes/:id/extract — 异步提取资产（target: characters | scenes | props），立即返回，前端轮询状态
app.post('/:id/extract', async (c) => {
  const id = Number(c.req.param('id'))
  const denied = await denyUnlessEpisodeOwner(c, id)
  if (denied) return denied
  const body = await c.req.json()
  const target = body.target as ExtractTarget
  if (!EXTRACT_TARGETS.includes(target)) return badRequest(c, 'target 必须是 characters / scenes / props')
  const [ep] = await db.select().from(schema.episodes).where(eq(schema.episodes.id, id))
  if (!ep) return notFound(c, '剧集不存在')
  const started = startExtraction(ep.id, ep.dramaId, target, { model: body.model || undefined, configId: body.config_id ?? undefined })
  return success(c, { target, status: 'running', already_running: !started })
})

// GET /episodes/:id/extract-status — 查询三类资产提取任务状态
app.get('/:id/extract-status', async (c) => {
  const id = Number(c.req.param('id'))
  const denied = await denyUnlessEpisodeOwner(c, id)
  if (denied) return denied
  return success(c, getExtractionStatus(id))
})

// POST /episodes/:id/batch-video-relay — 后端后台串行首尾帧接力生成（不依赖前端页面是否刷新/关闭）
app.post('/:id/batch-video-relay', async (c) => {
  const id = Number(c.req.param('id'))
  const denied = await denyUnlessEpisodeOwner(c, id)
  if (denied) return denied
  const body = await c.req.json().catch(() => ({}))
  const [ep] = await db.select().from(schema.episodes).where(eq(schema.episodes.id, id))
  if (!ep) return badRequest(c, '剧集不存在')
  const items = Array.isArray(body.items) ? body.items : []
  if (!items.length) return badRequest(c, '没有可接力生成的分镜')

  const status = startSerialVideoRelay({
    episodeId: id,
    dramaId: ep.dramaId,
    model: body.model,
    configId: body.config_id,
    aspectRatio: body.aspect_ratio,
    resolution: body.resolution,
    generateAudio: body.generate_audio,
    items: items.map((x: any) => ({
      storyboardId: Number(x.storyboard_id),
      shotNumber: Number(x.shot_number || 0),
      prompt: String(x.prompt || ''),
      duration: Number(x.duration || 10),
      referenceImageUrls: Array.isArray(x.reference_image_urls) ? x.reference_image_urls : [],
      referenceAudioUrls: Array.isArray(x.reference_audio_urls) ? x.reference_audio_urls : [],
      firstFrameUrl: x.first_frame_url || undefined,
      lastFrameUrl: x.last_frame_url || undefined,
    })),
  })
  return success(c, status)
})

// GET /episodes/:id/batch-video-relay — 查询串行接力实时进度（刷新页面可无缝恢复状态）
app.get('/:id/batch-video-relay', async (c) => {
  const id = Number(c.req.param('id'))
  const denied = await denyUnlessEpisodeOwner(c, id)
  if (denied) return denied
  return success(c, getSerialVideoRelayStatus(id) || {
    episodeId: id,
    running: false,
    cancelled: false,
    total: 0,
    currentIndex: 0,
    currentStoryboardId: null,
    currentShotNumber: 0,
    queuedIds: [],
    completedIds: [],
    failedIds: [],
  })
})

// POST /episodes/:id/batch-video-relay/stop — 停止后续串行接力
app.post('/:id/batch-video-relay/stop', async (c) => {
  const id = Number(c.req.param('id'))
  const denied = await denyUnlessEpisodeOwner(c, id)
  if (denied) return denied
  return success(c, stopSerialVideoRelay(id))
})

// POST /episodes/:id/generate-video-prompts — 异步批量为缺少视频提示词的分镜生成（立即返回，前端轮询状态）
app.post('/:id/generate-video-prompts', async (c) => {
  const id = Number(c.req.param('id'))
  const denied = await denyUnlessEpisodeOwner(c, id)
  if (denied) return denied
  const body = await c.req.json().catch(() => ({}))
  const [ep] = await db.select().from(schema.episodes).where(eq(schema.episodes.id, id))
  if (!ep) return notFound(c, '剧集不存在')
  const storyboardIds = Array.isArray(body.storyboard_ids)
    ? body.storyboard_ids.map(Number).filter((n: number) => Number.isInteger(n) && n > 0)
    : undefined
  const result = await startVideoPromptBatch(ep.id, ep.dramaId, { model: body.model || undefined, configId: body.config_id ?? undefined }, storyboardIds)
  if (result.total === -1) return success(c, { status: 'running', already_running: true })
  if (!result.started) return success(c, { status: 'idle', total: 0 })
  return success(c, { status: 'running', total: result.total })
})

// GET /episodes/:id/video-prompts-status — 查询批量视频提示词任务状态
app.get('/:id/video-prompts-status', async (c) => {
  const id = Number(c.req.param('id'))
  const denied = await denyUnlessEpisodeOwner(c, id)
  if (denied) return denied
  return success(c, getVideoPromptBatchStatus(id))
})

// GET /episodes/:episode_id/storyboards
app.get('/:episode_id/storyboards', async (c) => {
  const episodeId = Number(c.req.param('episode_id'))
  const denied = await denyUnlessEpisodeOwner(c, episodeId)
  if (denied) return denied
  const rows = await db.select().from(schema.storyboards)
    .where(eq(schema.storyboards.episodeId, episodeId))
    .orderBy(schema.storyboards.storyboardNumber)

  const links = await db.select().from(schema.storyboardCharacters)
  const charIdsByStoryboard = new Map<number, number[]>()
  const variantMapByStoryboard = new Map<number, Record<string, number | null>>()
  for (const link of links) {
    const arr = charIdsByStoryboard.get(link.storyboardId) || []
    arr.push(link.characterId)
    charIdsByStoryboard.set(link.storyboardId, arr)
    const vmap = variantMapByStoryboard.get(link.storyboardId) || {}
    vmap[String(link.characterId)] = link.variantId ?? null
    variantMapByStoryboard.set(link.storyboardId, vmap)
  }

  const propLinks = await db.select().from(schema.storyboardProps)
  const propIdsByStoryboard = new Map<number, number[]>()
  for (const link of propLinks) {
    const arr = propIdsByStoryboard.get(link.storyboardId) || []
    arr.push(link.propId)
    propIdsByStoryboard.set(link.storyboardId, arr)
  }

  const episodeCharLinks = await db.select().from(schema.episodeCharacters)
    .where(eq(schema.episodeCharacters.episodeId, episodeId))
  const episodeCharIds = episodeCharLinks.map(link => link.characterId)
  const allChars = (await db.select().from(schema.characters))
    .filter(ch => episodeCharIds.includes(ch.id) && !ch.deletedAt)

  const episodePropLinks = await db.select().from(schema.episodeProps)
    .where(eq(schema.episodeProps.episodeId, episodeId))
  const episodePropIds = episodePropLinks.map(link => link.propId)
  const allProps = (await db.select().from(schema.props))
    .filter(p => episodePropIds.includes(p.id) && !p.deletedAt)

  return success(c, rows.map((row) => ({
    ...toSnakeCase(row),
    character_ids: charIdsByStoryboard.get(row.id) || [],
    character_variant_map: variantMapByStoryboard.get(row.id) || {},
    prop_ids: propIdsByStoryboard.get(row.id) || [],
    characters: allChars
      .filter(ch => (charIdsByStoryboard.get(row.id) || []).includes(ch.id))
      .map(ch => toSnakeCase(ch)),
    props: allProps
      .filter(p => (propIdsByStoryboard.get(row.id) || []).includes(p.id))
      .map(p => toSnakeCase(p)),
  })))
})

// GET /episodes/:id/pipeline-status — 流水线进度
// GET /episodes/:id/generation-tasks — 按集聚合 sys_task + video_merges
// sys_task 无 episode_id,通过 storyboard/scene/character/prop 关联键归属到当前集
app.get('/:id/generation-tasks', async (c) => {
  const episodeId = Number(c.req.param('id'))
  const denied = await denyUnlessEpisodeOwner(c, episodeId)
  if (denied) return denied
  const [ep] = await db.select().from(schema.episodes).where(eq(schema.episodes.id, episodeId))
  if (!ep) return notFound(c, '剧集不存在')

  const sbs = await db.select().from(schema.storyboards).where(eq(schema.storyboards.episodeId, episodeId))
  const storyboardIds = new Set(sbs.map(s => s.id))

  const epScenes = await db.select().from(schema.episodeScenes).where(eq(schema.episodeScenes.episodeId, episodeId))
  const sceneIds = new Set(epScenes.map(r => r.sceneId))
  // 兼容 scenes.episodeId 直挂的旧数据
  const directScenes = await db.select().from(schema.scenes).where(eq(schema.scenes.episodeId, episodeId))
  directScenes.forEach(s => sceneIds.add(s.id))

  const epChars = await db.select().from(schema.episodeCharacters).where(eq(schema.episodeCharacters.episodeId, episodeId))
  const characterIds = new Set(epChars.map(r => r.characterId))

  const dramaProps = await db.select().from(schema.props).where(eq(schema.props.dramaId, ep.dramaId))
  const propIds = new Set(dramaProps.map(p => p.id))

  const allTasks = await db.select().from(schema.sysTask).where(eq(schema.sysTask.dramaId, ep.dramaId))
  const tasks = allTasks
    .filter(t =>
      (t.storyboardId && storyboardIds.has(t.storyboardId)) ||
      (t.sceneId && sceneIds.has(t.sceneId)) ||
      (t.characterId && characterIds.has(t.characterId)) ||
      (t.propId && propIds.has(t.propId))
    )
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))

  const merges = (await db.select().from(schema.videoMerges)
    .where(and(eq(schema.videoMerges.episodeId, episodeId), isNull(schema.videoMerges.deletedAt))))
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
    .slice(0, 20)

  return success(c, {
    tasks: toSnakeCaseArray(tasks),
    merges: toSnakeCaseArray(merges),
  })
})

app.get('/:id/pipeline-status', async (c) => {
  const episodeId = Number(c.req.param('id'))
  const denied = await denyUnlessEpisodeOwner(c, episodeId)
  if (denied) return denied
  const [ep] = await db.select().from(schema.episodes).where(eq(schema.episodes.id, episodeId))
  if (!ep) return notFound(c, '剧集不存在')

  const chars = await db.select().from(schema.characters).where(eq(schema.characters.dramaId, ep.dramaId))
  const scenes = await db.select().from(schema.scenes).where(eq(schema.scenes.dramaId, ep.dramaId))
  const sbs = await db.select().from(schema.storyboards).where(eq(schema.storyboards.episodeId, episodeId))
  const merges = await db.select().from(schema.videoMerges).where(eq(schema.videoMerges.episodeId, episodeId))

  const sbsWithImage = sbs.filter(s => s.composedImage)
  const sbsWithVideo = sbs.filter(s => s.videoUrl)
  const latestMerge = merges[merges.length - 1]

  function stepStatus(done: boolean, partial?: boolean) {
    if (done) return 'done'
    if (partial) return 'partial'
    return 'pending'
  }

  return success(c, {
    episode_id: episodeId,
    steps: {
      script_rewrite: { status: ep.scriptContent ? 'done' : (ep.content ? 'ready' : 'pending') },
      extract_characters: { status: stepStatus(chars.length > 0), count: chars.length },
      extract_scenes: { status: stepStatus(scenes.length > 0), count: scenes.length },
      extract_storyboards: { status: stepStatus(sbs.length > 0), count: sbs.length },
      generate_images: { status: stepStatus(sbsWithImage.length === sbs.length && sbs.length > 0, sbsWithImage.length > 0), completed: sbsWithImage.length, total: sbs.length },
      generate_videos: { status: stepStatus(sbsWithVideo.length === sbs.length && sbs.length > 0, sbsWithVideo.length > 0), completed: sbsWithVideo.length, total: sbs.length },
      merge_episode: { status: latestMerge?.status === 'completed' ? 'done' : (latestMerge ? latestMerge.status : 'pending'), merged_url: latestMerge?.mergedUrl },
    },
  })
})

function parseSnapshotType(raw: unknown): SnapshotType | undefined {
  return raw === 'script' || raw === 'storyboards' ? raw : undefined
}

// GET /episodes/:id/snapshots?type=script|storyboards — 历史快照列表
app.get('/:id/snapshots', async (c) => {
  const episodeId = Number(c.req.param('id'))
  const denied = await denyUnlessEpisodeOwner(c, episodeId)
  if (denied) return denied
  return success(c, await listEpisodeSnapshots(episodeId, parseSnapshotType(c.req.query('type'))))
})

// GET /episodes/:id/snapshots/:snapshotId/content — 剧本快照全文预览
app.get('/:id/snapshots/:snapshotId/content', async (c) => {
  const episodeId = Number(c.req.param('id'))
  const denied = await denyUnlessEpisodeOwner(c, episodeId)
  if (denied) return denied
  const content = await getScriptSnapshotContent(episodeId, Number(c.req.param('snapshotId')))
  if (content == null) return notFound(c, '剧本快照不存在')
  return success(c, { content })
})

// POST /episodes/:id/snapshots — 手动保存当前状态（body: { type, label? }）
app.post('/:id/snapshots', async (c) => {
  const episodeId = Number(c.req.param('id'))
  const denied = await denyUnlessEpisodeOwner(c, episodeId)
  if (denied) return denied
  const body = await c.req.json().catch(() => ({}))
  const type = parseSnapshotType(body?.type) || 'script'
  const label = String(body?.label || '').trim().slice(0, 50) || '手动备份'
  const id = type === 'storyboards'
    ? await captureStoryboardsSnapshot(episodeId, label)
    : await captureScriptSnapshot(episodeId, label)
  if (!id) return badRequest(c, type === 'storyboards' ? '当前没有分镜可备份' : '当前剧本为空，无需备份')
  return success(c, { id, snapshot_type: type })
})

// POST /episodes/:id/snapshots/:snapshotId/restore — 回滚到指定快照（回滚前自动备份当前状态）
app.post('/:id/snapshots/:snapshotId/restore', async (c) => {
  const episodeId = Number(c.req.param('id'))
  const denied = await denyUnlessEpisodeOwner(c, episodeId)
  if (denied) return denied
  try {
    const res = await restoreEpisodeSnapshot(episodeId, Number(c.req.param('snapshotId')))
    return success(c, { restored: true, snapshot_type: res.snapshotType })
  } catch (err: any) {
    return badRequest(c, err.message || '回滚失败')
  }
})

export default app
