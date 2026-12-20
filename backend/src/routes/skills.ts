/**
 * 技能管理路由 — 全部经 Mastra Workspace API 读写
 * 文件操作 jail 在 backend/workspace/ 目录内
 * 登录用户读写自己的私有副本（workspace/user-skills/<userId>/），不影响其他用户；
 * 共享技能（workspace/skills/）只在未登录（独立版/桌面版）时可直接改
 */
import { Hono } from 'hono'
import type { AuthVariables } from '../middleware/auth.js'
import { success, badRequest } from '../utils/response.js'
import {
  readWorkspaceText,
  refreshSkillWorkspaces,
  removeUserSkillFiles,
  scanUserSkillIds,
  sharedSkillFile,
  skillFileCandidates,
  skillsManagerWorkspace,
  userSkillFile,
} from '../agents/skills.js'

const app = new Hono<{ Variables: AuthVariables }>()
const fsm = () => skillsManagerWorkspace.filesystem!
const LANGS = ['zh', 'en', 'ja', 'ko']
const normalizeLang = (v?: string) => (v && LANGS.includes(v) ? v : 'zh')
const SKILL_ID_SEGMENT = /^[a-z0-9-]+$/
const isValidSkillId = (id: string) => !!id && id.split('/').every(seg => SKILL_ID_SEGMENT.test(seg))
const skillIdFromPath = (p: string) => decodeURIComponent(p.slice('/api/v1/skills/'.length))

function parseFrontmatter(raw: string) {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(raw)?.[1] || ''
  return {
    name: /^name:\s*(.+)$/m.exec(fm)?.[1]?.trim() || '',
    description: /^description:\s*(.+)$/m.exec(fm)?.[1]?.trim() || '',
  }
}

/** 技能是否存在：共享基础版或该用户私有基础版 */
async function skillExists(id: string, userId: number | null) {
  if (await fsm().exists(sharedSkillFile(id))) return true
  return !!userId && await fsm().exists(userSkillFile(userId, id))
}

// GET /skills?lang= — 共享技能 + 当前用户自建技能；名称/描述取有效版本的 frontmatter
app.get('/', async (c) => {
  const userId = c.get('userId')
  const lang = normalizeLang(c.req.query('lang'))
  const metas = await skillsManagerWorkspace.skills?.list() || []
  const ids = metas.map(meta => meta.path.replace(/^skills\//, ''))
  if (userId) {
    for (const id of scanUserSkillIds(userId)) if (!ids.includes(id)) ids.push(id)
  }
  const out = []
  for (const id of ids) {
    const meta = metas.find(m => m.path === `skills/${id}`)
    let name = meta?.name || id.split('/').pop() || id
    let description = meta?.description || ''
    for (const candidate of skillFileCandidates(id, lang, userId)) {
      const raw = await readWorkspaceText(candidate)
      if (!raw) continue
      const fm = parseFrontmatter(raw)
      if (fm.name) name = fm.name
      if (fm.description) description = fm.description
      break
    }
    out.push({ id, name, description })
  }
  return success(c, out)
})

// GET /skills/:id?lang= — 有效内容（raw，含 frontmatter 供编辑）
// lang 非 zh 且无该语言文件时回退基础版内容并标记 is_default=true（前端提示「跟随中文」）
app.get('/*', async (c) => {
  const userId = c.get('userId')
  const id = skillIdFromPath(c.req.path)
  const lang = normalizeLang(c.req.query('lang'))
  if (!isValidSkillId(id) || !await skillExists(id, userId)) return badRequest(c, '技能不存在')
  let content = ''
  let usedPath = ''
  for (const candidate of skillFileCandidates(id, lang, userId)) {
    const raw = await readWorkspaceText(candidate)
    if (raw != null) { content = raw; usedPath = candidate; break }
  }
  const variantExists = lang !== 'zh' && usedPath.endsWith(`SKILL.${lang}.md`)
  return success(c, { id, lang, content, is_default: lang !== 'zh' && !variantExists })
})

// PUT /skills/:id?lang= — 登录用户写私有副本；未登录写共享文件（基础版变更需刷新技能缓存）
app.put('/*', async (c) => {
  const userId = c.get('userId')
  const id = skillIdFromPath(c.req.path)
  const body = await c.req.json()
  const lang = normalizeLang(c.req.query('lang') ?? body.lang)
  if (!isValidSkillId(id) || !await skillExists(id, userId)) return badRequest(c, '技能不存在')
  if (userId) {
    await fsm().writeFile(userSkillFile(userId, id, lang), body.content, { recursive: true })
    return success(c)
  }
  await fsm().writeFile(sharedSkillFile(id, lang), body.content, { recursive: true })
  // 目录 mtime 不会因文件内容编辑而更新（APFS），显式刷新技能缓存；语言变体直读无需刷新
  if (lang === 'zh') await refreshSkillWorkspaces()
  return success(c)
})

// POST /skills — 新建技能（登录用户建在自己名下，只对自己生效）
app.post('/', async (c) => {
  const userId = c.get('userId')
  const body = await c.req.json()
  const { id, description } = body
  if (!id) return badRequest(c, 'Skill id 必填')
  // Mastra 技能规范：frontmatter name 必须与目录名一致，且只允许小写字母/数字/连字符
  if (!isValidSkillId(String(id))) {
    return badRequest(c, 'Skill id 每段只能包含小写字母、数字和连字符')
  }
  if (await skillExists(id, userId)) return badRequest(c, '技能已存在')

  const name = String(id).split('/').pop()
  const content = `---
name: ${name}
description: ${description || ''}
---

# ${name}

Write your skill content here.
`
  if (userId) {
    await fsm().writeFile(userSkillFile(userId, id), content, { recursive: true, overwrite: false })
    return success(c, { id, name, description: description || '' })
  }
  await fsm().writeFile(sharedSkillFile(id), content, { recursive: true, overwrite: false })
  await refreshSkillWorkspaces()
  return success(c, { id, name, description: description || '' })
})

// DELETE /skills/:id — 登录用户：删自己的私有版本（自建技能即删除，共享技能即恢复默认）；
// 共享技能本身不允许普通用户删除
app.delete('/*', async (c) => {
  const userId = c.get('userId')
  const id = skillIdFromPath(c.req.path)
  if (!isValidSkillId(id)) return badRequest(c, '技能不存在')
  if (userId) {
    if (removeUserSkillFiles(userId, id)) return success(c)
    if (await fsm().exists(sharedSkillFile(id))) {
      return badRequest(c, '这是系统共享技能，不能删除；可以直接编辑，修改只对你自己生效')
    }
    return badRequest(c, '技能不存在')
  }
  if (!await fsm().exists(`skills/${id}`)) return badRequest(c, '技能不存在')
  await fsm().rmdir(`skills/${id}`, { recursive: true })
  await refreshSkillWorkspaces()
  return success(c)
})

export default app
