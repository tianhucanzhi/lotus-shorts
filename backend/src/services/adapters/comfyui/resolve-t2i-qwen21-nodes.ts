/**
 * Qwen Image 2.1 文生图工作流节点识别
 * TextEncodeQwenImage21 + ResolutionSelector + ComfySwitch(on_false=user prompt) + KSampler
 * 写入时强制关闭扩写开关，把提示词写进 switch.on_false（字符串）或 PrimitiveString.value
 */
import type { Workflow } from './resolve-nodes.js'

export type ComfyT2IQwen21NodeMap = {
  encode: string
  prompt: string
  promptField: 'on_false' | 'value'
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

export function resolveT2IQwen21Nodes(wf: Workflow): ComfyT2IQwen21NodeMap {
  const entries = entriesOf(wf)

  const samplerEntry = entries.find(([, n]) => /^KSampler/i.test(n.class_type))
  if (!samplerEntry) {
    throw new Error('自动识别失败：未找到 KSampler。请导入 Qwen Image 2.1 文生图 API 工作流。')
  }
  const [samplerId, sampler] = samplerEntry

  let encode =
    linkTarget(sampler.inputs?.positive)
    || entries.find(([, n]) => /TextEncodeQwenImage21/i.test(n.class_type))?.[0]
    || null
  if (encode && !wf[encode]) encode = null
  if (!encode || !/TextEncodeQwenImage21/i.test(wf[encode]?.class_type || '')) {
    throw new Error(
      '自动识别失败：未找到 TextEncodeQwenImage21。请导入 Qwen Image 2.1 文生图工作流。',
    )
  }

  const promptLink = linkTarget(wf[encode].inputs?.prompt)
  let promptId: string | null = null
  let promptField: 'on_false' | 'value' = 'on_false'

  if (promptLink && wf[promptLink]) {
    const n = wf[promptLink]
    const ct = String(n.class_type || '')
    // PreviewAny → Switch：继续往上找
    if (/PreviewAny/i.test(ct)) {
      const src = linkTarget(n.inputs?.source)
      if (src && wf[src]) {
        promptId = src
      }
    } else {
      promptId = promptLink
    }
  }

  if (promptId && /ComfySwitch|Switch/i.test(wf[promptId]?.class_type || '')) {
    const sw = wf[promptId]
    if (typeof sw.inputs?.on_false === 'string') {
      promptField = 'on_false'
    } else {
      const prim = linkTarget(sw.inputs?.on_false)
      if (prim && /PrimitiveString/i.test(wf[prim]?.class_type || '') && wf[prim]?.inputs?.value !== undefined) {
        promptId = prim
        promptField = 'value'
      } else {
        promptField = 'on_false'
      }
    }
  } else if (promptId && /PrimitiveString/i.test(wf[promptId]?.class_type || '') && wf[promptId]?.inputs?.value !== undefined) {
    promptField = 'value'
  } else {
    // 回退：找带 on_false 字符串的 Switch，或 PrimitiveString
    const switchWithStr = entries.find(
      ([, n]) =>
        /ComfySwitch|Switch/i.test(n.class_type || '')
        && typeof n.inputs?.on_false === 'string',
    )?.[0]
    const prim = entries.find(
      ([, n]) =>
        /PrimitiveString/i.test(n.class_type || '')
        && n.inputs?.value !== undefined
        && !/system/i.test(titleOf(n)),
    )?.[0]
    promptId = switchWithStr || prim || null
    promptField = switchWithStr ? 'on_false' : 'value'
  }

  if (!promptId) {
    throw new Error(
      '自动识别失败：未找到可写提示词节点（ComfySwitch.on_false 或 PrimitiveString.value）。',
    )
  }

  const latentId = linkTarget(sampler.inputs?.latent_image)
  const resolutionId =
    (latentId && linkTarget(wf[latentId]?.inputs?.width)
      && wf[linkTarget(wf[latentId].inputs.width)!]?.class_type === 'ResolutionSelector'
      ? linkTarget(wf[latentId].inputs.width)
      : null)
    || entries.find(([, n]) => n.class_type === 'ResolutionSelector')?.[0]
    || null

  const expandSwitch = entries.find(
    ([, n]) =>
      /ComfySwitch/i.test(n.class_type || '')
      && n.inputs?.switch !== undefined,
  )?.[0]

  return {
    encode,
    prompt: promptId,
    promptField,
    sampler: samplerId,
    resolution: resolutionId || undefined,
    expandSwitch: expandSwitch || undefined,
  }
}

export function toT2IQwen21DisplayNodes(nodes: ComfyT2IQwen21NodeMap): Record<string, string> {
  return {
    encode: nodes.encode,
    prompt: `${nodes.prompt}.${nodes.promptField}`,
    sampler: nodes.sampler,
    ...(nodes.resolution ? { resolution: nodes.resolution } : {}),
    ...(nodes.expandSwitch ? { expandSwitch: nodes.expandSwitch } : {}),
  }
}
