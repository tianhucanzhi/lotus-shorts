/**
 * AI 编剧室核心推理与流式生成服务
 * 复用 resolveTextModel（支持 OpenAI/Gemini/DeepSeek/Qwen/Claude 与中转站补丁）
 * 以及用户屏蔽词与内容语言体系
 */
import { Agent } from '@mastra/core/agent'
import { resolveTextModel } from '../agents/index.js'
import { buildLanguageDirective } from '../agents/language.js'
import { applyBannedWords, getBannedWords, getContentLanguage } from './app-settings.js'

export interface BibleCharacter {
  id: string
  name: string
  role: string
  motivation?: string
  personality?: string
  catchphrase?: string
  appearance?: string
  styling?: string
  relation?: string
  syncedCharacterId?: number | null
}

export interface BibleScene {
  id: string
  location: string
  time: string
  prompt: string
  lighting?: string
  syncedSceneId?: number | null
}

export interface BibleProp {
  id: string
  name: string
  type?: string
  description: string
  storyRole?: string
  syncedPropId?: number | null
}

export interface BibleForeshadowing {
  id: string
  content: string
  setupEpisode: number
  payoffEpisode: number
  status: 'open' | 'resolved'
}

export interface StoryBiblePayload {
  sourceMode?: string
  sourceText?: string
  logline?: string
  genreTrack?: string
  targetAudience?: string
  episodeCount?: number
  episodeDuration?: number
  paywallEpisode?: number
  worldview?: string
  characters?: BibleCharacter[]
  scenes?: BibleScene[]
  props?: BibleProp[]
  foreshadowing?: BibleForeshadowing[]
  structureTemplate?: string
}

export interface BeatInput {
  episodeNumber: number
  title: string
  hook?: string
  conflict?: string
  twist?: string
  cliffhanger?: string
  summary?: string
  emotionScore?: number
  isPaywall?: boolean
}

export interface DiagnosisIssue {
  dimension: 'hook' | 'conflict' | 'dialogue' | 'cliffhanger' | 'filmability'
  severity: 'high' | 'medium' | 'low'
  quote: string
  issue: string
  suggestion: string
  replacement?: string
}

export interface ScriptDiagnosisResult {
  overallScore: number
  verdict: string
  dimensions: {
    hook: { score: number; label: string; comment: string }
    conflict: { score: number; label: string; comment: string }
    dialogue: { score: number; label: string; comment: string }
    cliffhanger: { score: number; label: string; comment: string }
    filmability: { score: number; label: string; comment: string }
  }
  issues: DiagnosisIssue[]
}

export interface ModelOpts {
  model?: string
  configId?: number
  userId?: number | null
}

function uid(prefix: string, idx: number) {
  return `${prefix}_${Date.now().toString(36)}_${idx}`
}

/** 容错提取模型输出的 JSON 对象或数组 */
export function extractJsonFromText<T = any>(raw: string): T {
  let text = String(raw || '').trim()
  // 去掉 markdown fence
  const fence = text.match(/```(?:json)?\s*\r?\n?([\s\S]*?)\r?\n?```/i)
  if (fence) text = fence[1].trim()
  try {
    return JSON.parse(text) as T
  } catch {
    // 尝试定位最外层 { ... } 或 [ ... ]
    const objStart = text.indexOf('{')
    const arrStart = text.indexOf('[')
    let start = -1
    let end = -1
    if (objStart !== -1 && (arrStart === -1 || objStart < arrStart)) {
      start = objStart
      end = text.lastIndexOf('}')
    } else if (arrStart !== -1) {
      start = arrStart
      end = text.lastIndexOf(']')
    }
    if (start !== -1 && end > start) {
      return JSON.parse(text.slice(start, end + 1)) as T
    }
    throw new Error('AI 返回内容不是合法 JSON，请重试或更换更强的文本模型')
  }
}

function buildBannedWordsNote(userId?: number | null): string {
  const list = getBannedWords(userId ?? null)
  if (!list.length) return ''
  const pairs = list.map(w => (w.replace ? `${w.word}→${w.replace}` : w.word)).join('、')
  return `\n【屏蔽词红线】严禁在输出中出现以下词汇（有箭头请用右侧词替代，无箭头请换安全表达）：${pairs}`
}

async function runTextGenerate(instructions: string, prompt: string, opts: ModelOpts): Promise<string> {
  const model = await resolveTextModel(opts.model, opts.configId)
  const langDir = buildLanguageDirective(getContentLanguage())
  const agent = new Agent({
    id: 'lotus_writer_gen',
    name: '莲花短剧编剧引擎',
    instructions: [instructions, langDir, buildBannedWordsNote(opts.userId)].filter(Boolean).join('\n\n'),
    model,
  })
  const res = await agent.generate(prompt)
  return String(res?.text || '').trim()
}

/** 深度提取 AI SDK / Mastra / 中转站真实错误（保留 402 / Insufficient balance / 429 等关键信号） */
export function formatAiErrorMessage(err: any, fallback = 'AI 请求失败'): string {
  if (!err) return fallback
  const parts: string[] = []
  const seen = new Set<any>()
  const walk = (e: any, depth = 0) => {
    if (!e || depth > 4 || seen.has(e)) return
    seen.add(e)
    if (typeof e === 'string') {
      if (e.trim()) parts.push(e.trim())
      return
    }
    const status = e.statusCode ?? e.status ?? e.response?.status
    if (status) parts.push(`HTTP ${status}`)
    if (typeof e.message === 'string' && e.message.trim()) parts.push(e.message.trim())
    if (typeof e.responseBody === 'string' && e.responseBody.trim()) parts.push(e.responseBody.trim().slice(0, 300))
    if (e.data && typeof e.data === 'object') {
      const dm = e.data?.error?.message || e.data?.message
      if (typeof dm === 'string' && dm.trim()) parts.push(dm.trim())
    }
    if (e.lastError) walk(e.lastError, depth + 1)
    if (e.cause) walk(e.cause, depth + 1)
    if (e.error) walk(e.error, depth + 1)
  }
  walk(err)
  const joined = [...new Set(parts)].join(' | ')
  return joined || fallback
}

export async function createWriterTextStream(
  instructions: string,
  prompt: string,
  opts: ModelOpts,
): Promise<{ textStream: AsyncIterable<string>; getStreamError: () => any }> {
  const model = await resolveTextModel(opts.model, opts.configId)
  const langDir = buildLanguageDirective(getContentLanguage())
  const agent = new Agent({
    id: 'lotus_writer_stream',
    name: '莲花短剧流式编剧引擎',
    instructions: [instructions, langDir, buildBannedWordsNote(opts.userId)].filter(Boolean).join('\n\n'),
    model,
  })
  let capturedError: any = null
  const streamRes = await agent.stream(prompt, {
    onError: ({ error }: any) => {
      capturedError = error
    },
  } as any)

  async function* wrappedStream() {
    if (streamRes?.fullStream) {
      for await (const part of streamRes.fullStream as AsyncIterable<any>) {
        if (part?.type === 'text-delta') {
          const delta = part.payload?.text ?? part.textDelta ?? part.text ?? ''
          if (delta) yield String(delta)
        } else if (part?.type === 'error') {
          capturedError = part.payload?.error ?? part.error ?? part.payload ?? new Error('流式生成失败')
          throw capturedError
        }
      }
      if (capturedError) throw capturedError
      return
    }
    for await (const chunk of streamRes.textStream) {
      if (chunk) yield chunk
    }
    if (capturedError) throw capturedError
  }

  return {
    textStream: wrappedStream(),
    getStreamError: () => capturedError,
  }
}

/** 1. 立项启动：从灵感 / 小说 / 拉片文本生成「故事圣经」 */
export async function generateStoryBible(params: {
  dramaTitle: string
  dramaStyle?: string
  sourceMode: string
  sourceText: string
  genreTrack: string
  targetAudience?: string
  episodeCount: number
  episodeDuration: number
  paywallEpisode: number
  structureTemplate?: string
}, opts: ModelOpts): Promise<StoryBiblePayload> {
  const modeDesc: Record<string, string> = {
    idea: '根据用户的一句话脑洞/灵感，扩写为商业级爆款短剧立项方案',
    novel: '根据用户提供的小说/长文本，提炼主线冲突与核心人物，改编为强节奏商业短剧立项方案',
    reference: '拆解用户提供的参考文本叙事结构，进行原创换壳改编（保留爽感节奏，完全原创角色与故事）',
    blank: '围绕剧名与赛道方向，快速搭建一套高质量短剧故事圣经初稿',
  }

  const instructions = `你是中国短剧行业顶级总编剧与制片策划，精通抖音/红果/海外短剧爆款公式，并且深谙 AI 视频生成的可拍性要求。
你的任务是：${modeDesc[params.sourceMode] || modeDesc.idea}。

严格输出纯 JSON 对象（不要输出任何解释文字、不要 markdown 以外的多余文本），字段结构如下：
{
  "logline": "一句话核心卖点（40-80字，包含主角反差身份+核心冲突+强爽点预期）",
  "worldview": "世界观与核心设定（120-250字，交代时代背景、核心规则、阶层/势力冲突）",
  "targetAudience": "目标受众与情绪定位（如：20-40岁都市女性，主打极致打脸与情感拉扯）",
  "characters": [
    {
      "name": "角色姓名（2-4字，有辨识度）",
      "role": "定位（男主/女主/核心反派/关键配角）",
      "motivation": "核心欲望与行动动机",
      "personality": "性格底色与反差面",
      "catchphrase": "专属口癖或标志性说话风格",
      "appearance": "外貌特征（年龄感、五官、体态、气质，便于AI生图）",
      "styling": "标志性妆造穿搭（发型、服装、配饰，便于AI生图）",
      "relation": "与主角的关系"
    }
  ],
  "scenes": [
    {
      "location": "核心场景地点名（简洁唯一）",
      "time": "日/夜/黄昏",
      "prompt": "空间陈设、年代质感、视觉焦点（便于AI生图）",
      "lighting": "光影与氛围色调"
    }
  ],
  "props": [
    {
      "name": "关键道具名（0-4个真正推动剧情的信物/证据/武器）",
      "type": "信物/文件/武器/装饰/日常",
      "description": "纯物理外观描写（材质、颜色、形状、磨损细节）",
      "storyRole": "在剧情中的反转或线索作用"
    }
  ],
  "foreshadowing": [
    {
      "content": "伏笔内容（悬念/秘密/信物线索）",
      "setupEpisode": 1,
      "payoffEpisode": 10,
      "status": "open"
    }
  ]
}

要求：
- 角色设计 4-6 位（主配角分明，反派要有明确压迫感），外貌与妆造足够具体可直接用于 AI 角色设定图；
- 核心场景 4-6 个，高频复用降低画面割裂；
- 关键道具 2-4 个（宁缺毋滥，必须直接推动剧情）；
- 伏笔 3-5 条，分布在第 1 集到第 ${params.episodeCount} 集之间，且至少有一条在付费卡点集（第 ${params.paywallEpisode} 集）引爆。`

  const prompt = `剧名：${params.dramaTitle}
视觉画风：${params.dramaStyle || '写实影视'}
短剧赛道：${params.genreTrack}
目标集数：${params.episodeCount} 集（单集约 ${params.episodeDuration} 秒，付费卡点第 ${params.paywallEpisode} 集）
${params.targetAudience ? `受众要求：${params.targetAudience}` : ''}
${params.structureTemplate ? `参考节奏模板：\n${params.structureTemplate}` : ''}

【用户原始素材/灵感】
${params.sourceText || `围绕剧名《${params.dramaTitle}》和「${params.genreTrack}」赛道创作爆款短剧`}`

  const text = await runTextGenerate(instructions, prompt, opts)
  const parsed = extractJsonFromText<any>(text)

  const characters: BibleCharacter[] = (Array.isArray(parsed.characters) ? parsed.characters : []).map((c: any, i: number) => ({
    id: uid('char', i),
    name: String(c.name || `角色${i + 1}`).trim(),
    role: String(c.role || '配角').trim(),
    motivation: String(c.motivation || '').trim(),
    personality: String(c.personality || '').trim(),
    catchphrase: String(c.catchphrase || '').trim(),
    appearance: String(c.appearance || '').trim(),
    styling: String(c.styling || '').trim(),
    relation: String(c.relation || '').trim(),
    syncedCharacterId: null,
  }))

  const scenes: BibleScene[] = (Array.isArray(parsed.scenes) ? parsed.scenes : []).map((s: any, i: number) => ({
    id: uid('scene', i),
    location: String(s.location || `场景${i + 1}`).trim(),
    time: String(s.time || '日').trim(),
    prompt: String(s.prompt || '').trim(),
    lighting: String(s.lighting || '').trim(),
    syncedSceneId: null,
  }))

  const props: BibleProp[] = (Array.isArray(parsed.props) ? parsed.props : []).map((p: any, i: number) => ({
    id: uid('prop', i),
    name: String(p.name || `道具${i + 1}`).trim(),
    type: String(p.type || '信物').trim(),
    description: String(p.description || '').trim(),
    storyRole: String(p.storyRole || '').trim(),
    syncedPropId: null,
  }))

  const foreshadowing: BibleForeshadowing[] = (Array.isArray(parsed.foreshadowing) ? parsed.foreshadowing : []).map((f: any, i: number) => ({
    id: uid('clue', i),
    content: String(f.content || '').trim(),
    setupEpisode: Math.max(1, Number(f.setupEpisode) || 1),
    payoffEpisode: Math.max(1, Number(f.payoffEpisode) || params.paywallEpisode || params.episodeCount),
    status: f.status === 'resolved' ? 'resolved' : 'open',
  })).filter((f: BibleForeshadowing) => f.content)

  return {
    sourceMode: params.sourceMode,
    sourceText: params.sourceText,
    logline: String(parsed.logline || '').trim(),
    genreTrack: params.genreTrack,
    targetAudience: String(parsed.targetAudience || params.targetAudience || '').trim(),
    episodeCount: params.episodeCount,
    episodeDuration: params.episodeDuration,
    paywallEpisode: params.paywallEpisode,
    worldview: String(parsed.worldview || '').trim(),
    characters,
    scenes,
    props,
    foreshadowing,
    structureTemplate: params.structureTemplate,
  }
}

/** 2. 批量生成分集大纲 & 节拍板（带每集情绪强度评分） */
export async function generateEpisodeBeats(params: {
  dramaTitle: string
  bible: StoryBiblePayload
  startEpisode: number
  count: number
  existingBeats?: BeatInput[]
}, opts: ModelOpts): Promise<BeatInput[]> {
  const { bible, startEpisode, count } = params
  const endEpisode = startEpisode + count - 1

  const charSummary = (bible.characters || [])
    .map(c => `- ${c.name}（${c.role}）：${c.personality || ''}；动机：${c.motivation || ''}`)
    .join('\n')
  const clueSummary = (bible.foreshadowing || [])
    .map(f => `- [EP${f.setupEpisode}埋→EP${f.payoffEpisode}收] ${f.content}`)
    .join('\n')
  const prevSummary = (params.existingBeats || [])
    .filter(b => b.episodeNumber < startEpisode)
    .slice(-5)
    .map(b => `EP${b.episodeNumber}《${b.title}》：${b.summary || b.twist || b.conflict || ''}`)
    .join('\n')

  const instructions = `你是爆款短剧分集大纲总控编剧。请为指定集数区间生成结构化「短剧节拍板」。
每集必须遵循商业短剧四拍法则：
1. hook（前3秒黄金钩子）：强画面冲击或劲爆台词开场，瞬间留住观众
2. conflict（核心冲突升级）：双方正面交锋、危机压迫或信息差拉扯
3. twist（反转/爽点爆发）：反杀打脸、身份揭露或情感高甜/高虐爆发
4. cliffhanger（集尾卡点悬念）：截断在最高张力瞬间，逼迫观众点下一集
5. emotionScore（1-100 整数）：本集情绪/爽点强度评分。全剧应呈波浪式上升，付费卡点集（第 ${bible.paywallEpisode || 10} 集）需达到峰值（90-98）。

严格输出纯 JSON 数组，每项结构：
[
  {
    "episodeNumber": ${startEpisode},
    "title": "6-12字抓眼球分集标题",
    "hook": "前3秒开场钩子（30-60字）",
    "conflict": "核心冲突与推进（50-100字）",
    "twist": "本集反转或爽点（40-80字）",
    "cliffhanger": "集尾卡点画面与悬念（30-60字）",
    "summary": "一句剧情梗概（供后续集数做前情记忆，40-70字）",
    "emotionScore": 78,
    "isPaywall": false
  }
]`

  const prompt = `剧名：《${params.dramaTitle}》
赛道：${bible.genreTrack || '短剧'} | 总规划：${bible.episodeCount || 10} 集 | 单集时长：${bible.episodeDuration || 90} 秒 | 付费卡点：第 ${bible.paywallEpisode || 10} 集
一句话卖点：${bible.logline || ''}
世界观：${bible.worldview || ''}
${bible.structureTemplate ? `节奏结构模板：${bible.structureTemplate}` : ''}

【核心角色】
${charSummary || '（按剧情自然展开）'}

【伏笔计划】
${clueSummary || '（自然铺陈悬念）'}

${prevSummary ? `【前情已规划集数】\n${prevSummary}\n` : ''}
${bible.sourceMode === 'novel' && bible.sourceText ? `【原著素材参考（节选）】\n${bible.sourceText.slice(0, 4000)}\n` : ''}

请一次性生成第 ${startEpisode} 集到第 ${endEpisode} 集（共 ${count} 集）的完整分集节拍板 JSON 数组。`

  const text = await runTextGenerate(instructions, prompt, opts)
  const arr = extractJsonFromText<any[]>(text)
  if (!Array.isArray(arr)) throw new Error('分集大纲生成格式异常，请重试')

  return arr.slice(0, count).map((item, idx) => {
    const epNum = Number(item.episodeNumber) || (startEpisode + idx)
    return {
      episodeNumber: epNum,
      title: String(item.title || `第 ${epNum} 集`).trim(),
      hook: String(item.hook || '').trim(),
      conflict: String(item.conflict || '').trim(),
      twist: String(item.twist || '').trim(),
      cliffhanger: String(item.cliffhanger || '').trim(),
      summary: String(item.summary || '').trim(),
      emotionScore: Math.min(100, Math.max(20, Math.round(Number(item.emotionScore) || 70))),
      isPaywall: Boolean(item.isPaywall) || epNum === (bible.paywallEpisode || 10),
    }
  })
}

/** 3. 构建流式写单集剧本的 Instructions 与 Prompt（注入故事圣经 + 前情记忆链 + 伏笔提醒） */
export function buildEpisodeScriptStreamPrompt(params: {
  dramaTitle: string
  dramaStyle?: string
  bible: StoryBiblePayload
  beat: BeatInput
  prevBeats: BeatInput[]
  extraInstruction?: string
}) {
  const { bible, beat, prevBeats } = params
  const duration = bible.episodeDuration || 90
  const targetChars = Math.round((duration / 60) * 500) // 与拆镜标尺 500字/分钟 对齐
  const minChars = Math.max(260, Math.round(targetChars * 0.82))
  const maxChars = Math.round(targetChars * 1.12)

  const chars = (bible.characters || [])
    .map(c => `- ${c.name}（${c.role}）：${c.personality || ''}${c.catchphrase ? `；口癖：${c.catchphrase}` : ''}`)
    .join('\n')
  const scenes = (bible.scenes || [])
    .map(s => `- ${s.location}（${s.time}）：${s.prompt}`)
    .join('\n')
  const activeClues = (bible.foreshadowing || [])
    .filter(f => f.setupEpisode === beat.episodeNumber || f.payoffEpisode === beat.episodeNumber)
    .map(f => `- [${f.setupEpisode === beat.episodeNumber ? '本集埋设伏笔' : '本集回收伏笔'}] ${f.content}`)
    .join('\n')
  const memoryChain = prevBeats
    .slice(-3)
    .map(b => `第${b.episodeNumber}集《${b.title}》：${b.summary || b.cliffhanger || b.twist || ''}`)
    .join('\n')

  const instructions = `你是顶级短剧主笔编剧，写出的剧本既具备极强网感与情绪张力，又严格适配 AI 分镜与 AI 视频生成工作流。

【标准剧本格式（必须严格遵守，供下游一键拆镜）】
- 场景头独占一行：## S1 | 内景 · 地点名 | 日（编号从 S1 递增，内景/外景，地点尽量复用故事圣经里的场景名）
- 动作描写：自然段落，只写观众肉眼可见的动作、微表情、道具交互，禁止写“镜头推近/特写/运镜”等摄影术语
- 对白：角色名：（神态/语气）台词内容（短句有力、口语化、有潜台词，每句尽量不超过 20 字）
- 旁白/内心戏：旁白：内容 或 角色名（OS）：内容
- 节奏与字数（硬红线）：本集目标时长 ${duration} 秒（按 500 字/分钟 换算），去空白正文总字数必须严格控制在 **${minChars}～${maxChars} 字**（严禁超过 ${maxChars + 50} 字！动作描写每段 1-2 句，宁可精炼紧凑也绝不注水），拆分为 2～3 个紧凑场景。
- AI 可拍性要求：每个动作画面清晰具象、单场景同框核心人物尽量不超过 3 人，避免无法视觉化的长篇心理独白。

直接输出标准格式剧本正文，不要输出“好的，这是为您创作的剧本”等任何前后废话。`

  const prompt = `剧名：《${params.dramaTitle}》（视觉风格：${params.dramaStyle || '影视写实'}｜赛道：${bible.genreTrack || '短剧'}）
一句话卖点：${bible.logline || ''}
世界观：${bible.worldview || ''}

【人物小传（严格保持人设与口癖一致）】
${chars || '（按剧情展开）'}

【可复用核心场景】
${scenes || '（按剧情设定清晰地点）'}

${memoryChain ? `【前情提要（必须无缝承接上一集结尾卡点）】\n${memoryChain}\n` : ''}
${activeClues ? `【本集伏笔任务（必须体现）】\n${activeClues}\n` : ''}

【本集节拍蓝图 · 第 ${beat.episodeNumber} 集《${beat.title}》${beat.isPaywall ? ' ★付费卡点集' : ''}】
- 前3秒钩子：${beat.hook || '强冲突直接开场'}
- 核心冲突：${beat.conflict || '双方矛盾迅速升级'}
- 反转/爽点：${beat.twist || '出人意料的反击或揭示'}
- 集尾卡点：${beat.cliffhanger || '定格在强悬念瞬间'}
${params.extraInstruction ? `\n【编剧补充要求】\n${params.extraInstruction}` : ''}

请开始创作第 ${beat.episodeNumber} 集完整标准剧本：`

  return { instructions, prompt }
}

/** 4. 划词精修流式 Prompt */
export function buildSelectionRefinePrompt(params: {
  selectedText: string
  fullScript: string
  action: string
  customInstruction?: string
  bible?: StoryBiblePayload | null
}) {
  const actionMap: Record<string, string> = {
    add_conflict: '大幅增强这段戏的戏剧冲突与情绪压迫感，让人物对抗更尖锐，保留原有剧情走向与人物名称。',
    colloquial: '将台词改得极具短剧网感与口语化，删掉书面语和废话，短句有力、朗朗上口、有潜台词。',
    add_twist: '在这一段中加入一个出人意料但合情合理的小反转或反杀金句，拉高爽感。',
    tighten: '极致压缩节奏，删去拖沓铺垫，用更短的动作与更狠的台词加快推进速度。',
    expand_visual: '强化视觉细节、肢体微表情与道具动作描写，让画面极度具象，更适合 AI 直接生图与生视频。',
    banned_words: '全面排查并替换可能触发内容审核的敏感词/暴力血腥/违规擦边词，保持原剧情情绪张力不变。',
    custom: params.customInstruction || '按编剧要求精修润色选中片段。',
  }

  const instructions = `你是资深短剧精修编剧。你只负责改写用户选中的剧本片段。
硬性要求：
1. 严格保持标准剧本格式（场景头 ## Sx | ...、动作自然段、角色名：（神态）台词）。
2. 只输出改写后的替换片段正文，绝对不要输出解释、前缀、引号或前后未选中的上下文。
3. 严格保持角色姓名与前后文剧情连贯。`

  const charHint = params.bible?.characters?.length
    ? `角色参考：${params.bible.characters.map(c => `${c.name}(${c.personality || c.role})`).join('；')}\n`
    : ''

  const prompt = `${charHint}【精修目标】
${actionMap[params.action] || actionMap.custom}
${params.customInstruction && params.action !== 'custom' ? `补充说明：${params.customInstruction}` : ''}

【整集上下文参考（不要重复输出上下文）】
${params.fullScript.slice(0, 3000)}

【需要改写的选中片段】
${params.selectedText}

请直接输出改写后的片段：`

  return { instructions, prompt }
}

/** 5. 剧本医生：5 维量化诊断（含 AI 视频可拍性评分）+ 原文定位可采纳建议 */
export async function diagnoseEpisodeScript(params: {
  dramaTitle: string
  episodeNumber: number
  script: string
  beat?: BeatInput | null
  bible?: StoryBiblePayload | null
}, opts: ModelOpts): Promise<ScriptDiagnosisResult> {
  const instructions = `你是短剧平台过稿审核主编 + AI 影视制片监制。请对单集短剧剧本进行专业 5 维量化诊断，并给出可直接“一键替换”的精准修改建议。

5 个维度（每项 0-100 分）：
1. hook：前3秒留存钩子（开头是否瞬间抓人、进入冲突）
2. conflict：冲突与爽点密度（是否每15-20秒有情绪波动，无水戏）
3. dialogue：台词网感与口语化（是否短促有力、符合人设、无书面腔）
4. cliffhanger：集尾卡点强度（结尾是否留下逼迫追更的强悬念）
5. filmability：AI 视频可拍性（画面是否具象可视、单场景人物是否精简、有无难以 AI 呈现的抽象心理或复杂多人混战）

严格输出纯 JSON 对象：
{
  "overallScore": 82,
  "verdict": "一句话总评（25-45字，直击最大亮点与最急需改的痛点）",
  "dimensions": {
    "hook": { "score": 85, "label": "前3秒钩子", "comment": "简评" },
    "conflict": { "score": 78, "label": "冲突爽点", "comment": "简评" },
    "dialogue": { "score": 82, "label": "台词网感", "comment": "简评" },
    "cliffhanger": { "score": 80, "label": "集尾卡点", "comment": "简评" },
    "filmability": { "score": 86, "label": "AI可拍性", "comment": "简评" }
  },
  "issues": [
    {
      "dimension": "hook|conflict|dialogue|cliffhanger|filmability",
      "severity": "high|medium|low",
      "quote": "必须从原剧本中逐字复制的一句或一小段原文（10-80字，便于前端精确定位替换）",
      "issue": "问题诊断（20-40字）",
      "suggestion": "修改方向（20-40字）",
      "replacement": "可直接替换 quote 的优化后剧本片段（保持标准格式）"
    }
  ]
}

要求：issues 给出 3-6 条最高价值的诊断建议，其中至少 1 条针对 AI 视频可拍性（若确实存在可优化处），且每条 quote 必须严格出自原剧本。`

  const prompt = `剧名：《${params.dramaTitle}》 第 ${params.episodeNumber} 集
${params.beat ? `本集预期钩子：${params.beat.hook || ''}\n本集预期卡点：${params.beat.cliffhanger || ''}\n` : ''}
【待诊断剧本正文】
${params.script}`

  const text = await runTextGenerate(instructions, prompt, opts)
  const parsed = extractJsonFromText<any>(text)
  const clamp = (n: any, d = 75) => Math.min(100, Math.max(0, Math.round(Number(n) || d)))
  const dims = parsed.dimensions || {}

  return {
    overallScore: clamp(parsed.overallScore, 78),
    verdict: String(parsed.verdict || '剧本整体结构清晰，可进一步强化开场钩子与卡点张力。').trim(),
    dimensions: {
      hook: { score: clamp(dims.hook?.score), label: dims.hook?.label || '前3秒钩子', comment: String(dims.hook?.comment || '') },
      conflict: { score: clamp(dims.conflict?.score), label: dims.conflict?.label || '冲突爽点', comment: String(dims.conflict?.comment || '') },
      dialogue: { score: clamp(dims.dialogue?.score), label: dims.dialogue?.label || '台词网感', comment: String(dims.dialogue?.comment || '') },
      cliffhanger: { score: clamp(dims.cliffhanger?.score), label: dims.cliffhanger?.label || '集尾卡点', comment: String(dims.cliffhanger?.comment || '') },
      filmability: { score: clamp(dims.filmability?.score), label: dims.filmability?.label || 'AI可拍性', comment: String(dims.filmability?.comment || '') },
    },
    issues: (Array.isArray(parsed.issues) ? parsed.issues : []).map((it: any) => ({
      dimension: ['hook', 'conflict', 'dialogue', 'cliffhanger', 'filmability'].includes(it.dimension) ? it.dimension : 'conflict',
      severity: ['high', 'medium', 'low'].includes(it.severity) ? it.severity : 'medium',
      quote: String(it.quote || '').trim(),
      issue: String(it.issue || '').trim(),
      suggestion: String(it.suggestion || '').trim(),
      replacement: String(it.replacement || '').trim(),
    })).filter((it: DiagnosisIssue) => it.issue),
  }
}

/** 6. 写完单集自动提炼前情提要 + 反推四拍蓝图与标题（滚动记忆链 + 新增空白集自动回填） */
export async function extractEpisodeMetadataFromScript(script: string, opts: ModelOpts): Promise<{
  title: string
  hook: string
  conflict: string
  twist: string
  cliffhanger: string
  summary: string
  emotionScore: number
}> {
  const instructions = `你是短剧总编剧助理。请根据已生成的单集剧本正文，提炼出结构化元数据。
严格输出纯 JSON 对象（不要任何多余文字）：
{
  "title": "6-12字抓眼球分集标题（如：城头设局，一枪定乾坤）",
  "hook": "开场前3秒抓人钩子（25-55字）",
  "conflict": "本集核心冲突与对抗（40-80字）",
  "twist": "本集反转或爽点爆发（35-70字）",
  "cliffhanger": "集尾卡点画面与悬念（25-55字）",
  "summary": "50-90字前情提要（重点保留关键事件结果、人物关系变化与集尾悬念，供下集衔接）",
  "emotionScore": 82
}`
  const text = await runTextGenerate(instructions, script.slice(0, 4500), opts)
  const parsed = extractJsonFromText<any>(text)
  return {
    title: String(parsed.title || '').trim().slice(0, 30),
    hook: String(parsed.hook || '').trim(),
    conflict: String(parsed.conflict || '').trim(),
    twist: String(parsed.twist || '').trim(),
    cliffhanger: String(parsed.cliffhanger || '').trim(),
    summary: String(parsed.summary || '').replace(/\s+/g, ' ').trim().slice(0, 180),
    emotionScore: Math.min(100, Math.max(30, Math.round(Number(parsed.emotionScore) || 75))),
  }
}

/** 兼容旧调用：仅提取前情提要 */
export async function summarizeEpisodeForMemory(script: string, opts: ModelOpts): Promise<string> {
  const meta = await extractEpisodeMetadataFromScript(script, opts)
  return meta.summary
}

/** 7. 爆款拉片拆解：从参考文本提炼可复用的叙事结构模板 */
export async function deconstructScriptTemplate(params: {
  sourceText: string
  name?: string
  genreTrack?: string
}, opts: ModelOpts) {
  const instructions = `你是短剧爆款拉片分析师。请拆解用户提供的参考剧本/故事片段，抽离出不含原剧情专有名词的通用叙事结构模板，供新剧换壳复用。
严格输出纯 JSON：
{
  "name": "模板名称（8-16字）",
  "genreTrack": "赛道分类（如：重生逆袭/霸总甜宠/都市爽剧/古风权谋/都市悬疑/AI漫剧）",
  "description": "一句话说明这套结构为什么能爆（30-60字）",
  "structure": {
    "hookFormula": "开篇前3秒钩子公式",
    "pacingCurve": "整剧节奏推进曲线",
    "cliffhangerStyle": "集尾卡点设计手法",
    "dialogueStyle": "台词与情绪风格"
  }
}`

  const prompt = `${params.name ? `建议模板名：${params.name}\n` : ''}${params.genreTrack ? `建议赛道：${params.genreTrack}\n` : ''}
【参考文本】
${params.sourceText.slice(0, 6000)}`

  const text = await runTextGenerate(instructions, prompt, opts)
  const parsed = extractJsonFromText<any>(text)
  return {
    name: String(parsed.name || params.name || '自定义爆款拉片模板').trim(),
    genreTrack: String(parsed.genreTrack || params.genreTrack || '都市爽剧').trim(),
    description: String(parsed.description || '').trim(),
    structure: {
      hookFormula: String(parsed.structure?.hookFormula || '').trim(),
      pacingCurve: String(parsed.structure?.pacingCurve || '').trim(),
      cliffhangerStyle: String(parsed.structure?.cliffhangerStyle || '').trim(),
      dialogueStyle: String(parsed.structure?.dialogueStyle || '').trim(),
    },
  }
}

/** 8. 新建项目：AI 帮起爆款短剧名（强绑定视觉风格题材，返回 6 个带赛道与一句话卖点的候选） */
export async function suggestProjectTitles(params: {
  description?: string
  style?: string
  styleDesc?: string
  hint?: string
  excludeTitles?: string[]
  count?: number
}, opts: ModelOpts): Promise<Array<{ title: string; track: string; tagline: string }>> {
  const count = Math.min(8, Math.max(4, Number(params.count) || 6))
  const styleRule = params.style
    ? `硬性约束：所有 ${count} 个剧名、赛道与卖点必须 100% 契合视觉风格「${params.style}」${params.styleDesc ? `（${params.styleDesc}）` : ''}对应的时代背景、世界观与题材气质（如古风画风只起古风权谋/宅斗/穿越/武侠剧名，仙侠/国漫只起修仙/玄幻/热血漫剧名，赛博/科幻只起科幻/机甲/末世剧名，现代写实只起都市/悬疑/商战/甜宠剧名，严禁跑偏到不搭界的题材）。`
    : ''
  const instructions = `短剧爆款起名专家。${styleRule}
输出纯 JSON 数组，不要任何多余文字或解释，共 ${count} 项：
[{"title":"4-9字爆款剧名(无书名号)","track":"2-4字赛道","tagline":"15-26字一句话卖点"}]`

  const prompt = [
    params.style ? `选定视觉风格：${params.style}${params.styleDesc ? ` — ${params.styleDesc}` : ''}` : '',
    params.description ? `用户构思/简介：${params.description}` : '用户尚未填写简介，请完全紧扣上述视觉风格构思 6 个差异化的高点击同题材剧名',
    params.hint ? `用户当前输入的关键词/草稿名：${params.hint}` : '',
    params.excludeTitles?.length ? `请避开以下已生成过的剧名：${params.excludeTitles.join('、')}` : '',
  ].filter(Boolean).join('\n')

  const text = await runTextGenerate(instructions, prompt, opts)
  const arr = extractJsonFromText<any[]>(text)
  if (!Array.isArray(arr)) throw new Error('AI 返回剧名格式异常，请重试')

  return arr.slice(0, count).map((it: any) => ({
    title: String(it.title || '').replace(/[《》]/g, '').trim(),
    track: String(it.track || '热门短剧').trim().slice(0, 8),
    tagline: String(it.tagline || '').trim().slice(0, 80),
  })).filter(it => it.title)
}

/** 9. 立项向导：结合项目名称、简介与赛道，AI 快速帮写 3 套高差异化故事灵感/核心梗概 */
export async function suggestStoryIdeas(params: {
  dramaTitle: string
  dramaDescription?: string
  dramaStyle?: string
  genreTrack?: string
  hint?: string
  excludeAngles?: string[]
  count?: number
}, opts: ModelOpts): Promise<Array<{ angle: string; hookTitle: string; idea: string }>> {
  const count = Math.min(4, Math.max(3, Number(params.count) || 3))
  const instructions = `你是爆款短剧策划。紧扣剧名《${params.dramaTitle}》，快速输出 ${count} 套切入方向截然不同的短剧核心梗概。
严格只输出紧凑纯 JSON 数组（禁止任何多余说明）：
[{"angle":"4-5字方向","hookTitle":"8-14字看点","idea":"70-105字精炼梗概：主角反差+开局危机+核心底牌+爽点目标"}]`

  const prompt = [
    `剧名：《${params.dramaTitle}》`,
    params.dramaDescription ? `项目简介：${params.dramaDescription}` : '',
    params.dramaStyle ? `视觉画风：${params.dramaStyle}` : '',
    params.genreTrack ? `选定赛道：${params.genreTrack}` : '',
    params.hint ? `用户补充关键词：${params.hint}` : '',
    params.excludeAngles?.length ? `请避开已给出过的切入方向：${params.excludeAngles.join('、')}` : '',
  ].filter(Boolean).join('\n')

  const text = await runTextGenerate(instructions, prompt, opts)
  const arr = extractJsonFromText<any[]>(text)
  if (!Array.isArray(arr)) throw new Error('AI 返回故事灵感格式异常，请重试')

  return arr.slice(0, count).map((it: any) => ({
    angle: String(it.angle || '爆款方向').trim().slice(0, 10),
    hookTitle: String(it.hookTitle || '').trim().slice(0, 32),
    idea: String(it.idea || '').trim(),
  })).filter(it => it.idea)
}

/** 屏蔽词安全清洗（供保存草稿或流式结束后可选调用） */
export function sanitizeScriptBannedWords(text: string, userId: number | null) {
  return applyBannedWords(text, getBannedWords(userId))
}
