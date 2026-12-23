import { Hono } from 'hono'
import type { AuthVariables } from '../middleware/auth.js'
import { denyUnlessEpisodeOwner, denyUnlessStoryboardOwner } from '../services/access.js'
import { and, asc, desc, eq, gt, lt } from 'drizzle-orm'
import { db, getInsertId, schema } from '../db/index.js'
import { success, created, now, badRequest } from '../utils/response.js'
import { toSnakeCase } from '../utils/transform.js'
import { logTaskPayload, logTaskStart, logTaskSuccess } from '../utils/task-logger.js'
import { extractVideoLastFrame } from '../utils/video-poster.js'
import {
  getStoryboardCharacterIds,
  getStoryboardCharacterVariantMap,
  syncStoryboardCharacterVariants,
  syncStoryboardCharacters,
} from '../services/storyboard-bindings.js'

const app = new Hono<{ Variables: AuthVariables }>()

async function syncStoryboardProps(storyboardId: number, propIds: number[]) {
  await db.delete(schema.storyboardProps)
    .where(eq(schema.storyboardProps.storyboardId, storyboardId))

  const uniqueIds = [...new Set((propIds || []).filter(Boolean))]
  if (!uniqueIds.length) return

  for (const propId of uniqueIds) {
    await db.insert(schema.storyboardProps).values({
      storyboardId,
      propId,
    })
  }
}

async function getStoryboardPropIds(storyboardId: number) {
  const links = await db.select().from(schema.storyboardProps)
    .where(eq(schema.storyboardProps.storyboardId, storyboardId))
  return links.map(link => link.propId)
}

async function validateStoryboardBindings(episodeId: number, sceneId: number | null | undefined, characterIds: number[] | undefined, propIds?: number[] | undefined) {
  const sceneLinks = await db.select().from(schema.episodeScenes)
    .where(eq(schema.episodeScenes.episodeId, episodeId))
  const episodeSceneIds = new Set(sceneLinks.map(link => link.sceneId))
  const characterLinks = await db.select().from(schema.episodeCharacters)
    .where(eq(schema.episodeCharacters.episodeId, episodeId))
  const episodeCharacterIds = new Set(characterLinks.map(link => link.characterId))
  const propLinks = await db.select().from(schema.episodeProps)
    .where(eq(schema.episodeProps.episodeId, episodeId))
  const episodePropIds = new Set(propLinks.map(link => link.propId))

  if (sceneId != null && !episodeSceneIds.has(sceneId)) {
    throw new Error('scene_id 必须来自当前集已关联场景')
  }

  const invalidCharacterIds = (characterIds || []).filter(id => !episodeCharacterIds.has(id))
  if (invalidCharacterIds.length) {
    throw new Error('character_ids 必须来自当前集已关联角色')
  }

  const invalidPropIds = (propIds || []).filter(id => !episodePropIds.has(id))
  if (invalidPropIds.length) {
    throw new Error('prop_ids 必须来自当前集已关联道具')
  }
}

// POST /storyboards
app.post('/', async (c) => {
  const body = await c.req.json()
  const deniedEp = await denyUnlessEpisodeOwner(c, Number(body.episode_id))
  if (deniedEp) return deniedEp
  const ts = now()
  logTaskStart('StoryboardAPI', 'create', {
    episodeId: body.episode_id,
    shotNumber: body.storyboard_number || 1,
    sceneId: body.scene_id,
    characterIds: body.character_ids,
  })
  logTaskPayload('StoryboardAPI', 'create body', body)
  await validateStoryboardBindings(body.episode_id, body.scene_id, body.character_ids, body.prop_ids)
  const res = await db.insert(schema.storyboards).values({
    episodeId: body.episode_id,
    storyboardNumber: body.storyboard_number || 1,
    title: body.title,
    description: body.description,
    sceneId: body.scene_id,
    duration: body.duration || 10,
    createdAt: ts,
    updatedAt: ts,
  })
  const newId = getInsertId(res)
  await syncStoryboardCharacters(newId, body.character_ids || [], body.character_variant_map)
  await syncStoryboardProps(newId, body.prop_ids || [])
  const [result] = await db.select().from(schema.storyboards)
    .where(eq(schema.storyboards.id, newId))
  logTaskSuccess('StoryboardAPI', 'create', {
    storyboardId: result.id,
    episodeId: result.episodeId,
    shotNumber: result.storyboardNumber,
  })
  return created(c, {
    ...toSnakeCase(result),
    character_ids: await getStoryboardCharacterIds(result.id),
    character_variant_map: await getStoryboardCharacterVariantMap(result.id),
    prop_ids: await getStoryboardPropIds(result.id),
  })
})

// PUT /storyboards/:id
app.put('/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const denied = await denyUnlessStoryboardOwner(c, id)
  if (denied) return denied
  const body = await c.req.json()
  const [storyboard] = await db.select().from(schema.storyboards).where(eq(schema.storyboards.id, id))
  if (!storyboard) return badRequest(c, '镜头不存在')
  logTaskStart('StoryboardAPI', 'update', {
    storyboardId: id,
    episodeId: storyboard.episodeId,
    fields: Object.keys(body),
  })
  logTaskPayload('StoryboardAPI', 'update body', body)

  const fieldMap: Record<string, string> = {
    title: 'title', description: 'description', shot_type: 'shotType',
    angle: 'angle', movement: 'movement', duration: 'duration',
    video_prompt: 'videoPrompt',
    image_prompt: 'imagePrompt', scene_id: 'sceneId', location: 'location',
    time: 'time', atmosphere: 'atmosphere', result: 'result',
    bgm_prompt: 'bgmPrompt', sound_effect: 'soundEffect',
    video_url: 'videoUrl',
    first_frame_image: 'firstFrameImage',
    last_frame_image: 'lastFrameImage',
  }

  const updates: Record<string, any> = { updatedAt: now() }
  for (const [snakeKey, camelKey] of Object.entries(fieldMap)) {
    if (snakeKey in body) updates[camelKey] = body[snakeKey]
  }

  await validateStoryboardBindings(
    storyboard.episodeId,
    'scene_id' in body ? body.scene_id : storyboard.sceneId,
    'character_ids' in body ? body.character_ids : await getStoryboardCharacterIds(id),
    'prop_ids' in body ? body.prop_ids : await getStoryboardPropIds(id),
  )

  await db.update(schema.storyboards).set(updates).where(eq(schema.storyboards.id, id))
  if ('character_ids' in body) {
    await syncStoryboardCharacters(id, body.character_ids || [], body.character_variant_map)
  } else if ('character_variant_map' in body) {
    await syncStoryboardCharacterVariants(id, body.character_variant_map)
  }
  if ('prop_ids' in body) await syncStoryboardProps(id, body.prop_ids || [])
  logTaskSuccess('StoryboardAPI', 'update', {
    storyboardId: id,
    updatedFields: Object.keys(updates),
    characterIds: body.character_ids,
    propIds: body.prop_ids,
  })
  return success(c)
})

// POST /storyboards/:id/relay-from-prev — 首尾帧接力：提取上一镜尾帧设为本镜首帧
app.post('/:id/relay-from-prev', async (c) => {
  const id = Number(c.req.param('id'))
  const denied = await denyUnlessStoryboardOwner(c, id)
  if (denied) return denied

  const [current] = await db.select().from(schema.storyboards).where(eq(schema.storyboards.id, id))
  if (!current) return badRequest(c, '镜头不存在')

  const [prev] = await db.select().from(schema.storyboards)
    .where(and(
      eq(schema.storyboards.episodeId, current.episodeId),
      lt(schema.storyboards.storyboardNumber, current.storyboardNumber),
    ))
    .orderBy(desc(schema.storyboards.storyboardNumber))
    .limit(1)

  if (!prev) return badRequest(c, '当前已是第 1 镜，没有可接力的上一镜')

  let frameUrl = ''
  let source: 'video_last_frame' | 'last_frame_image' = 'video_last_frame'
  if (prev.videoUrl) {
    try {
      frameUrl = await extractVideoLastFrame(prev.videoUrl, `relay_s${prev.id}_to_s${current.id}`)
    } catch (err: any) {
      return badRequest(c, err?.message || '提取上一镜尾帧失败')
    }
  } else if (prev.lastFrameImage) {
    frameUrl = prev.lastFrameImage
    source = 'last_frame_image'
  } else {
    return badRequest(c, `上一镜（分镜 #${prev.storyboardNumber}）尚未生成视频或设置尾帧，无法接力`)
  }

  await db.update(schema.storyboards)
    .set({ firstFrameImage: frameUrl, updatedAt: now() })
    .where(eq(schema.storyboards.id, current.id))

  logTaskSuccess('StoryboardAPI', 'relay-from-prev', {
    fromStoryboardId: prev.id,
    toStoryboardId: current.id,
    frameUrl,
    source,
  })
  return success(c, {
    first_frame_image: frameUrl,
    from_storyboard_id: prev.id,
    from_storyboard_number: prev.storyboardNumber,
    source,
  })
})

// POST /storyboards/:id/extract-last-frame — 提取当前镜尾帧（可选自动设为下一镜首帧）
app.post('/:id/extract-last-frame', async (c) => {
  const id = Number(c.req.param('id'))
  const denied = await denyUnlessStoryboardOwner(c, id)
  if (denied) return denied

  const body = await c.req.json().catch(() => ({}))
  const [current] = await db.select().from(schema.storyboards).where(eq(schema.storyboards.id, id))
  if (!current) return badRequest(c, '镜头不存在')
  if (!current.videoUrl) return badRequest(c, '当前分镜尚未生成视频，无法提取尾帧')

  let frameUrl = ''
  try {
    frameUrl = await extractVideoLastFrame(current.videoUrl, `lastframe_s${current.id}`)
  } catch (err: any) {
    return badRequest(c, err?.message || '提取尾帧失败')
  }

  let targetStoryboardId: number | null = null
  let targetStoryboardNumber: number | null = null
  if (body.apply_to_next !== false) {
    const [next] = await db.select().from(schema.storyboards)
      .where(and(
        eq(schema.storyboards.episodeId, current.episodeId),
        gt(schema.storyboards.storyboardNumber, current.storyboardNumber),
      ))
      .orderBy(asc(schema.storyboards.storyboardNumber))
      .limit(1)
    if (next) {
      await db.update(schema.storyboards)
        .set({ firstFrameImage: frameUrl, updatedAt: now() })
        .where(eq(schema.storyboards.id, next.id))
      targetStoryboardId = next.id
      targetStoryboardNumber = next.storyboardNumber
    }
  }

  return success(c, {
    frame_url: frameUrl,
    target_storyboard_id: targetStoryboardId,
    target_storyboard_number: targetStoryboardNumber,
  })
})

// DELETE /storyboards/:id
app.delete('/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const denied = await denyUnlessStoryboardOwner(c, id)
  if (denied) return denied
  logTaskStart('StoryboardAPI', 'delete', { storyboardId: id })
  await db.delete(schema.storyboardCharacters).where(eq(schema.storyboardCharacters.storyboardId, id))
  await db.delete(schema.storyboardProps).where(eq(schema.storyboardProps.storyboardId, id))
  await db.delete(schema.storyboards).where(eq(schema.storyboards.id, id))
  logTaskSuccess('StoryboardAPI', 'delete', { storyboardId: id })
  return success(c)
})

export default app
