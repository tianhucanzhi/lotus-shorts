/**
 * 剧本与分镜自动历史快照（防 AI 改写或重拆整集误覆盖人工精修成果）
 * 每集每类型保留最近 MAX_SNAPSHOTS_PER_TYPE 份
 */
import { and, desc, eq, inArray } from 'drizzle-orm'
import { db, getInsertId, schema } from '../db/index.js'
import { now } from '../utils/response.js'

export type SnapshotType = 'script' | 'storyboards'

const MAX_SNAPSHOTS_PER_TYPE = 10

interface StoryboardSnapshotItem {
  originalId?: number
  storyboardNumber: number
  sceneId: number | null
  title: string | null
  location: string | null
  time: string | null
  shotType: string | null
  angle: string | null
  movement: string | null
  result: string | null
  atmosphere: string | null
  imagePrompt: string | null
  videoPrompt: string | null
  bgmPrompt: string | null
  soundEffect: string | null
  description: string | null
  duration: number | null
  composedImage: string | null
  firstFrameImage: string | null
  lastFrameImage: string | null
  referenceImages: string | null
  videoUrl: string | null
  subtitleUrl: string | null
  composedVideoUrl: string | null
  status: string | null
  characterIds: number[]
  characterVariants?: Record<string, number>
  propIds: number[]
}

async function pruneOldSnapshots(episodeId: number, snapshotType: SnapshotType) {
  const rows = await db.select({ id: schema.episodeSnapshots.id })
    .from(schema.episodeSnapshots)
    .where(and(
      eq(schema.episodeSnapshots.episodeId, episodeId),
      eq(schema.episodeSnapshots.snapshotType, snapshotType),
    ))
    .orderBy(desc(schema.episodeSnapshots.id))
  if (rows.length <= MAX_SNAPSHOTS_PER_TYPE) return
  const staleIds = rows.slice(MAX_SNAPSHOTS_PER_TYPE).map(r => r.id)
  await db.delete(schema.episodeSnapshots).where(inArray(schema.episodeSnapshots.id, staleIds))
}

async function latestSnapshot(episodeId: number, snapshotType: SnapshotType) {
  const [row] = await db.select().from(schema.episodeSnapshots)
    .where(and(
      eq(schema.episodeSnapshots.episodeId, episodeId),
      eq(schema.episodeSnapshots.snapshotType, snapshotType),
    ))
    .orderBy(desc(schema.episodeSnapshots.id))
    .limit(1)
  return row || null
}

/** 覆盖剧本前保存当前非空剧本（与最近一份完全相同则跳过） */
export async function captureScriptSnapshot(episodeId: number, label = '覆盖前自动备份'): Promise<number | null> {
  const [ep] = await db.select().from(schema.episodes).where(eq(schema.episodes.id, episodeId))
  if (!ep) return null
  if (!(ep.scriptContent || '').trim()) return null

  const latest = await latestSnapshot(episodeId, 'script')
  if (latest) {
    try {
      if (JSON.parse(latest.payload)?.scriptContent === ep.scriptContent) return latest.id
    } catch {}
  }

  const res = await db.insert(schema.episodeSnapshots).values({
    dramaId: ep.dramaId,
    episodeId,
    snapshotType: 'script',
    label,
    payload: JSON.stringify({ scriptContent: ep.scriptContent }),
    createdAt: now(),
  })
  const id = getInsertId(res)
  await pruneOldSnapshots(episodeId, 'script')
  return id
}

/** 清空/重拆整集分镜前保存完整分镜（含已生成的图片/视频与角色、道具绑定） */
export async function captureStoryboardsSnapshot(episodeId: number, label = '重拆前自动备份'): Promise<number | null> {
  const [ep] = await db.select().from(schema.episodes).where(eq(schema.episodes.id, episodeId))
  if (!ep) return null

  const sbs = (await db.select().from(schema.storyboards)
    .where(eq(schema.storyboards.episodeId, episodeId))
    .orderBy(schema.storyboards.storyboardNumber))
    .filter(sb => !sb.deletedAt)
  if (!sbs.length) return null

  const sbIds = sbs.map(sb => sb.id)
  const charLinks = await db.select().from(schema.storyboardCharacters)
    .where(inArray(schema.storyboardCharacters.storyboardId, sbIds))
  const propLinks = await db.select().from(schema.storyboardProps)
    .where(inArray(schema.storyboardProps.storyboardId, sbIds))

  const items: StoryboardSnapshotItem[] = sbs.map((sb) => {
    const chars = charLinks.filter(l => l.storyboardId === sb.id)
    const characterVariants: Record<string, number> = {}
    for (const link of chars) {
      if (link.variantId != null) characterVariants[String(link.characterId)] = link.variantId
    }
    return {
      originalId: sb.id,
      storyboardNumber: sb.storyboardNumber,
      sceneId: sb.sceneId,
      title: sb.title,
      location: sb.location,
      time: sb.time,
      shotType: sb.shotType,
      angle: sb.angle,
      movement: sb.movement,
      result: sb.result,
      atmosphere: sb.atmosphere,
      imagePrompt: sb.imagePrompt,
      videoPrompt: sb.videoPrompt,
      bgmPrompt: sb.bgmPrompt,
      soundEffect: sb.soundEffect,
      description: sb.description,
      duration: sb.duration,
      composedImage: sb.composedImage,
      firstFrameImage: sb.firstFrameImage,
      lastFrameImage: sb.lastFrameImage,
      referenceImages: sb.referenceImages,
      videoUrl: sb.videoUrl,
      subtitleUrl: sb.subtitleUrl,
      composedVideoUrl: sb.composedVideoUrl,
      status: sb.status,
      characterIds: chars.map(l => l.characterId),
      characterVariants,
      propIds: propLinks.filter(l => l.storyboardId === sb.id).map(l => l.propId),
    }
  })

  const payload = JSON.stringify({ storyboards: items })
  const latest = await latestSnapshot(episodeId, 'storyboards')
  if (latest?.payload === payload) return latest.id

  const res = await db.insert(schema.episodeSnapshots).values({
    dramaId: ep.dramaId,
    episodeId,
    snapshotType: 'storyboards',
    label,
    payload,
    createdAt: now(),
  })
  const id = getInsertId(res)
  await pruneOldSnapshots(episodeId, 'storyboards')
  return id
}

export async function listEpisodeSnapshots(episodeId: number, type?: SnapshotType) {
  const cond = type
    ? and(eq(schema.episodeSnapshots.episodeId, episodeId), eq(schema.episodeSnapshots.snapshotType, type))
    : eq(schema.episodeSnapshots.episodeId, episodeId)
  const rows = await db.select().from(schema.episodeSnapshots)
    .where(cond)
    .orderBy(desc(schema.episodeSnapshots.id))

  return rows.map((row) => {
    let summary = ''
    let count = 0
    let videoCount = 0
    try {
      const parsed = JSON.parse(row.payload)
      if (row.snapshotType === 'script') {
        const text = String(parsed?.scriptContent || '')
        count = text.replace(/\s/g, '').length
        summary = text.slice(0, 120).replace(/\s+/g, ' ')
      } else if (Array.isArray(parsed?.storyboards)) {
        count = parsed.storyboards.length
        videoCount = parsed.storyboards.filter((s: any) => !!(s?.videoUrl || s?.video_url)).length
        summary = parsed.storyboards
          .slice(0, 3)
          .map((s: any) => `#${s.storyboardNumber} ${(s.description || s.videoPrompt || '').slice(0, 28)}`)
          .join(' | ')
      }
    } catch {}
    return {
      id: row.id,
      episode_id: row.episodeId,
      snapshot_type: row.snapshotType,
      label: row.label || '',
      count,
      video_count: videoCount,
      summary,
      created_at: row.createdAt,
    }
  })
}

/** 读取剧本快照全文（预览用） */
export async function getScriptSnapshotContent(episodeId: number, snapshotId: number): Promise<string | null> {
  const [snap] = await db.select().from(schema.episodeSnapshots)
    .where(and(eq(schema.episodeSnapshots.id, snapshotId), eq(schema.episodeSnapshots.episodeId, episodeId)))
  if (!snap || snap.snapshotType !== 'script') return null
  try { return String(JSON.parse(snap.payload)?.scriptContent || '') } catch { return null }
}

export async function restoreEpisodeSnapshot(episodeId: number, snapshotId: number): Promise<{ snapshotType: SnapshotType }> {
  const [snap] = await db.select().from(schema.episodeSnapshots)
    .where(and(eq(schema.episodeSnapshots.id, snapshotId), eq(schema.episodeSnapshots.episodeId, episodeId)))
  if (!snap) throw new Error('历史快照不存在')
  const parsed = JSON.parse(snap.payload)
  const ts = now()

  if (snap.snapshotType === 'script') {
    await captureScriptSnapshot(episodeId, '回滚前自动备份')
    await db.update(schema.episodes)
      .set({ scriptContent: String(parsed?.scriptContent || ''), updatedAt: ts })
      .where(eq(schema.episodes.id, episodeId))
    return { snapshotType: 'script' }
  }

  if (snap.snapshotType === 'storyboards') {
    const items: (StoryboardSnapshotItem & { originalId?: number })[] = Array.isArray(parsed?.storyboards) ? parsed.storyboards : []
    const currentSbs = (await db.select({
      id: schema.storyboards.id,
      storyboardNumber: schema.storyboards.storyboardNumber,
      videoUrl: schema.storyboards.videoUrl,
      deletedAt: schema.storyboards.deletedAt,
    }).from(schema.storyboards).where(eq(schema.storyboards.episodeId, episodeId)))
      .filter(s => !s.deletedAt)
    const currentVideoCount = currentSbs.filter(s => !!s.videoUrl).length
    const backupLabel = currentVideoCount > 0
      ? `回滚前现场（含 ${currentVideoCount} 个视频）`
      : '回滚前现场（无视频）'
    await captureStoryboardsSnapshot(episodeId, backupLabel)

    db.transaction((tx) => {
      const existing = tx.select({
        id: schema.storyboards.id,
        storyboardNumber: schema.storyboards.storyboardNumber,
      })
        .from(schema.storyboards)
        .where(eq(schema.storyboards.episodeId, episodeId))
        .all()
      const oldIdByShotNum = new Map<number, number>()
      for (const row of existing) {
        oldIdByShotNum.set(row.storyboardNumber, row.id)
        tx.delete(schema.storyboardCharacters).where(eq(schema.storyboardCharacters.storyboardId, row.id)).run()
        tx.delete(schema.storyboardProps).where(eq(schema.storyboardProps.storyboardId, row.id)).run()
      }
      tx.delete(schema.storyboards).where(eq(schema.storyboards.episodeId, episodeId)).run()

      let totalDuration = 0
      for (const item of items) {
        const res = tx.insert(schema.storyboards).values({
          episodeId,
          storyboardNumber: item.storyboardNumber,
          sceneId: item.sceneId,
          title: item.title,
          location: item.location,
          time: item.time,
          shotType: item.shotType,
          angle: item.angle,
          movement: item.movement,
          result: item.result,
          atmosphere: item.atmosphere,
          imagePrompt: item.imagePrompt,
          videoPrompt: item.videoPrompt,
          bgmPrompt: item.bgmPrompt,
          soundEffect: item.soundEffect,
          description: item.description,
          duration: item.duration ?? 10,
          composedImage: item.composedImage,
          firstFrameImage: item.firstFrameImage,
          lastFrameImage: item.lastFrameImage,
          referenceImages: item.referenceImages,
          videoUrl: item.videoUrl,
          subtitleUrl: item.subtitleUrl,
          composedVideoUrl: item.composedVideoUrl,
          status: item.status || 'pending',
          createdAt: ts,
          updatedAt: ts,
        }).run()
        totalDuration += item.duration ?? 10
        const newId = getInsertId(res)
        // 同步迁移 sys_task.storyboard_id，防止回滚后 V1/V2/V3 历史视频抽卡与关键帧候选池断链
        const legacyIds = new Set<number>()
        if (item.originalId) legacyIds.add(Number(item.originalId))
        const prevSameNumId = oldIdByShotNum.get(item.storyboardNumber)
        if (prevSameNumId) legacyIds.add(prevSameNumId)
        for (const oldId of legacyIds) {
          if (oldId && oldId !== newId) {
            tx.update(schema.sysTask)
              .set({ storyboardId: newId })
              .where(eq(schema.sysTask.storyboardId, oldId))
              .run()
          }
        }
        for (const cid of item.characterIds || []) {
          const variantId = item.characterVariants?.[String(cid)] ?? null
          tx.insert(schema.storyboardCharacters).values({ storyboardId: newId, characterId: cid, variantId }).run()
        }
        for (const pid of item.propIds || []) {
          tx.insert(schema.storyboardProps).values({ storyboardId: newId, propId: pid }).run()
        }
      }
      tx.update(schema.episodes)
        .set({ duration: Math.ceil(totalDuration / 60), updatedAt: ts })
        .where(eq(schema.episodes.id, episodeId))
        .run()
    })
    return { snapshotType: 'storyboards' }
  }

  throw new Error(`未知快照类型：${snap.snapshotType}`)
}
