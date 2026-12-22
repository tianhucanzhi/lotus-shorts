/**
 * 剧本改写 Agent 工具
 * 模块级单例 — episodeId 通过 RequestContext 按请求注入
 */
import { createTool } from '@mastra/core/tools'
import { z } from 'zod'
import { db, schema } from '../../db/index.js'
import { eq } from 'drizzle-orm'
import { now } from '../../utils/response.js'
import { getEpisodeId, getUserIdFromRC } from '../context.js'
import { applyBannedWords, getBannedWords, type BannedWord } from '../../services/app-settings.js'
import { captureScriptSnapshot } from '../../services/snapshots.js'

/** 屏蔽词规则（随读取工具一起返回给改写 Agent）；没有配置时不返回 */
function bannedWordsPayload(list: BannedWord[]) {
  if (!list.length) return {}
  return {
    banned_words: list,
    banned_words_rule: `【屏蔽词规则】剧本中不得出现 banned_words 里的任何词（容易触发后续生图/生视频的内容审核）。
有 replace 的用 replace 代替；没有 replace 的请换一种不含该词的说法表达同样的意思，保持剧情不变。
save_script 会再次检查：有替换词的会被自动替换，无替换词的会被拒绝保存。`,
  }
}

/** 计算本集改写字数硬预算（与拆镜公式 500字/分钟 保持同一标尺） */
async function buildRewriteLengthBudget(dramaId: number, sourceLen: number) {
  const [bible] = await db.select().from(schema.dramaStoryBibles)
    .where(eq(schema.dramaStoryBibles.dramaId, dramaId))
  const targetSec = bible?.episodeDuration ? Math.max(30, Number(bible.episodeDuration)) : 90
  const targetChars = Math.round((targetSec / 60) * 500)
  // 若无故事圣经且用户粘贴了很长的原著，不强行砍太狠，但禁止比原文大幅膨胀
  const effectiveTarget = bible
    ? targetChars
    : (sourceLen > targetChars * 1.3 ? Math.min(sourceLen, 1200) : targetChars)
  const minChars = Math.max(260, Math.round(effectiveTarget * 0.88))
  const maxChars = Math.round(effectiveTarget * 1.12)
  return {
    target_duration_sec: targetSec,
    target_chars_ideal: effectiveTarget,
    target_chars_min: minChars,
    target_chars_max: maxChars,
    length_rule: `【硬性篇幅与时长区间】本集目标成片时长约 ${targetSec} 秒（按下游拆镜标尺 500字/分钟 换算，理想字数约 ${effectiveTarget} 字）。改写后完整剧本去空白总字数必须严格落在 ${minChars}～${maxChars} 字之间：绝不能低于 ${minChars} 字（若原文是大纲/梗概或偏短，必须充分展开具体动作、神态细节与多轮人物对白以达到 ${effectiveTarget} 字左右），也绝不能超过 ${maxChars} 字（避免注水导致成片超时）。`,
  }
}

const readEpisodeScript = createTool({
  id: 'read_episode_script',
  description: 'Read the script content of the current episode.',
  inputSchema: z.object({}),
  execute: async (_input, context) => {
    const episodeId = getEpisodeId(context?.requestContext)
    if (!episodeId) return { error: 'Missing episodeId in request context' }
    const [ep] = await db.select().from(schema.episodes)
      .where(eq(schema.episodes.id, episodeId))
    if (!ep) return { error: `Episode not found (id=${episodeId})` }
    const content = ep.content || ep.scriptContent
    if (!content) return { error: `Episode has no content (id=${episodeId})` }
    const cleanLen = content.replace(/\s/g, '').length
    const lengthBudget = await buildRewriteLengthBudget(ep.dramaId, cleanLen)
    return {
      content,
      word_count: cleanLen,
      episode_id: episodeId,
      ...lengthBudget,
      ...bannedWordsPayload(getBannedWords(getUserIdFromRC(context?.requestContext))),
    }
  },
})

const rewriteToScreenplay = createTool({
  id: 'rewrite_to_screenplay',
  description: 'Read the original content for AI rewriting. Returns the source text with formatting instructions.',
  inputSchema: z.object({
    instructions: z.string().optional().describe('Additional rewrite instructions'),
  }),
  execute: async ({ instructions }, context) => {
    const episodeId = getEpisodeId(context?.requestContext)
    if (!episodeId) return { error: 'Missing episodeId in request context' }
    const [ep] = await db.select().from(schema.episodes)
      .where(eq(schema.episodes.id, episodeId))
    if (!ep) return { error: `Episode not found` }
    const source = ep.content || ep.scriptContent
    if (!source) return { error: `Episode has no content to rewrite` }
    const lengthBudget = await buildRewriteLengthBudget(ep.dramaId, source.replace(/\s/g, '').length)

    return {
      ...lengthBudget,
      ...bannedWordsPayload(getBannedWords(getUserIdFromRC(context?.requestContext))),
      source_content: source,
      instruction: `请将以下内容改写为格式化剧本。

格式规范：
- 场景头：## S编号 | 内景/外景 · 地点 | 时间段
- 动作描写：精炼克制（每段 1-2 句），不包含镜头语言
- 对白：角色名：（状态/表情）台词内容（短句有力）
- ${lengthBudget.length_rule}

${instructions || ''}

【原始内容】
${source}`,
    }
  },
})

/**
 * 将改写后的剧本写入当前集（工具调用与系统兜底共用）：
 * 覆盖前自动快照；有替换词的屏蔽词自动替换，remaining 为仍残留的无替换词屏蔽词
 */
export async function persistEpisodeScript(episodeId: number, content: string, userId: number | null) {
  const checked = applyBannedWords(content, getBannedWords(userId))
  await captureScriptSnapshot(episodeId, 'AI 改写前自动备份')
  await db.update(schema.episodes)
    .set({ scriptContent: checked.text, updatedAt: now() })
    .where(eq(schema.episodes.id, episodeId))
  return checked
}

/** 记录单集最近一次因字数不达标被拒的时间（每 45 秒最多触发 1 次自动纠偏，防死循环） */
const lengthRetryAt = new Map<number, number>()

const saveScript = createTool({
  id: 'save_script',
  description: 'Save the rewritten screenplay content to the current episode.',
  inputSchema: z.object({
    content: z.string().describe('The formatted screenplay content to save'),
  }),
  execute: async ({ content }, context) => {
    const episodeId = getEpisodeId(context?.requestContext)
    if (!episodeId) return { error: 'Missing episodeId in request context' }
    const userId = getUserIdFromRC(context?.requestContext)
    // 无替换词的屏蔽词残留时拒绝保存，让 Agent 换说法后重试
    const precheck = applyBannedWords(content, getBannedWords(userId))
    if (precheck.remaining.length) {
      return {
        error: `剧本中仍包含屏蔽词：${precheck.remaining.join('、')}。请把这些词换成不含它们的说法（保持剧情不变）后重新调用 save_script。`,
      }
    }

    // 精确字数硬校验：大模型自己数不准字数，保存前用程序精确核对并在超标/不足时自动退回纠偏一次
    const [ep] = await db.select().from(schema.episodes).where(eq(schema.episodes.id, episodeId))
    if (ep) {
      const sourceLen = (ep.content || ep.scriptContent || '').replace(/\s/g, '').length
      const budget = await buildRewriteLengthBudget(ep.dramaId, sourceLen)
      const cleanLen = precheck.text.replace(/\s/g, '').length
      const recentlyRetried = (Date.now() - (lengthRetryAt.get(episodeId) || 0)) < 45_000

      if (!recentlyRetried && cleanLen < budget.target_chars_min) {
        lengthRetryAt.set(episodeId, Date.now())
        const shortBy = budget.target_chars_min - cleanLen
        return {
          error: `当前剧本去空白仅 ${cleanLen} 字，低于本集 ${budget.target_duration_sec} 秒目标的下限 ${budget.target_chars_min} 字（还差 ${shortBy} 字）。请在不改变主线剧情的前提下，补充更丰满的人物动作、微表情反应与多轮交锋对白，写到约 ${budget.target_chars_ideal} 字（${budget.target_chars_min}～${budget.target_chars_max} 字）后重新调用 save_script。`,
        }
      }
      if (!recentlyRetried && cleanLen > Math.round(budget.target_chars_max * 1.15)) {
        lengthRetryAt.set(episodeId, Date.now())
        return {
          error: `当前剧本去空白共 ${cleanLen} 字，明显超出本集 ${budget.target_duration_sec} 秒目标上限 ${budget.target_chars_max} 字。请删减冗余环境描写并压缩拖沓对白，把总字数控制在 ${budget.target_chars_min}～${budget.target_chars_max} 字后重新调用 save_script。`,
        }
      }
    }

    lengthRetryAt.delete(episodeId)
    const saved = await persistEpisodeScript(episodeId, content, userId)
    return {
      message: `Script saved`,
      word_count: saved.text.replace(/\s/g, '').length,
      ...(saved.replaced.length ? { banned_words_replaced: saved.replaced } : {}),
    }
  },
})

export const scriptTools = { readEpisodeScript, rewriteToScreenplay, saveScript }
