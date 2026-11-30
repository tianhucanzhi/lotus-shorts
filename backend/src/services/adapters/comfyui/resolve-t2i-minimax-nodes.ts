/**
 * MiniMax H3 文生图工作流节点识别
 * MiniMaxH3ImageConditioning + ResolutionSelector + PrimitiveString(user_prompt) + KSampler
 * 兼容带 TextGenerate 扩写 / ComfySwitch 的完整官方工作流（写入时强制走 user_prompt 分支）
 */
import type { Workflow } from './resolve-nodes.js'

export type ComfyT2IMinimaxNodeMap = {
  conditioning: string
  prompt: string
  sampler: string
  resolution?: string
  expandSwitch?: string
}

function linkTarget(input: unknown): string | null {
  if (Array.isArray(input) && input.length >= 1 && input[0] != null) {
    return String(input[0])
  }
  return null
}

function titleOf(node: any): string {
  return String(node?._meta?.title || node?.title || '')
}

function entriesOf(wf: Workflow) {
  return Object.entries(wf).filter(
    ([, n]) => n && typeof n === 'object' && typeof n.class_type === 'string',
  )
}

/** 从 prompt 链路回溯到可写 value 的 PrimitiveString* */
function findPromptPrimitive(wf: Workflow, startId: string | null): string | null {
  if (!startId || !wf[startId]) return null
  const visited = new Set<string>()
  const queue = [startId]
  const candidates: string[] = []

  while (queue.length) {
    const id = queue.shift()!
    if (visited.has(id) || !wf[id]) continue
    visited.add(id)
    const n = wf[id]
    const ct = String(n.class_type || '')

    if (/PrimitiveString/i.test(ct) && n.inputs?.value !== undefined) {
      candidates.push(id)
      continue
    }
    // Switch：优先看 on_false（原始 user_prompt），再看其余
    if (/ComfySwitch|Switch/i.test(ct)) {
      const preferred = linkTarget(n.inputs?.on_false)
      if (preferred) queue.unshift(preferred)
    }
    for (const v of Object.values(n.inputs || {})) {
      const t = linkTarget(v)
      if (t) queue.push(t)
    }
  }

  if (!candidates.length) return null
  const byTitle =
    candidates.find((id) => /user[_ ]?prompt|用户|input\s*text/i.test(titleOf(wf[id])))
    || candidates.find((id) => !/system|task[_ ]?prompt|扩写/i.test(titleOf(wf[id])))
  return byTitle || candidates[0]
}

export function resolveT2IMinimaxNodes(wf: Workflow): ComfyT2IMinimaxNodeMap {
  const entries = entriesOf(wf)

  const samplerEntry = entries.find(([, n]) => /^KSampler/i.test(n.class_type))
  if (!samplerEntry) {
    throw new Error('自动识别失败：未找到 KSampler。请导入 MiniMax H3 文生图 API 工作流。')
  }
  const [samplerId, sampler] = samplerEntry

  let conditioning =
    linkTarget(sampler.inputs?.positive)
    || entries.find(([, n]) => /MiniMaxH3ImageConditioning/i.test(n.class_type))?.[0]
    || null
  if (conditioning && !wf[conditioning]) conditioning = null
  if (!conditioning || !/MiniMaxH3ImageConditioning/i.test(wf[conditioning]?.class_type || '')) {
    throw new Error(
      '自动识别失败：未找到 MiniMaxH3ImageConditioning。请导入 MiniMax H3 Image 文生图工作流。',
    )
  }

  const promptFromLink = findPromptPrimitive(wf, linkTarget(wf[conditioning].inputs?.prompt))
  const promptByTitle = entries.find(
    ([, n]) =>
      /PrimitiveString/i.test(n.class_type || '')
      && /user[_ ]?prompt|用户|input\s*text/i.test(titleOf(n))
      && n.inputs?.value !== undefined,
  )?.[0]
  const promptId = promptFromLink || promptByTitle || null
  if (!promptId) {
    throw new Error(
      '自动识别失败：未找到可写提示词的 PrimitiveString（需连到 MiniMaxH3ImageConditioning.prompt，标题建议含 user_prompt）。',
    )
  }

  const resolutionId =
    linkTarget(wf[conditioning].inputs?.width)
      && wf[linkTarget(wf[conditioning].inputs?.width)!]?.class_type === 'ResolutionSelector'
      ? linkTarget(wf[conditioning].inputs?.width)!
      : entries.find(([, n]) => n.class_type === 'ResolutionSelector')?.[0] || null

  const expandSwitch = entries.find(
    ([, n]) =>
      /ComfySwitch/i.test(n.class_type || '')
      && (linkTarget(n.inputs?.on_false) === promptId || linkTarget(n.inputs?.on_true) !== null),
  )?.[0]

  return {
    conditioning,
    prompt: promptId,
    sampler: samplerId,
    resolution: resolutionId || undefined,
    expandSwitch: expandSwitch || undefined,
  }
}

export function toT2IMinimaxDisplayNodes(nodes: ComfyT2IMinimaxNodeMap): Record<string, string> {
  return {
    conditioning: nodes.conditioning,
    prompt: nodes.prompt,
    sampler: nodes.sampler,
    ...(nodes.resolution ? { resolution: nodes.resolution } : {}),
    ...(nodes.expandSwitch ? { expandSwitch: nodes.expandSwitch } : {}),
  }
}
