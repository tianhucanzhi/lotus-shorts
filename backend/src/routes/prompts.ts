/**
 * Agent prompt 管理路由 — 读写 workspace/prompts/<agent_type>[.<lang>].md
 * 文件操作 jail 在 backend/workspace/ 目录内（仿 skills 路由）
 * ?lang=en/ja/ko 读写语言变体；zh/缺省为基础版（历史行为）
 * 登录用户读写自己的私有副本（prompts/users/<userId>/），不影响其他用户；
 * 未登录（独立版/桌面版）沿用共享文件
 */
import { Hono } from 'hono'
import type { AuthVariables } from '../middleware/auth.js'
import { success, badRequest } from '../utils/response.js'
import { skillsManagerWorkspace } from '../agents/skills.js'
import { validAgentTypes, DEFAULT_PROMPTS } from '../agents/index.js'
import { loadAgentPromptFile, loadBasePromptFile, readOwnPromptFile, serializePromptFile, promptFilePath } from '../agents/prompts.js'

const app = new Hono<{ Variables: AuthVariables }>()
const fsm = () => skillsManagerWorkspace.filesystem!

const checkType = (type: string) => validAgentTypes.includes(type)
const LANGS = ['zh', 'en', 'ja', 'ko']
const normalizeLang = (v?: string) => (v && LANGS.includes(v) ? v : 'zh')

// GET /prompts — 列出全部 Agent 的 prompt 状态（基础版口径；name/model 只属于基础版）
app.get('/', async (c) => {
  const userId = c.get('userId')
  const list = await Promise.all(validAgentTypes.map(async (type) => {
    const file = await loadBasePromptFile(type, userId)
    const own = await readOwnPromptFile(type, null, userId)
    return {
      agent_type: type,
      name: file?.name || DEFAULT_PROMPTS[type].name,
      model: file?.model || '',
      is_default: !own,
    }
  }))
  return success(c, list)
})

// GET /prompts/:type?lang= — 有效内容（语言变体优先，缺失回退基础版，再缺失回退代码默认）
// is_default=true 表示当前用户在该语言下没有自己的文件（展示的是回退内容）
app.get('/:type', async (c) => {
  const type = c.req.param('type')
  if (!checkType(type)) return badRequest(c, '未知的 Agent 类型')
  const userId = c.get('userId')
  const lang = normalizeLang(c.req.query('lang'))
  const [file, base, own] = await Promise.all([
    loadAgentPromptFile(type, lang, userId),
    loadBasePromptFile(type, userId),
    readOwnPromptFile(type, lang, userId),
  ])
  if (file) {
    return success(c, {
      agent_type: type,
      lang,
      name: base?.name || file.name || DEFAULT_PROMPTS[type].name,
      model: base?.model || file.model,
      system_prompt: file.instructions,
      is_default: !own,
    })
  }
  return success(c, {
    agent_type: type,
    lang,
    name: DEFAULT_PROMPTS[type].name,
    model: '',
    system_prompt: DEFAULT_PROMPTS[type].instructions,
    is_default: true,
  })
})

// PUT /prompts/:type?lang= — 保存为 prompt 文件（lang 非 zh 写语言变体；model 只随基础版保存）
app.put('/:type', async (c) => {
  const type = c.req.param('type')
  if (!checkType(type)) return badRequest(c, '未知的 Agent 类型')
  const userId = c.get('userId')
  const body = await c.req.json()
  const lang = normalizeLang(c.req.query('lang') ?? body.lang)
  const instructions = String(body.system_prompt ?? '').trim()
  if (!instructions) return badRequest(c, 'system_prompt 必填')
  if (lang === 'zh') {
    const name = String(body.name || DEFAULT_PROMPTS[type].name)
    const model = String(body.model ?? '').trim()
    await fsm().writeFile(promptFilePath(type, null, userId), serializePromptFile({ name, model, instructions }), { recursive: true })
    return success(c, { agent_type: type, lang, name, model, is_default: false })
  }
  // 语言变体：model 不从变体读取，name 仅作展示；保留变体自己的 name（缺省用基础版/默认名）
  const base = await loadBasePromptFile(type, userId)
  const name = String(body.name || base?.name || DEFAULT_PROMPTS[type].name)
  await fsm().writeFile(promptFilePath(type, lang, userId), serializePromptFile({ name, model: '', instructions }), { recursive: true })
  return success(c, { agent_type: type, lang, name, is_default: false })
})

// POST /prompts/:type/reset?lang= — 删除当前用户该语言的文件，回退到共享默认
app.post('/:type/reset', async (c) => {
  const type = c.req.param('type')
  if (!checkType(type)) return badRequest(c, '未知的 Agent 类型')
  const userId = c.get('userId')
  const lang = normalizeLang(c.req.query('lang'))
  const path = promptFilePath(type, lang, userId)
  if (await fsm().exists(path)) await fsm().deleteFile(path)
  return success(c, { agent_type: type, lang, is_default: true })
})

export default app
