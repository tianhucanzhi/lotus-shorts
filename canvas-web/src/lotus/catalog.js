/**
 * 从莲花 ai_service_configs 生成画布模型目录（优先于画布本地预设）。
 * Real-API / OpenAI 兼容：文本 chat、图片 generations、视频 jobs。
 */
import {
  messagesField,
  temperatureField,
  maxTokensField,
  promptField,
  schema,
} from '../config/providers/_shared.js'
import { inferProviderFromModel, modelIconFile } from '../utils/modelIcon.js'

const TYPE_BY_SERVICE = {
  text: { type: '1', typeName: '对话' },
  image: { type: '2', typeName: '图片' },
  video: { type: '3', typeName: '视频' },
}

function authHeaders() {
  const headers = { Accept: 'application/json' }
  try {
    const token = localStorage.getItem('lotus:auth_token')
    if (token) headers.Authorization = `Bearer ${token}`
  } catch { /* ignore */ }
  return headers
}

async function fetchLotusJson(path) {
  const resp = await fetch(path, { credentials: 'same-origin', headers: authHeaders() })
  if (!resp.ok) return null
  const body = await resp.json().catch(() => null)
  if (!body) return null
  return body.data !== undefined ? body.data : body
}

function isActive(row) {
  if (!row) return false
  if (row.is_active === false || row.isActive === false) return false
  return true
}

function modelList(row) {
  const raw = row.model ?? row.models
  if (Array.isArray(raw)) return raw.map((m) => String(m || '').trim()).filter(Boolean)
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) return parsed.map((m) => String(m || '').trim()).filter(Boolean)
    } catch { /* ignore */ }
    return raw.split(/[,，\s]+/).map((m) => m.trim()).filter(Boolean)
  }
  return []
}

function resolveBrandProvider(name, configProvider) {
  const inferred = inferProviderFromModel(name)
  if (inferred) return inferred
  const p = String(configProvider || '').toLowerCase()
  // openai 兼容网关：模型名认不出时归 other（避免 kling / pixverse 被标成 OpenAI）
  if (!p || p === 'openai') return 'other'
  return p
}

function withBrandMeta(model, name, configProvider) {
  const brand = resolveBrandProvider(name, configProvider)
  // 分组/图标用品牌；configProvider 保留配置侧服务商（comfyui/ollama）供「本地」标签
  model.providerId = brand
  model.providerCode = brand
  model.configProvider = String(configProvider || '').toLowerCase()
  model.icon = modelIconFile(brand, name) || modelIconFile(configProvider, name) || ''
  return model
}

function chatModel(name, factory, configProvider) {
  const epPath = '/v1/chat/completions'
  return withBrandMeta({
    name,
    fullName: name,
    type: '1',
    typeName: '对话',
    factory,
    enable: true,
    source: 'lotus',
    endpoints: [{
      path: epPath,
      method: 'POST',
      contentType: 'JSON',
      responseMode: 'SYNC',
      capability: 'CHAT',
      protocolKey: 'openai-chat',
    }],
    modelSchema: schema({
      protocolKey: 'openai-chat',
      input: [messagesField, temperatureField(), maxTokensField()],
    }),
  }, name, configProvider)
}

/** Real-API gpt-image-2.5/2.6 / mai-image / nano-banana：图生图走 generations + image_urls（非 edits） */
function isGptImageUrlRefModel(name) {
  const m = String(name || '').toLowerCase()
  return (
    /^gpt-image-2\.(5|6)/i.test(m)
    || m.startsWith('mai-image-')
    || m.startsWith('nano-banana')
    || m === 'banana2'
  )
}

/** 官方 gpt-image 系：文生 generations，图生 edits */
function isGptImageEditModel(name) {
  const n = String(name || '')
  return /^gpt-image/i.test(n) && !isGptImageUrlRefModel(n)
}

function imageModel(name, factory, configProvider) {
  const genPath = '/v1/images/generations'
  const editPath = '/v1/images/edits'
  // Real-API 图：size 传比例（与主站 ImageCreate 一致），非像素
  const sizeOptions = [
    { value: '9:16', label: '9:16' },
    { value: '16:9', label: '16:9' },
    { value: '1:1', label: '1:1' },
  ]
  const sizeDefault = '1:1'

  // gpt-image-2.5 / 2.6-*（sunburst 等）：同一端点，参考图写入 image_urls
  if (isGptImageUrlRefModel(name)) {
    return withBrandMeta({
      name,
      fullName: name,
      type: '2',
      typeName: '图片',
      factory,
      enable: true,
      source: 'lotus',
      endpoints: [{
        path: genPath,
        method: 'POST',
        contentType: 'JSON',
        responseMode: 'SYNC',
        capability: 'IMAGE',
        protocolKey: 'openai-image',
        canvasModeLabel: '文生图/图生图',
      }],
      modelSchema: schema({
        protocolKey: 'openai-image',
        input: [
          promptField('A cute cat sitting on a windowsill'),
          {
            key: 'image_urls',
            label: '参考图',
            type: 'images',
            max: 16,
            description: '上游图片或上传参考图（公网 URL）',
          },
          { key: 'size', label: 'Size', type: 'select', defaultValue: sizeDefault, options: sizeOptions },
          { key: 'n', label: 'N', type: 'number', min: 1, max: 4, defaultValue: 1 },
        ],
        inputBindings: { sourceImages: 'image_urls' },
      }),
    }, name, configProvider)
  }

  // 其余 gpt-image：双端点，连参考图时自动切到 edits
  if (isGptImageEditModel(name)) {
    return withBrandMeta({
      name,
      fullName: name,
      type: '2',
      typeName: '图片',
      factory,
      enable: true,
      source: 'lotus',
      endpoints: [
        {
          path: genPath,
          method: 'POST',
          contentType: 'JSON',
          responseMode: 'SYNC',
          capability: 'IMAGE',
          protocolKey: 'openai-image',
          canvasModeLabel: '文生图',
        },
        {
          path: editPath,
          method: 'POST',
          contentType: 'formdata',
          responseMode: 'SYNC',
          capability: 'IMAGE',
          protocolKey: 'openai-image',
          canvasModeLabel: '图片编辑',
        },
      ],
      modelSchema: schema({
        protocolKey: 'openai-image',
        input: [
          promptField('A cute cat sitting on a windowsill'),
          { key: 'size', label: 'Size', type: 'select', defaultValue: sizeDefault, options: sizeOptions },
          { key: 'n', label: 'N', type: 'number', min: 1, max: 4, defaultValue: 1 },
        ],
        endpointSchemas: {
          [editPath]: schema({
            input: [
              promptField(),
              { key: 'image', label: '参考图', type: 'image', required: true },
              { key: 'size', label: 'Size', type: 'select', defaultValue: sizeDefault, options: sizeOptions },
              { key: 'n', label: 'N', type: 'number', min: 1, max: 4, defaultValue: 1 },
            ],
            inputBindings: { sourceImage: 'image' },
          }),
        },
      }),
    }, name, configProvider)
  }

  // 其他图片模型：默认文生图；仍挂 images 字段，便于 Real-API 兼容参考图
  return withBrandMeta({
    name,
    fullName: name,
    type: '2',
    typeName: '图片',
    factory,
    enable: true,
    source: 'lotus',
    endpoints: [{
      path: genPath,
      method: 'POST',
      contentType: 'JSON',
      responseMode: 'SYNC',
      capability: 'IMAGE',
      protocolKey: 'openai-image',
      canvasModeLabel: '文生图',
    }],
    modelSchema: schema({
      protocolKey: 'openai-image',
      input: [
        promptField('A cute cat sitting on a windowsill'),
        {
          key: 'image_urls',
          label: '参考图',
          type: 'images',
          max: 9,
          description: '可选；上游连线图片会写入此字段',
        },
        { key: 'size', label: 'Size', type: 'select', defaultValue: sizeDefault, options: sizeOptions },
        { key: 'n', label: 'N', type: 'number', min: 1, max: 4, defaultValue: 1 },
      ],
      inputBindings: { sourceImages: 'image_urls' },
    }),
  }, name, configProvider)
}

function videoModel(name, factory, configProvider) {
  const epPath = '/v1/videos/generations/jobs'
  return withBrandMeta({
    name,
    fullName: name,
    type: '3',
    typeName: '视频',
    factory,
    enable: true,
    source: 'lotus',
    endpoints: [{
      path: epPath,
      method: 'POST',
      contentType: 'JSON',
      responseMode: 'ASYNC',
      capability: 'VIDEO',
      protocolKey: 'async-video',
      query: {
        path: '/v1/videos/generations/jobs/{taskId}',
        method: 'GET',
        taskIdPath: 'job_id',
        statusPath: 'status',
        completedValues: ['success', 'succeeded', 'completed'],
        failedValues: ['failed', 'fail', 'cancelled', 'canceled'],
      },
    }],
    modelSchema: schema({
      protocolKey: 'async-video',
      input: [
        promptField(),
        {
          key: 'image_urls',
          label: '参考图',
          type: 'images',
          max: 9,
          description: '可选；上游连线图片会写入此字段（Real-API / Seedance 多模态参考）',
        },
        { key: 'duration', label: 'Duration', type: 'number', min: 2, max: 15, defaultValue: 5 },
        { key: 'resolution', label: 'Resolution', type: 'select', defaultValue: '720p', options: ['480p', '720p', '1080p'] },
        // Real-API 视频比例走 size（9:16 / 16:9 / 1:1）；码头以 aspect_ratio 展示比例图标
        {
          key: 'aspect_ratio',
          label: 'Aspect Ratio',
          type: 'select',
          defaultValue: '9:16',
          options: [
            { value: '9:16', label: '9:16' },
            { value: '16:9', label: '16:9' },
            { value: '1:1', label: '1:1' },
          ],
        },
      ],
      // 画布上游图片 → image_urls，与主站 openai-video / Real-API 约定一致
      inputBindings: { sourceImages: 'image_urls' },
      inputTransform: {
        prompt: '$${prompt}',
        duration: '$${duration}',
        resolution: '$${resolution}',
        size: '$${aspect_ratio}',
        image_urls: '$${image_urls}',
      },
      output: { type: 'video', path: 'data.0.url' },
    }),
  }, name, configProvider)
}

function buildModel(name, serviceType, factory, configProvider) {
  if (serviceType === 'image') return imageModel(name, factory, configProvider)
  if (serviceType === 'video') return videoModel(name, factory, configProvider)
  return chatModel(name, factory, configProvider)
}

function buildFromConfigs(rows) {
  const list = Array.isArray(rows) ? rows.filter(isActive) : []
  const modelsByName = Object.create(null)
  const buckets = {
    '1': { name: '对话', type: '1', factoryMap: Object.create(null) },
    '2': { name: '图片', type: '2', factoryMap: Object.create(null) },
    '3': { name: '视频', type: '3', factoryMap: Object.create(null) },
  }

  for (const row of list) {
    const serviceType = String(row.service_type || row.serviceType || 'text').toLowerCase()
    const meta = TYPE_BY_SERVICE[serviceType] || TYPE_BY_SERVICE.text
    const configProvider = String(row.provider || 'openai').toLowerCase()
    for (const name of modelList(row)) {
      if (modelsByName[name]) continue
      // 按模型真实厂商归组（勿用配置显示名，否则每个「莲花视频服务 · XXX」各成一类）
      const factory = resolveBrandProvider(name, configProvider)
      const model = buildModel(name, serviceType, factory, configProvider)
      modelsByName[name] = model
      const bucket = buckets[meta.type]
      ;(bucket.factoryMap[factory] = bucket.factoryMap[factory] || []).push(model)
    }
  }

  const categories = []
  for (const key of ['1', '2', '3']) {
    const bucket = buckets[key]
    const factories = Object.entries(bucket.factoryMap).map(([name, models]) => ({ name, models }))
    if (factories.length) categories.push({ name: bucket.name, type: bucket.type, factories })
  }

  return { categories, modelsByName, modelNames: Object.keys(modelsByName) }
}

let cache = null
let inflight = null

export function invalidateLotusCatalog() {
  cache = null
  inflight = null
}

// 模块热更新时丢掉旧分组（否则仍按配置名分类）
invalidateLotusCatalog()

/** 把莲花模型写入画布 catalog 覆盖，供 canvas-server collectModels 识别 */
async function syncLotusModelsToCanvasCatalog(modelsByName) {
  const records = Object.values(modelsByName || {})
  if (!records.length) return
  try {
    const { readCatalogOverrides, writeCatalogOverrides } = await import('../api/localCatalog.js')
    const o = readCatalogOverrides()
    const lotusNames = new Set(records.map((m) => m.name))
    const kept = (o.customModels || []).filter((m) => m?.source !== 'lotus' && !lotusNames.has(m.name))
    o.customModels = [
      ...kept,
      ...records.map((m) => ({ ...m, source: 'lotus', enable: true })),
    ]
    writeCatalogOverrides(o)
  } catch (error) {
    console.warn('[lotus/catalog] 同步到 canvas catalog 失败', error)
  }
}

export async function ensureLotusCatalog({ force = false } = {}) {
  if (!force && cache) return cache
  if (!force && inflight) return inflight
  inflight = (async () => {
    const configs = await fetchLotusJson('/api/v1/ai-configs')
    cache = buildFromConfigs(configs)
    await syncLotusModelsToCanvasCatalog(cache.modelsByName)
    try {
      window.__LOTUS_CANVAS_CATALOG__ = cache
    } catch { /* ignore */ }
    return cache
  })()
  try {
    return await inflight
  } finally {
    inflight = null
  }
}

export async function getLotusCategoryData() {
  const { categories } = await ensureLotusCatalog()
  return categories
}

export async function getLotusModel(name) {
  if (!name) return null
  const { modelsByName } = await ensureLotusCatalog()
  return modelsByName[name] || null
}

export function peekLotusModel(name) {
  return cache?.modelsByName?.[name] || null
}
