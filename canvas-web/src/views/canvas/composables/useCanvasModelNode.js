import { i18n } from '@/locales'
import { CANVAS_NODE_TYPES } from '../constants/nodeTypes.js'
import { getWorkflowPreset } from '../constants/workflowPresets.js'
import { useModelRunner } from '../../../composables/useModelRunner.js'
import { getProviderForModel } from '@/config/providers/index.js'
import { getProviderApiKey } from '@/utils/apiKeySession.js'
import { isServerRunMode } from '@/api/canvasServer.js'
import {
  DEFAULT_REFERENCE_IMAGE_LIMIT,
  getReferenceImageLimit,
  getVideoReferenceInfo,
  referenceImageLimitMessage,
} from '@/utils/referenceImages.js'

const t = (key, args) => i18n.global.t(key, args)

const textFieldCandidates = ['prompt', 'input', 'text', 'query']

const setBoundValue = (params, key, value) => {
  if (!key || value === undefined || value === null || value === '') return params
  return { ...params, [key]: value }
}

const fileToDataUrl = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(reader.result)
  reader.onerror = () => reject(reader.error)
  reader.readAsDataURL(file)
})

/**
 * 从上游图片节点解析可传输的图片来源：
 * URL 直出 / {url} 对象 / {b64_json} base64 → data URL / 本地上传 localFile → data URL。
 * 解析不到返回空串（blob: 本地对象地址不能作为请求参数下发）。
 */
const resolveUpstreamImage = async (payload) => {
  const firstResult = payload.parsedResults?.[0]
  if (typeof firstResult === 'string' && !firstResult.startsWith('blob:')) return firstResult
  if (firstResult && typeof firstResult === 'object') {
    const url = firstResult.url || firstResult.image_url
    if (url && !String(url).startsWith('blob:')) return url
    if (firstResult.b64_json) {
      return `data:${firstResult.mimeType || 'image/png'};base64,${firstResult.b64_json}`
    }
  }
  if (payload.localFile instanceof File) {
    try { return await fileToDataUrl(payload.localFile) } catch { return '' }
  }
  const fallback = payload.url || ''
  return fallback.startsWith('blob:') ? '' : fallback
}

export function applyCanvasInputBindings(params, bindings, inputs) {
  if (!bindings || typeof bindings !== 'object') return params
  let next = { ...params }
  // 首帧与参考图绑定并存（wan3.0 全能模型）：官方接口两字段互斥，
  // 同传必报 InvalidParameter，按上游图片数量分流——1 张 = 首帧模式（文生图→图生视频），
  // ≥2 张 = 全部参考图模式，二选一下发
  if (bindings.sourceImage && bindings.sourceImages && inputs.images.length > 0) {
    if (inputs.images.length === 1) {
      next = setBoundValue(next, bindings.sourceImage, inputs.images[0])
    } else {
      next = setBoundValue(next, bindings.sourceImages, inputs.images)
    }
    next = setBoundValue(next, bindings.sourceVideo, inputs.video)
    return next
  }
  next = setBoundValue(next, bindings.sourceImage, inputs.images[0])
  next = setBoundValue(next, bindings.lastFrameImage, inputs.images[1])
  next = setBoundValue(next, bindings.sourceImages, inputs.images)
  next = setBoundValue(next, bindings.sourceVideo, inputs.video)
  return next
}

function mergePromptIntoParams(params, prompt) {
  if (!prompt) return params
  const next = { ...params }
  const targetKey = textFieldCandidates.find((key) => Object.prototype.hasOwnProperty.call(next, key))
  if (targetKey) {
    next[targetKey] = prompt
    return next
  }
  if (Object.prototype.hasOwnProperty.call(next, 'messages')) {
    next.messages = JSON.stringify([{ role: 'user', content: prompt }], null, 2)
    return next
  }
  next.prompt = prompt
  return next
}

/** 流水线预设：把规范写入 system（chat）或前置到 prompt 字段 */
function injectSystemPrompt(params, systemPrompt) {
  if (!systemPrompt) return params
  const next = { ...params }
  if (Object.prototype.hasOwnProperty.call(next, 'messages')) {
    let messages = []
    try {
      const parsed = typeof next.messages === 'string' ? JSON.parse(next.messages) : next.messages
      messages = Array.isArray(parsed) ? parsed : []
    } catch {
      messages = []
    }
    if (!messages.some((item) => item?.role === 'system')) {
      messages = [{ role: 'system', content: systemPrompt }, ...messages]
    }
    next.messages = JSON.stringify(messages, null, 2)
    return next
  }
  const targetKey = textFieldCandidates.find((key) => Object.prototype.hasOwnProperty.call(next, key)) || 'prompt'
  const body = String(next[targetKey] || '').trim()
  next[targetKey] = body
    ? `${systemPrompt}\n\n---\n\n${body}`
    : systemPrompt
  return next
}

/** 上游文本节点正文：优先已生成结果，其次节点提示词 */
function resolveUpstreamText(payload = {}) {
  const first = payload.parsedResults?.[0]
  if (typeof first === 'string' && first.trim()) return first.trim()
  if (first && typeof first === 'object') {
    const text = first.text || first.content || first.output
    if (typeof text === 'string' && text.trim()) return text.trim()
  }
  const prompt = String(payload.prompt || '').trim()
  return prompt
}

/** 上游文稿 + 当前指令拼成最终用户提示（避免后者覆盖前者） */
function composeUserPrompt(upstreamTexts = [], prompt = '') {
  const parts = []
  for (const text of upstreamTexts) {
    const value = String(text || '').trim()
    if (value) parts.push(value)
  }
  const current = String(prompt || '').trim()
  if (current) parts.push(current)
  return parts.join('\n\n---\n\n')
}

function mergeImageIntoParams(params, imageUrl) {
  if (!imageUrl) return params
  const next = { ...params }
  // 数组型多图字段（images，或声明为 images 类型的 image 字段）追加写入，
  // 避免多个上游图片节点 last-write-wins 互相覆盖
  const arrayKey = ['images', 'image'].find(
    (key) => Object.prototype.hasOwnProperty.call(next, key) && Array.isArray(next[key]),
  )
  if (arrayKey) {
    next[arrayKey] = next[arrayKey].includes(imageUrl) ? next[arrayKey] : [...next[arrayKey], imageUrl]
    return next
  }
  const targetKey = ['image', 'image_url', 'input_image', 'reference_image'].find((key) =>
    Object.prototype.hasOwnProperty.call(next, key)
  )
  next[targetKey || 'image_url'] = imageUrl
  return next
}

// 视频节点参考图按参考模式映射:首帧→first_frame 系,首尾帧→首帧+last_frame 系(有序),
// 全能参考→images/reference 系;探测失败回退写入 image_urls（Real-API / Seedance 约定）
function mergeVideoImagesIntoParams(params, images, videoRefInfo) {
  if (!images.length) return params
  if (videoRefInfo && videoRefInfo.mode !== 'text') {
    const next = { ...params }
    if (videoRefInfo.mode === 'reference' && videoRefInfo.referenceField) {
      next[videoRefInfo.referenceField.key] = [...images]
      return next
    }
    if (videoRefInfo.firstKey) next[videoRefInfo.firstKey] = images[0]
    if (videoRefInfo.mode === 'firstlast' && videoRefInfo.lastKey && images[1]) {
      next[videoRefInfo.lastKey] = images[1]
    }
    return next
  }
  const next = { ...params }
  const existing = Array.isArray(next.image_urls) ? next.image_urls.filter(Boolean) : []
  next.image_urls = [...new Set([...existing, ...images])]
  return next
}

// inputBindings 显式声明时的参考图容量:sourceImage=1 + lastFrameImage=1 + sourceImages=images 字段上限；
// sourceImage 与 sourceImages 并存时两者互斥分流(单图→首帧,多图→参考集),取 max 而非相加
function bindingsImageCapacity(bindings, fields) {
  if (!bindings || typeof bindings !== 'object') return null
  const imagesMax = () => {
    const imagesField = (fields || []).find((f) => String(f?.type || '').toLowerCase() === 'images')
    const max = Number(imagesField?.max ?? imagesField?.limit)
    return Number.isFinite(max) && max > 0 ? Math.floor(max) : DEFAULT_REFERENCE_IMAGE_LIMIT
  }
  let capacity = 0
  if (bindings.sourceImage && bindings.sourceImages) {
    capacity = Math.max(1, imagesMax())
    return capacity
  }
  if (bindings.sourceImage) capacity += 1
  if (bindings.lastFrameImage) capacity += 1
  if (bindings.sourceImages) capacity += imagesMax()
  return capacity > 0 ? capacity : null
}

export function useCanvasModelNode({
  getIncomingNodes,
  updateNodePayload,
  materializeCanvasResults,
  detachResultOwnership,
  getNestedValue,
}) {
  const { resumeModelTask, runModel } = useModelRunner({ getNestedValue })

  // imageLimit:目标模型的参考图上限(由 schema image/images 字段推断),超出的上游图片忽略并计数;
  // videoRefInfo:视频节点的参考模式(首帧/首尾帧/全能参考),决定图片写入哪些字段
  const collectUpstreamParams = async (node, baseParams = {}, inputBindings = null, imageLimit = Infinity, videoRefInfo = null) => {
    let params = { ...baseParams }
    const incoming = getIncomingNodes(node.id)
    const inputs = { images: [], video: '' }
    const sourceResults = []
    const upstreamTexts = []
    const isVideoNode = node.type === CANVAS_NODE_TYPES.VIDEO
    const isImageNode = node.type === CANVAS_NODE_TYPES.IMAGE
    let droppedImages = 0

    for (const item of incoming) {
      const source = item.node
      if (!source) continue
      const payload = source.data?.payload || {}
      if (source.type === CANVAS_NODE_TYPES.TEXT) {
        // 收集上游文稿（剧本/大纲等），稍后与当前节点指令拼接；此处不直接写 prompt，避免被覆盖
        const text = resolveUpstreamText(payload)
        if (text) upstreamTexts.push(text)
      }
      if (source.type === CANVAS_NODE_TYPES.IMAGE) {
        const imageUrl = await resolveUpstreamImage(payload)
        if (imageUrl) {
          if (inputs.images.length >= imageLimit) {
            droppedImages += 1
          } else {
            inputs.images.push(imageUrl)
            // 视频节点延迟到循环后按参考模式映射(首帧/尾帧有序),非视频节点沿用通用合并
            if (!inputBindings && !isVideoNode) params = mergeImageIntoParams(params, imageUrl)
          }
        }
      }
      if (source.type === CANVAS_NODE_TYPES.VIDEO) {
        const firstResult = payload.parsedResults?.[0]
        const videoUrl = typeof firstResult === 'string'
          ? firstResult
          : firstResult?.url || firstResult?.video_url || payload.url
        inputs.video = videoUrl || inputs.video
        if (!inputBindings && videoUrl) params.video_url = videoUrl
      }
      if (payload.result) {
        sourceResults.push(payload.result)
      }
    }

    // 图片/视频节点本地点传的参考图，接在连线图片之后一并参与生成
    if (isVideoNode || isImageNode) {
      const uploads = Array.isArray(node.data?.payload?.uploadedReferences)
        ? node.data.payload.uploadedReferences
        : []
      for (const ref of uploads) {
        if (!ref) continue
        const imageUrl = await resolveUpstreamImage({
          url: ref.url,
          localFile: ref.localFile,
        })
        if (!imageUrl) continue
        if (inputs.images.length >= imageLimit) {
          droppedImages += 1
        } else {
          inputs.images.push(imageUrl)
          if (!inputBindings && isImageNode) params = mergeImageIntoParams(params, imageUrl)
        }
      }
    }

    // 聚合所有上游结果：单上游时仍是对象（与旧行为一致），多上游时为数组，
    // 避免原先 last-write-wins 互相覆盖导致结果丢失。
    if (sourceResults.length === 1) params.source_result = sourceResults[0]
    else if (sourceResults.length > 1) params.source_results = sourceResults

    // 视频节点无显式绑定时,按参考模式把有序图片列表映射到首帧/尾帧/参考字段
    if (!inputBindings && isVideoNode) {
      params = mergeVideoImagesIntoParams(params, inputs.images, videoRefInfo)
    }

    return {
      params: applyCanvasInputBindings(params, inputBindings, inputs),
      droppedImages,
      upstreamTexts,
    }
  }

  const validateRequiredFields = (fields, params) => {
    const missing = fields
      .filter((field) => field.required)
      .filter((field) => {
        const value = params[field.key]
        if (Array.isArray(value)) return value.length === 0
        return value === undefined || value === null || value === ''
      })
      .map((field) => field.label || field.key)

    if (missing.length) {
      throw new Error(t('canvas.run.missingRequired', { fields: missing.join(t('canvas.run.fieldSep')) }))
    }
  }

  const runCanvasModelNode = async ({
    node,
    apiKey,
    apiBaseUrl,
    modelData,
    formData,
    selectedEndpoint,
    inputTransformSchema,
    requestTypeSchema,
    asyncModeSchema,
    outputSchema,
    inputBindingsSchema,
    videoModes,
    schemaFields,
    applyInputTransform,
    signal,
    onTaskSubmitted,
  }) => {
    if (!node) throw new Error(t('canvas.run.selectNode'))
    // 官方直连模式的模型按厂商取 Key（设置页配置）；网关模式用全局 Key。
    // 服务端执行模式下 Key 在服务端（settings 表），本地无 Key 不拦截
    const nodeProvider = getProviderForModel(modelData || {})
    const nodeProviderKey = nodeProvider ? getProviderApiKey(nodeProvider.id) : ''
    if (!apiKey && !nodeProviderKey && !(await isServerRunMode())) {
      throw new Error(nodeProvider
        ? t('canvas.run.configureProviderKey', { provider: nodeProvider.label })
        : t('canvas.run.createOrSelectKey'))
    }
    if (!modelData?.name) throw new Error(t('canvas.run.selectModel'))

    // 参考图上限:图片节点 image=1 / images=max;视频节点按参考模式
    // (文生=0 / 首帧=1 / 首尾帧=2 / 全能参考=max),显式 inputBindings 优先,探测失败回退通用推断
    const isVideoNode = node.type === CANVAS_NODE_TYPES.VIDEO
    const videoRefInfo = isVideoNode ? getVideoReferenceInfo(schemaFields, videoModes) : null
    let imageLimit
    if (isVideoNode) {
      imageLimit = bindingsImageCapacity(inputBindingsSchema, schemaFields)
        ?? (videoRefInfo.mode !== 'text' || videoRefInfo.declared
          ? videoRefInfo.limit
          : getReferenceImageLimit(schemaFields))
    } else {
      imageLimit = getReferenceImageLimit(schemaFields)
    }
    const { params: upstreamParams, droppedImages, upstreamTexts } = await collectUpstreamParams(
      node, formData, inputBindingsSchema, imageLimit, videoRefInfo,
    )
    if (droppedImages > 0) {
      window.$message?.warning(referenceImageLimitMessage(imageLimit, droppedImages))
    }
    // 连线文本节点的生成结果（如剧本）自动并入；当前节点提示词作为指令追加，不再覆盖上游
    // 用户提示词单独快照：结果只进 parsedResults，禁止回写到 payload.prompt（否则 Dock 会只剩结果）
    const userPrompt = String(node.data?.payload?.prompt || '')
    const workflow = getWorkflowPreset(node.data?.payload?.workflow)
    const assetKind = node.data?.payload?.assetKind
    const selfAssetText = assetKind ? resolveUpstreamText(node.data?.payload || {}) : ''

    let composedPrompt
    let reviseSystemPrompt = ''
    if (assetKind && selfAssetText) {
      // 资产节点修订：以本节点正文为底稿 + 用户修改指令；不拼父级整包提取稿，避免串改其他资产
      const kindLabel = assetKind === 'scene'
        ? t('canvas.assets.scene')
        : assetKind === 'prop'
          ? t('canvas.assets.prop')
          : t('canvas.assets.character')
      reviseSystemPrompt = t('canvas.assets.reviseSystem', { kind: kindLabel })
      composedPrompt = composeUserPrompt(
        [`【${t('canvas.assets.currentLabel', { kind: kindLabel })}】\n${selfAssetText}`],
        userPrompt || t('canvas.assets.reviseDefaultHint'),
      )
    } else {
      // 流水线节点允许空指令：仅靠上游正文 + system 规范即可生成
      composedPrompt = composeUserPrompt(
        upstreamTexts || [],
        userPrompt || (workflow ? t('canvas.workflows.defaultUserHint') : ''),
      )
    }
    let mergedParams = mergePromptIntoParams(upstreamParams, composedPrompt)
    if (reviseSystemPrompt) {
      mergedParams = injectSystemPrompt(mergedParams, reviseSystemPrompt)
    } else if (workflow?.systemPrompt) {
      mergedParams = injectSystemPrompt(mergedParams, workflow.systemPrompt)
    }
    validateRequiredFields(schemaFields, mergedParams)
    detachResultOwnership?.(node.id)
    updateNodePayload?.(node.id, { params: mergedParams })

    const runResult = await runModel({
      apiKey,
      apiBaseUrl,
      modelData,
      formData: mergedParams,
      selectedEndpoint,
      inputTransformSchema,
      requestTypeSchema,
      asyncModeSchema,
      outputSchema,
      applyInputTransform,
      signal,
      onTaskSubmitted,
    })

    if (!runResult.pending) {
      materializeCanvasResults?.(node.id, runResult)
      // 防御：结果只落在 parsedResults；强制保留 Dock 中的用户原指令
      updateNodePayload?.(node.id, { prompt: userPrompt })
    }
    return runResult
  }

  return {
    collectUpstreamParams,
    resumeModelTask,
    runCanvasModelNode,
  }
}
