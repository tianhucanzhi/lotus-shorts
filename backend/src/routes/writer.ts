/**
 * AI 编剧室（Writers' Room）路由 — /api/v1/writer
 * 覆盖：故事圣经、分集节拍板、SSE 流式编剧、划词精修、剧本医生诊断、拉片模板库、一键同步资产与剧集、标准剧本导出
 */
import { Hono } from 'hono'
import { streamSSE } from 'hono/streaming'
import { and, asc, desc, eq, isNull, or } from 'drizzle-orm'
import type { AuthVariables } from '../middleware/auth.js'
import { db, getInsertId, schema } from '../db/index.js'
import { currentUserId, denyUnlessDramaOwner } from '../services/access.js'
import { captureScriptSnapshot } from '../services/snapshots.js'
import { badRequest, notFound, now, serverError, success } from '../utils/response.js'
import { logTaskError, logTaskStart, logTaskSuccess } from '../utils/task-logger.js'
import {
  buildEpisodeScriptStreamPrompt,
  buildSelectionRefinePrompt,
  createWriterTextStream,
  deconstructScriptTemplate,
  diagnoseEpisodeScript,
  extractEpisodeMetadataFromScript,
  formatAiErrorMessage,
  generateEpisodeBeats,
  generateStoryBible,
  sanitizeScriptBannedWords,
  suggestProjectTitles,
  suggestStoryIdeas,
  type BibleCharacter,
  type BibleForeshadowing,
  type BibleProp,
  type BibleScene,
  type StoryBiblePayload,
} from '../services/writer-ai.js'
import {
  buildDocxExport,
  buildMarkdownExport,
  buildPrintableHtmlExport,
} from '../services/writer-export.js'
import { matchVoicePresetForCharacter } from '../services/voice-presets.js'

const app = new Hono<{ Variables: AuthVariables }>()

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function serializeBibleRow(row: typeof schema.dramaStoryBibles.$inferSelect | undefined) {
  if (!row) return null
  return {
    id: row.id,
    dramaId: row.dramaId,
    sourceMode: row.sourceMode,
    sourceText: row.sourceText || '',
    logline: row.logline || '',
    genreTrack: row.genreTrack || '',
    targetAudience: row.targetAudience || '',
    episodeCount: row.episodeCount,
    episodeDuration: row.episodeDuration,
    paywallEpisode: row.paywallEpisode ?? 10,
    worldview: row.worldview || '',
    characters: safeParseJson<BibleCharacter[]>(row.charactersJson, []),
    scenes: safeParseJson<BibleScene[]>(row.scenesJson, []),
    props: safeParseJson<BibleProp[]>(row.propsJson, []),
    foreshadowing: safeParseJson<BibleForeshadowing[]>(row.foreshadowingJson, []),
    structureTemplate: row.structureTemplate || '',
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function serializeBeatRow(row: typeof schema.dramaEpisodeBeats.$inferSelect) {
  return {
    id: row.id,
    dramaId: row.dramaId,
    episodeNumber: row.episodeNumber,
    episodeId: row.episodeId,
    title: row.title,
    hook: row.hook || '',
    conflict: row.conflict || '',
    twist: row.twist || '',
    cliffhanger: row.cliffhanger || '',
    summary: row.summary || '',
    emotionScore: row.emotionScore,
    isPaywall: Boolean(row.isPaywall),
    draftScript: row.draftScript || '',
    diagnosis: safeParseJson(row.diagnosisJson, null),
    status: row.status,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

async function upsertStoryBible(dramaId: number, payload: StoryBiblePayload) {
  const ts = now()
  const [existing] = await db.select().from(schema.dramaStoryBibles)
    .where(eq(schema.dramaStoryBibles.dramaId, dramaId))

  const values = {
    sourceMode: payload.sourceMode || existing?.sourceMode || 'idea',
    sourceText: payload.sourceText !== undefined ? payload.sourceText : (existing?.sourceText ?? ''),
    logline: payload.logline !== undefined ? payload.logline : (existing?.logline ?? ''),
    genreTrack: payload.genreTrack !== undefined ? payload.genreTrack : (existing?.genreTrack ?? ''),
    targetAudience: payload.targetAudience !== undefined ? payload.targetAudience : (existing?.targetAudience ?? ''),
    episodeCount: Number(payload.episodeCount) || existing?.episodeCount || 10,
    episodeDuration: Number(payload.episodeDuration) || existing?.episodeDuration || 90,
    paywallEpisode: payload.paywallEpisode !== undefined ? Number(payload.paywallEpisode) : (existing?.paywallEpisode ?? 10),
    worldview: payload.worldview !== undefined ? payload.worldview : (existing?.worldview ?? ''),
    charactersJson: payload.characters !== undefined ? JSON.stringify(payload.characters) : (existing?.charactersJson ?? '[]'),
    scenesJson: payload.scenes !== undefined ? JSON.stringify(payload.scenes) : (existing?.scenesJson ?? '[]'),
    propsJson: payload.props !== undefined ? JSON.stringify(payload.props) : (existing?.propsJson ?? '[]'),
    foreshadowingJson: payload.foreshadowing !== undefined ? JSON.stringify(payload.foreshadowing) : (existing?.foreshadowingJson ?? '[]'),
    structureTemplate: payload.structureTemplate !== undefined ? payload.structureTemplate : (existing?.structureTemplate ?? ''),
    updatedAt: ts,
  }

  if (existing) {
    await db.update(schema.dramaStoryBibles)
      .set(values)
      .where(eq(schema.dramaStoryBibles.id, existing.id))
  } else {
    await db.insert(schema.dramaStoryBibles).values({
      dramaId,
      ...values,
      createdAt: ts,
    })
  }

  const [saved] = await db.select().from(schema.dramaStoryBibles)
    .where(eq(schema.dramaStoryBibles.dramaId, dramaId))
  return serializeBibleRow(saved)
}

function normalizeName(s: string) {
  return String(s || '').replace(/[（(][^）)]*[）)]/g, '').trim().toLowerCase()
}

// ============================================================
// 新建项目：AI 帮起剧名（无需 dramaId）
// ============================================================

app.post('/suggest-titles', async (c) => {
  const body = await c.req.json().catch(() => ({}))
  try {
    const items = await suggestProjectTitles({
      description: body.description ? String(body.description) : undefined,
      style: body.style ? String(body.style) : undefined,
      styleDesc: body.styleDesc ? String(body.styleDesc) : undefined,
      hint: body.hint ? String(body.hint) : undefined,
      excludeTitles: Array.isArray(body.excludeTitles) ? body.excludeTitles.map(String) : undefined,
      count: body.count ? Number(body.count) : 6,
    }, {
      model: body.model,
      configId: body.configId ? Number(body.configId) : undefined,
      userId: currentUserId(c),
    })
    return success(c, { items })
  } catch (err: any) {
    return serverError(c, formatAiErrorMessage(err, 'AI 起名失败'))
  }
})

// ============================================================
// 爆款拉片模板库（全局内置 + 用户自定义）
// ============================================================

app.get('/templates', async (c) => {
  const userId = currentUserId(c)
  const rows = await db.select().from(schema.scriptTemplates)
    .where(userId ? or(isNull(schema.scriptTemplates.userId), eq(schema.scriptTemplates.userId, userId)) : isNull(schema.scriptTemplates.userId))
    .orderBy(asc(schema.scriptTemplates.id))

  return success(c, rows.map(r => ({
    id: r.id,
    isBuiltin: r.userId == null,
    name: r.name,
    genreTrack: r.genreTrack,
    description: r.description || '',
    structure: safeParseJson(r.structureJson, {}),
    sourceExcerpt: r.sourceExcerpt || '',
    createdAt: r.createdAt,
  })))
})

app.post('/templates/deconstruct', async (c) => {
  const body = await c.req.json()
  const sourceText = String(body.sourceText || '').trim()
  if (sourceText.length < 30) return badRequest(c, '请提供至少 30 字的参考剧本或故事片段')

  try {
    const result = await deconstructScriptTemplate({
      sourceText,
      name: body.name,
      genreTrack: body.genreTrack,
    }, {
      model: body.model,
      configId: body.configId ? Number(body.configId) : undefined,
      userId: currentUserId(c),
    })

    if (body.save !== false) {
      const ts = now()
      const res = await db.insert(schema.scriptTemplates).values({
        userId: currentUserId(c),
        name: result.name,
        genreTrack: result.genreTrack,
        description: result.description,
        structureJson: JSON.stringify(result.structure),
        sourceExcerpt: sourceText.slice(0, 500),
        createdAt: ts,
        updatedAt: ts,
      })
      return success(c, { id: getInsertId(res), isBuiltin: false, ...result })
    }
    return success(c, result)
  } catch (err: any) {
    return serverError(c, formatAiErrorMessage(err, '拉片拆解失败'))
  }
})

app.delete('/templates/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const [tpl] = await db.select().from(schema.scriptTemplates).where(eq(schema.scriptTemplates.id, id))
  if (!tpl) return notFound(c, '模板不存在')
  if (tpl.userId == null) return badRequest(c, '内置精品模板不可删除')
  const userId = currentUserId(c)
  if (userId && tpl.userId !== userId && c.get('role') !== 'admin') {
    return badRequest(c, '无权删除他人模板')
  }
  await db.delete(schema.scriptTemplates).where(eq(schema.scriptTemplates.id, id))
  return success(c, { deleted: true })
})

// ============================================================
// 工作区数据 & 基础 CRUD
// ============================================================

app.get('/:dramaId/workspace', async (c) => {
  const dramaId = Number(c.req.param('dramaId'))
  const denied = await denyUnlessDramaOwner(c, dramaId)
  if (denied) return denied

  const [bibleRow] = await db.select().from(schema.dramaStoryBibles)
    .where(eq(schema.dramaStoryBibles.dramaId, dramaId))
  const beatRows = await db.select().from(schema.dramaEpisodeBeats)
    .where(eq(schema.dramaEpisodeBeats.dramaId, dramaId))
    .orderBy(asc(schema.dramaEpisodeBeats.sortOrder), asc(schema.dramaEpisodeBeats.episodeNumber))

  const epRows = (await db.select().from(schema.episodes)
    .where(eq(schema.episodes.dramaId, dramaId))
    .orderBy(asc(schema.episodes.episodeNumber)))
    .filter(e => !e.deletedAt)

  const charCount = (await db.select({ id: schema.characters.id }).from(schema.characters)
    .where(and(eq(schema.characters.dramaId, dramaId), isNull(schema.characters.deletedAt)))).length
  const sceneCount = (await db.select({ id: schema.scenes.id }).from(schema.scenes)
    .where(and(eq(schema.scenes.dramaId, dramaId), isNull(schema.scenes.deletedAt)))).length
  const propCount = (await db.select({ id: schema.props.id }).from(schema.props)
    .where(and(eq(schema.props.dramaId, dramaId), isNull(schema.props.deletedAt)))).length

  return success(c, {
    bible: serializeBibleRow(bibleRow),
    beats: beatRows.map(serializeBeatRow),
    episodes: epRows.map(e => ({
      id: e.id,
      episodeNumber: e.episodeNumber,
      title: e.title,
      hasScript: Boolean((e.scriptContent || '').trim()),
      scriptContent: e.scriptContent || '',
      updatedAt: e.updatedAt,
    })),
    assetCounts: { characters: charCount, scenes: sceneCount, props: propCount },
  })
})

app.put('/:dramaId/bible', async (c) => {
  const dramaId = Number(c.req.param('dramaId'))
  const denied = await denyUnlessDramaOwner(c, dramaId)
  if (denied) return denied

  const body = await c.req.json()
  const saved = await upsertStoryBible(dramaId, body)
  return success(c, saved)
})

app.post('/:dramaId/beats', async (c) => {
  const dramaId = Number(c.req.param('dramaId'))
  const denied = await denyUnlessDramaOwner(c, dramaId)
  if (denied) return denied

  const body = await c.req.json()
  const existing = await db.select().from(schema.dramaEpisodeBeats)
    .where(eq(schema.dramaEpisodeBeats.dramaId, dramaId))
  const nextNum = Number(body.episodeNumber) || (existing.reduce((m, r) => Math.max(m, r.episodeNumber), 0) + 1)
  const ts = now()

  const res = await db.insert(schema.dramaEpisodeBeats).values({
    dramaId,
    episodeNumber: nextNum,
    title: String(body.title || `第 ${nextNum} 集`).trim(),
    hook: String(body.hook || ''),
    conflict: String(body.conflict || ''),
    twist: String(body.twist || ''),
    cliffhanger: String(body.cliffhanger || ''),
    summary: String(body.summary || ''),
    emotionScore: Number(body.emotionScore) || 68,
    isPaywall: Boolean(body.isPaywall),
    draftScript: String(body.draftScript || ''),
    status: body.draftScript ? 'drafting' : 'outline',
    sortOrder: nextNum,
    createdAt: ts,
    updatedAt: ts,
  })
  const id = getInsertId(res)
  const [row] = await db.select().from(schema.dramaEpisodeBeats).where(eq(schema.dramaEpisodeBeats.id, id))
  return success(c, serializeBeatRow(row))
})

app.put('/:dramaId/beats/:beatId', async (c) => {
  const dramaId = Number(c.req.param('dramaId'))
  const beatId = Number(c.req.param('beatId'))
  const denied = await denyUnlessDramaOwner(c, dramaId)
  if (denied) return denied

  const [existing] = await db.select().from(schema.dramaEpisodeBeats)
    .where(and(eq(schema.dramaEpisodeBeats.id, beatId), eq(schema.dramaEpisodeBeats.dramaId, dramaId)))
  if (!existing) return notFound(c, '分集节拍不存在')

  const body = await c.req.json()
  const updateData: Record<string, any> = { updatedAt: now() }
  if (body.title !== undefined) updateData.title = String(body.title).trim()
  if (body.hook !== undefined) updateData.hook = String(body.hook)
  if (body.conflict !== undefined) updateData.conflict = String(body.conflict)
  if (body.twist !== undefined) updateData.twist = String(body.twist)
  if (body.cliffhanger !== undefined) updateData.cliffhanger = String(body.cliffhanger)
  if (body.summary !== undefined) updateData.summary = String(body.summary)
  if (body.emotionScore !== undefined) updateData.emotionScore = Math.min(100, Math.max(10, Number(body.emotionScore) || 60))
  if (body.isPaywall !== undefined) updateData.isPaywall = Boolean(body.isPaywall)
  if (body.draftScript !== undefined) {
    updateData.draftScript = String(body.draftScript)
    if (!body.status && String(body.draftScript).trim() && existing.status === 'outline') {
      updateData.status = 'drafting'
    }
  }
  if (body.status !== undefined) updateData.status = String(body.status)

  await db.update(schema.dramaEpisodeBeats).set(updateData).where(eq(schema.dramaEpisodeBeats.id, beatId))
  const [saved] = await db.select().from(schema.dramaEpisodeBeats).where(eq(schema.dramaEpisodeBeats.id, beatId))
  return success(c, serializeBeatRow(saved))
})

app.delete('/:dramaId/beats/:beatId', async (c) => {
  const dramaId = Number(c.req.param('dramaId'))
  const beatId = Number(c.req.param('beatId'))
  const denied = await denyUnlessDramaOwner(c, dramaId)
  if (denied) return denied

  await db.delete(schema.dramaEpisodeBeats)
    .where(and(eq(schema.dramaEpisodeBeats.id, beatId), eq(schema.dramaEpisodeBeats.dramaId, dramaId)))
  return success(c, { deleted: true })
})

app.patch('/:dramaId/beats/reorder', async (c) => {
  const dramaId = Number(c.req.param('dramaId'))
  const denied = await denyUnlessDramaOwner(c, dramaId)
  if (denied) return denied

  const body = await c.req.json()
  const ids: number[] = Array.isArray(body.ids) ? body.ids.map(Number) : []
  if (!ids.length) return badRequest(c, '缺少排序列表')

  const ts = now()
  for (let i = 0; i < ids.length; i++) {
    await db.update(schema.dramaEpisodeBeats)
      .set({ episodeNumber: i + 1, sortOrder: i + 1, updatedAt: ts })
      .where(and(eq(schema.dramaEpisodeBeats.id, ids[i]), eq(schema.dramaEpisodeBeats.dramaId, dramaId)))
  }
  const rows = await db.select().from(schema.dramaEpisodeBeats)
    .where(eq(schema.dramaEpisodeBeats.dramaId, dramaId))
    .orderBy(asc(schema.dramaEpisodeBeats.sortOrder))
  return success(c, rows.map(serializeBeatRow))
})

// ============================================================
// AI 编剧核心引擎（立项 / 分集节拍 / 流式写剧本 / 划词精修 / 剧本医生）
// ============================================================

app.post('/:dramaId/ai/suggest-ideas', async (c) => {
  const dramaId = Number(c.req.param('dramaId'))
  const denied = await denyUnlessDramaOwner(c, dramaId)
  if (denied) return denied

  const [drama] = await db.select().from(schema.dramas).where(eq(schema.dramas.id, dramaId))
  if (!drama || drama.deletedAt) return notFound(c, '项目不存在')

  const body = await c.req.json().catch(() => ({}))
  try {
    const items = await suggestStoryIdeas({
      dramaTitle: drama.title,
      dramaDescription: drama.description || undefined,
      dramaStyle: drama.style || undefined,
      genreTrack: body.genreTrack ? String(body.genreTrack) : undefined,
      hint: body.hint ? String(body.hint) : undefined,
      excludeAngles: Array.isArray(body.excludeAngles) ? body.excludeAngles.map(String) : undefined,
      count: body.count ? Number(body.count) : 3,
    }, {
      model: body.model,
      configId: body.configId ? Number(body.configId) : undefined,
      userId: currentUserId(c),
    })
    return success(c, { items })
  } catch (err: any) {
    return serverError(c, formatAiErrorMessage(err, 'AI 帮写灵感失败'))
  }
})

app.post('/:dramaId/ai/bootstrap', async (c) => {
  const dramaId = Number(c.req.param('dramaId'))
  const denied = await denyUnlessDramaOwner(c, dramaId)
  if (denied) return denied

  const [drama] = await db.select().from(schema.dramas).where(eq(schema.dramas.id, dramaId))
  if (!drama || drama.deletedAt) return notFound(c, '项目不存在')

  const body = await c.req.json()
  const start = performance.now()
  logTaskStart('Writer', 'bootstrap', { dramaId, sourceMode: body.sourceMode, genreTrack: body.genreTrack })

  try {
    const biblePayload = await generateStoryBible({
      dramaTitle: drama.title,
      dramaStyle: drama.style || undefined,
      sourceMode: String(body.sourceMode || 'idea'),
      sourceText: String(body.sourceText || ''),
      genreTrack: String(body.genreTrack || '重生逆袭'),
      targetAudience: body.targetAudience ? String(body.targetAudience) : undefined,
      episodeCount: Math.min(120, Math.max(1, Number(body.episodeCount) || 10)),
      episodeDuration: Math.min(300, Math.max(15, Number(body.episodeDuration) || 90)),
      paywallEpisode: Math.max(1, Number(body.paywallEpisode) || 10),
      structureTemplate: body.structureTemplate ? String(body.structureTemplate) : undefined,
    }, {
      model: body.model,
      configId: body.configId ? Number(body.configId) : undefined,
      userId: currentUserId(c),
    })

    const saved = await upsertStoryBible(dramaId, biblePayload)
    logTaskSuccess('Writer', 'bootstrap', { dramaId, ms: Math.round(performance.now() - start) })
    return success(c, saved)
  } catch (err: any) {
    logTaskError('Writer', 'bootstrap', err)
    return serverError(c, formatAiErrorMessage(err, 'AI 生成故事圣经失败'))
  }
})

app.post('/:dramaId/ai/generate-beats', async (c) => {
  const dramaId = Number(c.req.param('dramaId'))
  const denied = await denyUnlessDramaOwner(c, dramaId)
  if (denied) return denied

  const [drama] = await db.select().from(schema.dramas).where(eq(schema.dramas.id, dramaId))
  if (!drama || drama.deletedAt) return notFound(c, '项目不存在')

  const [bibleRow] = await db.select().from(schema.dramaStoryBibles)
    .where(eq(schema.dramaStoryBibles.dramaId, dramaId))
  const bible = serializeBibleRow(bibleRow)
  if (!bible) return badRequest(c, '请先生成或填写故事圣经')

  const body = await c.req.json()
  const mode = String(body.mode || 'replace') // 'replace' | 'append'
  const existingRows = await db.select().from(schema.dramaEpisodeBeats)
    .where(eq(schema.dramaEpisodeBeats.dramaId, dramaId))
    .orderBy(asc(schema.dramaEpisodeBeats.episodeNumber))

  const startEpisode = mode === 'append'
    ? (existingRows.reduce((m, r) => Math.max(m, r.episodeNumber), 0) + 1)
    : (Number(body.startEpisode) || 1)
  const count = Math.min(20, Math.max(1, Number(body.count) || Math.min(10, bible.episodeCount || 10)))

  const start = performance.now()
  logTaskStart('Writer', 'generate-beats', { dramaId, startEpisode, count, mode })

  try {
    const generated = await generateEpisodeBeats({
      dramaTitle: drama.title,
      bible,
      startEpisode,
      count,
      existingBeats: existingRows.map(serializeBeatRow),
    }, {
      model: body.model,
      configId: body.configId ? Number(body.configId) : undefined,
      userId: currentUserId(c),
    })

    if (mode === 'replace') {
      await db.delete(schema.dramaEpisodeBeats).where(eq(schema.dramaEpisodeBeats.dramaId, dramaId))
    }

    const ts = now()
    for (const item of generated) {
      await db.insert(schema.dramaEpisodeBeats).values({
        dramaId,
        episodeNumber: item.episodeNumber,
        title: item.title,
        hook: item.hook || '',
        conflict: item.conflict || '',
        twist: item.twist || '',
        cliffhanger: item.cliffhanger || '',
        summary: item.summary || '',
        emotionScore: item.emotionScore || 70,
        isPaywall: Boolean(item.isPaywall),
        draftScript: '',
        status: 'outline',
        sortOrder: item.episodeNumber,
        createdAt: ts,
        updatedAt: ts,
      })
    }

    const allRows = await db.select().from(schema.dramaEpisodeBeats)
      .where(eq(schema.dramaEpisodeBeats.dramaId, dramaId))
      .orderBy(asc(schema.dramaEpisodeBeats.sortOrder), asc(schema.dramaEpisodeBeats.episodeNumber))

    logTaskSuccess('Writer', 'generate-beats', { dramaId, count: generated.length, ms: Math.round(performance.now() - start) })
    return success(c, allRows.map(serializeBeatRow))
  } catch (err: any) {
    logTaskError('Writer', 'generate-beats', err)
    return serverError(c, formatAiErrorMessage(err, 'AI 生成分集节拍失败'))
  }
})

/** SSE 流式生成单集剧本 */
app.post('/:dramaId/ai/stream-episode', async (c) => {
  const dramaId = Number(c.req.param('dramaId'))
  const denied = await denyUnlessDramaOwner(c, dramaId)
  if (denied) return denied

  const [drama] = await db.select().from(schema.dramas).where(eq(schema.dramas.id, dramaId))
  if (!drama || drama.deletedAt) return notFound(c, '项目不存在')

  const body = await c.req.json()
  const beatId = Number(body.beatId)
  if (!beatId) return badRequest(c, '缺少 beatId')

  const [beatRow] = await db.select().from(schema.dramaEpisodeBeats)
    .where(and(eq(schema.dramaEpisodeBeats.id, beatId), eq(schema.dramaEpisodeBeats.dramaId, dramaId)))
  if (!beatRow) return notFound(c, '分集节拍不存在')

  const [bibleRow] = await db.select().from(schema.dramaStoryBibles)
    .where(eq(schema.dramaStoryBibles.dramaId, dramaId))
  const bible = serializeBibleRow(bibleRow) || { episodeDuration: 90, characters: [], scenes: [], props: [], foreshadowing: [] }

  const prevRows = (await db.select().from(schema.dramaEpisodeBeats)
    .where(eq(schema.dramaEpisodeBeats.dramaId, dramaId))
    .orderBy(asc(schema.dramaEpisodeBeats.episodeNumber)))
    .filter(r => r.episodeNumber < beatRow.episodeNumber)

  const { instructions, prompt } = buildEpisodeScriptStreamPrompt({
    dramaTitle: drama.title,
    dramaStyle: drama.style || undefined,
    bible,
    beat: serializeBeatRow(beatRow),
    prevBeats: prevRows.map(serializeBeatRow),
    extraInstruction: body.extraInstruction ? String(body.extraInstruction) : undefined,
  })

  const userId = currentUserId(c)
  const modelOpts = {
    model: body.model,
    configId: body.configId ? Number(body.configId) : undefined,
    userId,
  }

  return streamSSE(c, async (stream) => {
    let fullText = ''
    try {
      const { textStream, getStreamError } = await createWriterTextStream(instructions, prompt, modelOpts)
      for await (const chunk of textStream) {
        if (!chunk) continue
        fullText += chunk
        await stream.writeSSE({ event: 'chunk', data: JSON.stringify({ text: chunk }) })
      }
      if (getStreamError()) throw getStreamError()

      // 清洗可能包裹的 markdown fence + 屏蔽词替换
      const cleaned = fullText.trim().replace(/^```(?:markdown|md|text|screenplay)?\s*\r?\n?([\s\S]*?)\r?\n?```$/i, '$1').trim()
      if (!cleaned) {
        throw new Error('模型未返回任何剧本内容，请检查模型配置或账户余额')
      }
      const checked = sanitizeScriptBannedWords(cleaned, userId)

      // 自动滚动提炼前情提要，并在四拍/标题为空时自动反推回填（不阻塞失败）
      let summary = beatRow.summary || ''
      let title = beatRow.title
      let hook = beatRow.hook || ''
      let conflict = beatRow.conflict || ''
      let twist = beatRow.twist || ''
      let cliffhanger = beatRow.cliffhanger || ''
      let emotionScore = beatRow.emotionScore
      const isGenericTitle = !title?.trim() || /^第\s*\d+\s*集$/.test(title.trim())
      const needsBeatsBackfill = !hook.trim() || !conflict.trim() || !twist.trim() || !cliffhanger.trim()

      try {
        if (checked.text.length > 80) {
          const meta = await extractEpisodeMetadataFromScript(checked.text, modelOpts)
          if (meta.summary) summary = meta.summary
          if (isGenericTitle && meta.title) title = meta.title
          if (!hook.trim() && meta.hook) hook = meta.hook
          if (!conflict.trim() && meta.conflict) conflict = meta.conflict
          if (!twist.trim() && meta.twist) twist = meta.twist
          if (!cliffhanger.trim() && meta.cliffhanger) cliffhanger = meta.cliffhanger
          if (needsBeatsBackfill && meta.emotionScore) emotionScore = meta.emotionScore
        }
      } catch { /* ignore metadata extraction error */ }

      await db.update(schema.dramaEpisodeBeats)
        .set({
          title,
          hook,
          conflict,
          twist,
          cliffhanger,
          emotionScore,
          draftScript: checked.text,
          summary,
          status: 'ready',
          updatedAt: now(),
        })
        .where(eq(schema.dramaEpisodeBeats.id, beatId))

      await stream.writeSSE({
        event: 'done',
        data: JSON.stringify({
          script: checked.text,
          title,
          hook,
          conflict,
          twist,
          cliffhanger,
          emotionScore,
          summary,
          replacedBannedWords: checked.replaced,
        }),
      })
    } catch (err: any) {
      await stream.writeSSE({
        event: 'error',
        data: JSON.stringify({ message: formatAiErrorMessage(err, '流式生成失败') }),
      })
    }
  })
})

/** SSE 流式划词精修（编剧室 & 单集工作台通用） */
app.post('/:dramaId/ai/refine-selection', async (c) => {
  const dramaId = Number(c.req.param('dramaId'))
  const denied = await denyUnlessDramaOwner(c, dramaId)
  if (denied) return denied

  const body = await c.req.json()
  const selectedText = String(body.selectedText || '').trim()
  if (!selectedText) return badRequest(c, '请先选中需要精修的剧本片段')

  const [bibleRow] = await db.select().from(schema.dramaStoryBibles)
    .where(eq(schema.dramaStoryBibles.dramaId, dramaId))
  const bible = serializeBibleRow(bibleRow)

  const { instructions, prompt } = buildSelectionRefinePrompt({
    selectedText,
    fullScript: String(body.fullScript || selectedText),
    action: String(body.action || 'add_conflict'),
    customInstruction: body.customInstruction ? String(body.customInstruction) : undefined,
    bible,
  })

  const userId = currentUserId(c)
  const modelOpts = {
    model: body.model,
    configId: body.configId ? Number(body.configId) : undefined,
    userId,
  }

  return streamSSE(c, async (stream) => {
    let fullText = ''
    try {
      const { textStream, getStreamError } = await createWriterTextStream(instructions, prompt, modelOpts)
      for await (const chunk of textStream) {
        if (!chunk) continue
        fullText += chunk
        await stream.writeSSE({ event: 'chunk', data: JSON.stringify({ text: chunk }) })
      }
      if (getStreamError()) throw getStreamError()
      const cleaned = fullText.trim().replace(/^```(?:markdown|md|text|screenplay)?\s*\r?\n?([\s\S]*?)\r?\n?```$/i, '$1').trim()
      if (!cleaned) throw new Error('模型未返回精修内容，请检查模型配置或账户余额')
      const checked = sanitizeScriptBannedWords(cleaned, userId)
      await stream.writeSSE({ event: 'done', data: JSON.stringify({ text: checked.text }) })
    } catch (err: any) {
      await stream.writeSSE({ event: 'error', data: JSON.stringify({ message: formatAiErrorMessage(err, '划词精修失败') }) })
    }
  })
})

/** 从已有剧本正文反推提炼四拍蓝图、标题与前情提要 */
app.post('/:dramaId/ai/extract-beat-meta', async (c) => {
  const dramaId = Number(c.req.param('dramaId'))
  const denied = await denyUnlessDramaOwner(c, dramaId)
  if (denied) return denied

  const body = await c.req.json()
  const beatId = Number(body.beatId)
  if (!beatId) return badRequest(c, '缺少 beatId')

  const [beatRow] = await db.select().from(schema.dramaEpisodeBeats)
    .where(and(eq(schema.dramaEpisodeBeats.id, beatId), eq(schema.dramaEpisodeBeats.dramaId, dramaId)))
  if (!beatRow) return notFound(c, '分集节拍不存在')

  const script = String(body.script || beatRow.draftScript || '').trim()
  if (script.length < 30) return badRequest(c, '当前集剧本正文过短，无法提取四拍')

  try {
    const meta = await extractEpisodeMetadataFromScript(script, {
      model: body.model,
      configId: body.configId ? Number(body.configId) : undefined,
      userId: currentUserId(c),
    })
    const isGenericTitle = !beatRow.title?.trim() || /^第\s*\d+\s*集$/.test(beatRow.title.trim())
    const nextTitle = (isGenericTitle && meta.title) ? meta.title : beatRow.title

    await db.update(schema.dramaEpisodeBeats).set({
      title: nextTitle,
      hook: meta.hook || beatRow.hook,
      conflict: meta.conflict || beatRow.conflict,
      twist: meta.twist || beatRow.twist,
      cliffhanger: meta.cliffhanger || beatRow.cliffhanger,
      summary: meta.summary || beatRow.summary,
      emotionScore: meta.emotionScore || beatRow.emotionScore,
      updatedAt: now(),
    }).where(eq(schema.dramaEpisodeBeats.id, beatId))

    const [saved] = await db.select().from(schema.dramaEpisodeBeats).where(eq(schema.dramaEpisodeBeats.id, beatId))
    return success(c, serializeBeatRow(saved))
  } catch (err: any) {
    return serverError(c, formatAiErrorMessage(err, '提取四拍失败'))
  }
})

/** 剧本医生：5 维量化诊断（含 AI 视频可拍性评分） */
app.post('/:dramaId/ai/diagnose', async (c) => {
  const dramaId = Number(c.req.param('dramaId'))
  const denied = await denyUnlessDramaOwner(c, dramaId)
  if (denied) return denied

  const [drama] = await db.select().from(schema.dramas).where(eq(schema.dramas.id, dramaId))
  if (!drama || drama.deletedAt) return notFound(c, '项目不存在')

  const body = await c.req.json()
  const script = String(body.script || '').trim()
  if (script.length < 30) return badRequest(c, '剧本正文过短，无法诊断（至少 30 字）')

  const beatId = body.beatId ? Number(body.beatId) : null
  let beatRow: typeof schema.dramaEpisodeBeats.$inferSelect | undefined
  if (beatId) {
    const rows = await db.select().from(schema.dramaEpisodeBeats)
      .where(and(eq(schema.dramaEpisodeBeats.id, beatId), eq(schema.dramaEpisodeBeats.dramaId, dramaId)))
    beatRow = rows[0]
  }

  const [bibleRow] = await db.select().from(schema.dramaStoryBibles)
    .where(eq(schema.dramaStoryBibles.dramaId, dramaId))

  try {
    const diagnosis = await diagnoseEpisodeScript({
      dramaTitle: drama.title,
      episodeNumber: Number(body.episodeNumber) || beatRow?.episodeNumber || 1,
      script,
      beat: beatRow ? serializeBeatRow(beatRow) : null,
      bible: serializeBibleRow(bibleRow),
    }, {
      model: body.model,
      configId: body.configId ? Number(body.configId) : undefined,
      userId: currentUserId(c),
    })

    if (beatRow) {
      await db.update(schema.dramaEpisodeBeats)
        .set({ diagnosisJson: JSON.stringify(diagnosis), updatedAt: now() })
        .where(eq(schema.dramaEpisodeBeats.id, beatRow.id))
    }

    return success(c, diagnosis)
  } catch (err: any) {
    return serverError(c, formatAiErrorMessage(err, '剧本诊断失败'))
  }
})

// ============================================================
// 一键同步素材库 & 一键推送到剧集列表
// ============================================================

app.post('/:dramaId/sync-assets', async (c) => {
  const dramaId = Number(c.req.param('dramaId'))
  const denied = await denyUnlessDramaOwner(c, dramaId)
  if (denied) return denied

  const [bibleRow] = await db.select().from(schema.dramaStoryBibles)
    .where(eq(schema.dramaStoryBibles.dramaId, dramaId))
  const bible = serializeBibleRow(bibleRow)
  if (!bible) return badRequest(c, '尚未创建故事圣经')

  const ts = now()
  let createdChars = 0
  let updatedChars = 0
  let createdScenes = 0
  let createdProps = 0

  // 1. 同步角色
  const existingChars = await db.select().from(schema.characters)
    .where(and(eq(schema.characters.dramaId, dramaId), isNull(schema.characters.deletedAt)))
  const charByName = new Map(existingChars.map(r => [normalizeName(r.name), r]))

  for (const ch of bible.characters) {
    if (!ch.name?.trim()) continue
    const hit = charByName.get(normalizeName(ch.name))
    const desc = [ch.role, ch.motivation, ch.catchphrase ? `口癖：${ch.catchphrase}` : ''].filter(Boolean).join('；')
    if (hit) {
      await db.update(schema.characters).set({
        role: ch.role || hit.role,
        description: desc || hit.description,
        appearance: ch.appearance || hit.appearance,
        styling: ch.styling || hit.styling,
        personality: ch.personality || hit.personality,
        updatedAt: ts,
      }).where(eq(schema.characters.id, hit.id))
      ch.syncedCharacterId = hit.id
      updatedChars++
    } else {
      const autoVoice = matchVoicePresetForCharacter({
        name: ch.name,
        role: ch.role,
        description: desc,
        appearance: ch.appearance,
        personality: ch.personality,
        styling: ch.styling,
      })
      const res = await db.insert(schema.characters).values({
        dramaId,
        name: ch.name.trim(),
        role: ch.role || '配角',
        description: desc,
        appearance: ch.appearance || '',
        styling: ch.styling || '',
        personality: ch.personality || '',
        referenceAudios: JSON.stringify([autoVoice.audioUrl]),
        voiceStyle: autoVoice.voiceStyle,
        createdAt: ts,
        updatedAt: ts,
      })
      ch.syncedCharacterId = getInsertId(res)
      createdChars++
    }
  }

  // 2. 同步场景
  const existingScenes = await db.select().from(schema.scenes)
    .where(and(eq(schema.scenes.dramaId, dramaId), isNull(schema.scenes.deletedAt)))
  const sceneKey = (loc: string, time: string) => `${loc.trim().toLowerCase()}|${time.trim().toLowerCase()}`
  const sceneMap = new Map(existingScenes.map(r => [sceneKey(r.location, r.time), r]))

  for (const sc of bible.scenes) {
    if (!sc.location?.trim()) continue
    const time = sc.time?.trim() || '日'
    const hit = sceneMap.get(sceneKey(sc.location, time))
    if (hit) {
      sc.syncedSceneId = hit.id
    } else {
      const res = await db.insert(schema.scenes).values({
        dramaId,
        location: sc.location.trim(),
        time,
        prompt: sc.prompt || sc.location.trim(),
        lighting: sc.lighting || '',
        status: 'pending',
        createdAt: ts,
        updatedAt: ts,
      })
      sc.syncedSceneId = getInsertId(res)
      createdScenes++
    }
  }

  // 3. 同步道具
  const existingProps = await db.select().from(schema.props)
    .where(and(eq(schema.props.dramaId, dramaId), isNull(schema.props.deletedAt)))
  const propMap = new Map(existingProps.map(r => [normalizeName(r.name), r]))

  for (const pr of bible.props) {
    if (!pr.name?.trim()) continue
    const hit = propMap.get(normalizeName(pr.name))
    if (hit) {
      pr.syncedPropId = hit.id
    } else {
      const res = await db.insert(schema.props).values({
        dramaId,
        name: pr.name.trim(),
        type: pr.type || '信物',
        description: pr.description || '',
        createdAt: ts,
        updatedAt: ts,
      })
      pr.syncedPropId = getInsertId(res)
      createdProps++
    }
  }

  // 回写同步状态 ID
  await db.update(schema.dramaStoryBibles).set({
    charactersJson: JSON.stringify(bible.characters),
    scenesJson: JSON.stringify(bible.scenes),
    propsJson: JSON.stringify(bible.props),
    updatedAt: ts,
  }).where(eq(schema.dramaStoryBibles.dramaId, dramaId))

  return success(c, {
    createdChars,
    updatedChars,
    createdScenes,
    createdProps,
    bible,
  })
})

app.post('/:dramaId/sync-episodes', async (c) => {
  const dramaId = Number(c.req.param('dramaId'))
  const denied = await denyUnlessDramaOwner(c, dramaId)
  if (denied) return denied

  const body = await c.req.json().catch(() => ({}))
  const beatIds: number[] | null = Array.isArray(body.beatIds) && body.beatIds.length
    ? body.beatIds.map(Number)
    : null

  const allBeats = await db.select().from(schema.dramaEpisodeBeats)
    .where(eq(schema.dramaEpisodeBeats.dramaId, dramaId))
    .orderBy(asc(schema.dramaEpisodeBeats.episodeNumber))
  const targets = beatIds ? allBeats.filter(b => beatIds.includes(b.id)) : allBeats

  if (!targets.length) return badRequest(c, '没有可同步的分集')

  const existingEps = (await db.select().from(schema.episodes)
    .where(eq(schema.episodes.dramaId, dramaId)))
    .filter(e => !e.deletedAt)
  const epByNum = new Map(existingEps.map(e => [e.episodeNumber, e]))
  const ts = now()

  let created = 0
  let updated = 0

  for (const beat of targets) {
    const script = (beat.draftScript || '').trim()
    const rawFallback = [
      beat.hook ? `【开场钩子】${beat.hook}` : '',
      beat.conflict ? `【核心冲突】${beat.conflict}` : '',
      beat.twist ? `【反转爽点】${beat.twist}` : '',
      beat.cliffhanger ? `【集尾卡点】${beat.cliffhanger}` : '',
    ].filter(Boolean).join('\n')

    const hit = (beat.episodeId ? existingEps.find(e => e.id === beat.episodeId) : null) || epByNum.get(beat.episodeNumber)

    if (hit) {
      if (script) {
        await captureScriptSnapshot(hit.id, '编剧室同步覆盖前自动备份')
      }
      await db.update(schema.episodes).set({
        title: beat.title || hit.title,
        content: rawFallback || hit.content,
        ...(script ? { scriptContent: script } : {}),
        description: beat.summary || hit.description,
        updatedAt: ts,
      }).where(eq(schema.episodes.id, hit.id))

      await db.update(schema.dramaEpisodeBeats).set({
        episodeId: hit.id,
        status: script ? 'synced' : beat.status,
        updatedAt: ts,
      }).where(eq(schema.dramaEpisodeBeats.id, beat.id))
      updated++
    } else {
      const res = await db.insert(schema.episodes).values({
        dramaId,
        episodeNumber: beat.episodeNumber,
        title: beat.title || `第 ${beat.episodeNumber} 集`,
        content: rawFallback,
        scriptContent: script || null,
        description: beat.summary || '',
        status: 'draft',
        resolution: '480p',
        createdAt: ts,
        updatedAt: ts,
      })
      const newEpId = getInsertId(res)
      await db.update(schema.dramaEpisodeBeats).set({
        episodeId: newEpId,
        status: script ? 'synced' : beat.status,
        updatedAt: ts,
      }).where(eq(schema.dramaEpisodeBeats.id, beat.id))
      created++
    }
  }

  return success(c, { created, updated, total: created + updated })
})

// ============================================================
// 标准剧本导出（Markdown / 可打印 HTML(PDF) / Word .docx）
// ============================================================

app.get('/:dramaId/export', async (c) => {
  const dramaId = Number(c.req.param('dramaId'))
  const denied = await denyUnlessDramaOwner(c, dramaId)
  if (denied) return denied

  const [drama] = await db.select().from(schema.dramas).where(eq(schema.dramas.id, dramaId))
  if (!drama || drama.deletedAt) return notFound(c, '项目不存在')

  const format = String(c.req.query('format') || 'docx').toLowerCase()
  const [bibleRow] = await db.select().from(schema.dramaStoryBibles)
    .where(eq(schema.dramaStoryBibles.dramaId, dramaId))
  const beats = await db.select().from(schema.dramaEpisodeBeats)
    .where(eq(schema.dramaEpisodeBeats.dramaId, dramaId))
    .orderBy(asc(schema.dramaEpisodeBeats.episodeNumber))

  const eps = (await db.select().from(schema.episodes)
    .where(eq(schema.episodes.dramaId, dramaId))
    .orderBy(asc(schema.episodes.episodeNumber)))
    .filter(e => !e.deletedAt)

  const epMap = new Map(eps.map(e => [e.episodeNumber, e]))
  const episodes = beats.length
    ? beats.map(b => ({
        episodeNumber: b.episodeNumber,
        title: b.title,
        hook: b.hook,
        cliffhanger: b.cliffhanger,
        script: (b.draftScript || '').trim() || (epMap.get(b.episodeNumber)?.scriptContent || ''),
      }))
    : eps.map(e => ({
        episodeNumber: e.episodeNumber,
        title: e.title,
        script: e.scriptContent || e.content || '',
      }))

  const payload = {
    title: drama.title,
    style: drama.style,
    bible: serializeBibleRow(bibleRow),
    episodes,
  }
  const safeName = encodeURIComponent(`${drama.title}-标准剧本`)

  if (format === 'md' || format === 'markdown') {
    const md = buildMarkdownExport(payload)
    return new Response(md, {
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Content-Disposition': `attachment; filename*=UTF-8''${safeName}.md`,
      },
    })
  }

  if (format === 'html' || format === 'pdf') {
    const html = buildPrintableHtmlExport(payload)
    return new Response(html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
      },
    })
  }

  const docx = buildDocxExport(payload)
  return new Response(new Uint8Array(docx), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Content-Disposition': `attachment; filename*=UTF-8''${safeName}.docx`,
    },
  })
})

export default app
