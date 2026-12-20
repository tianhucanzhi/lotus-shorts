/**
 * 风格预设服务 — 将项目绑定的视觉风格解析为英文提示词片段
 * dramas.style 存 style_presets.value；查不到/已停用时返回空串（调用方走兜底）
 *
 * SaaS 隔离策略（copy-on-write）：
 * - user_id IS NULL：全局预设（种子 + 未改过的用户所见）
 * - 用户首次增删改时，把当前全局快照复制为自己的个人行，之后只读写个人副本
 * - 独立版始终只用全局行（user_id IS NULL）
 */
import { and, eq, isNull } from 'drizzle-orm'
import { isSaas } from '../config/mode.js'
import { db, schema } from '../db/index.js'
import { getRequestUserId } from './request-context.js'
import { now } from '../utils/response.js'

export async function userHasPersonalStylePresets(userId: number): Promise<boolean> {
  const [row] = await db.select({ id: schema.stylePresets.id })
    .from(schema.stylePresets)
    .where(eq(schema.stylePresets.userId, userId))
    .limit(1)
  return !!row
}

/** 列出对当前用户可见的风格预设：有个人副本用个人，否则用全局 */
export async function listVisibleStylePresets(userId: number | null | undefined) {
  if (isSaas() && userId && await userHasPersonalStylePresets(userId)) {
    return db.select().from(schema.stylePresets).where(eq(schema.stylePresets.userId, userId))
  }
  return db.select().from(schema.stylePresets).where(isNull(schema.stylePresets.userId))
}

/**
 * SaaS：确保用户已有个人副本；若尚无则从全局克隆一份。
 * 独立版 / 无 userId：no-op。
 */
export async function ensurePersonalStylePresets(userId: number | null | undefined): Promise<void> {
  if (!isSaas() || !userId) return
  if (await userHasPersonalStylePresets(userId)) return

  const globals = await db.select().from(schema.stylePresets).where(isNull(schema.stylePresets.userId))
  const ts = now()
  for (const g of globals) {
    await db.insert(schema.stylePresets).values({
      userId,
      name: g.name,
      value: g.value,
      prompt: g.prompt,
      description: g.description,
      sortOrder: g.sortOrder,
      isActive: g.isActive,
      createdAt: ts,
      updatedAt: ts,
    })
  }
}

/** 在用户个人副本中按 value 查找（fork 后全局 id 会映射到新 id） */
export async function findPersonalStylePresetByValue(userId: number, value: string) {
  const [row] = await db.select().from(schema.stylePresets)
    .where(and(eq(schema.stylePresets.userId, userId), eq(schema.stylePresets.value, value)))
  return row || null
}

/** 按风格 key 取英文提示词；优先项目归属用户的个人副本，否则全局 */
export async function getStylePromptByValue(
  styleValue: string | null | undefined,
  ownerUserId?: number | null,
): Promise<string> {
  const value = String(styleValue || '').trim()
  if (!value) return ''

  const userId = ownerUserId ?? (isSaas() ? getRequestUserId() : null)
  if (isSaas() && userId && await userHasPersonalStylePresets(userId)) {
    const [preset] = await db.select().from(schema.stylePresets)
      .where(and(
        eq(schema.stylePresets.userId, userId),
        eq(schema.stylePresets.value, value),
        eq(schema.stylePresets.isActive, true),
      ))
    return preset?.prompt || ''
  }

  const [preset] = await db.select().from(schema.stylePresets)
    .where(and(
      isNull(schema.stylePresets.userId),
      eq(schema.stylePresets.value, value),
      eq(schema.stylePresets.isActive, true),
    ))
  return preset?.prompt || ''
}

/** 查询项目绑定的风格预设英文提示词片段；查不到返回 '' */
export async function getDramaStylePrompt(dramaId: number | null | undefined): Promise<string> {
  if (!dramaId) return ''
  const [drama] = await db.select().from(schema.dramas).where(eq(schema.dramas.id, dramaId))
  if (!drama?.style) return ''
  return getStylePromptByValue(drama.style, drama.userId)
}

export type StyleSubject = 'character' | 'scene' | 'prop'

/** 角色向子句（拼进道具/场景会诱使模型画出小人） */
const CHAR_CLAUSE_RE =
  /\b(character|characters|person|people|human|humans|actor|actress|idol|face|faces|facial|eyes|eye|skin|pores?|anatomy|proportions?|portrait|hair|hairs|brow|brows|lip|lips|makeup|freckles?|body|bodies|chibi|cast|costume|costumes|outfit|outfits|clothing|fashion|apparel|garment|silhouette)\b|角色|人物|人脸|皮肤|大眼|五官|发型|身材|演员|服饰|服装/i

const PHOTOREAL_RE = /live-action|photograph|photorealis/i

/**
 * 按主体类型裁剪视觉风格前缀。
 * 角色保留完整风格；场景/道具去掉人物五官/服饰等描述，并补上「不要出人」约束，
 * 避免 Qwen Image 等模型把「3D 漫剧角色关键艺术」理解成必须画小人。
 */
export function adaptStylePromptForSubject(
  stylePrompt: string | null | undefined,
  subject: StyleSubject,
): string {
  const raw = String(stylePrompt || '').trim()
  if (!raw) return ''
  if (subject === 'character') return raw

  const clauses = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .filter((clause) => !CHAR_CLAUSE_RE.test(clause))
  const photoReal = clauses.some((c) => !/^avoid\b/i.test(c) && PHOTOREAL_RE.test(c))
  const kept = subject === 'scene' && photoReal
    ? clauses.filter((c) => !/film grain/i.test(c))
    : clauses

  let base = kept.join(', ').replace(/,\s*,/g, ', ').replace(/^,\s*|,\s*$/g, '').trim()
  if (!base) {
    // 风格词几乎全是角色向时，至少保留介质提示
    base = 'stylized high-detail art medium matching the project visual style, refined materials and lighting'
  }

  if (subject === 'prop') {
    return [
      base,
      'same art medium and material quality applied to a single product still-life object only',
      'no people, no character, no figure, no hands, no face, no human silhouette',
    ].join(', ')
  }

  const parts = [
    base,
    'empty establishing environment shot with no people and no characters visible',
  ]
  if (photoReal) {
    parts.push('clean neutral white balance with true-to-life colors, avoid yellow or sepia color cast, avoid faded vintage photo look')
    if (/\b(modern|contemporary)\b/i.test(raw)) {
      parts.push('well-maintained present-day condition, avoid peeling stained grimy dilapidated decay unless explicitly described')
    }
  }
  return parts.join(', ')
}
