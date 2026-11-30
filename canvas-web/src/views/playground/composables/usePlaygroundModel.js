import { ref, computed } from 'vue'
import { getModelByName, getModelByFullName, getModelTypes, getModelPage, getOpenAIModels } from '@/api'
import { getLocalCategoryData, getLocalModel } from '@/api/localCatalog'
import { getLotusCategoryData, getLotusModel } from '@/lotus/catalog.js'
import { getCatalogMode } from '@/config'
import { map2list } from '@/utils/tools'
import { i18n } from '@/locales'

/** 无莲花配置且无 /sys/model 时：本地预设 + /v1/models */
const buildFallbackCategories = async () => {
  const lotus = await getLotusCategoryData().catch(() => [])
  if (Array.isArray(lotus) && lotus.length) return lotus

  const local = getLocalCategoryData()
  let remote = []
  try {
    remote = await getOpenAIModels()
  } catch {
    return local
  }
  if (!remote.length) return local

  const known = new Set()
  for (const cat of local) {
    for (const factory of cat.factories || []) {
      for (const m of factory.models || []) known.add(m.name)
    }
  }
  const extras = remote.filter((m) => m?.name && !known.has(m.name))
  if (!extras.length) return local

  const gatewayName = i18n.global.t('runtime.catalog.otherFactory')
  const chatType = '1'
  const chatLabel = i18n.global.t('runtime.catalog.typeLabels.1')
  const next = local.map((cat) => ({ ...cat, factories: [...(cat.factories || [])] }))
  let chat = next.find((c) => c.type === chatType)
  if (!chat) {
    chat = { name: chatLabel, type: chatType, factories: [] }
    next.unshift(chat)
  }
  chat.factories = [
    { name: gatewayName, models: extras.map((m) => ({ ...m, type: chatType, enable: true })) },
    ...chat.factories,
  ]
  return next
}

export function usePlaygroundModel() {
  const modelNames = ref([])
  const selectedModelName = ref('')
  const modelsCache = ref({})
  const allCategory = ref([])
  const cascaderValue = ref(null)
  const showModelDrawer = ref(false)
  const modelSearchQuery = ref('')
  const activeModelType = ref('all')
  const drawerWidth = computed(() => window.innerWidth < 640 ? '100%' : 520)

  const MODEL_TYPE_TAG = {
    '1': { labelKey: 'playground.model.typeChat', type: 'info' },
    '2': { labelKey: 'playground.model.typeImage', type: 'success' },
    '3': { labelKey: 'playground.model.typeVideo', type: 'warning' },
  }

  const modelTypeLabel = (type) => {
    const first = String(type || '').split(',')[0].trim()
    const labelKey = MODEL_TYPE_TAG[first]?.labelKey
    return labelKey ? i18n.global.t(labelKey) : i18n.global.t('playground.model.other')
  }

  const modelTypeTagType = (type) => {
    const first = String(type || '').split(',')[0].trim()
    return MODEL_TYPE_TAG[first]?.type || 'default'
  }

  const filteredModelGroups = computed(() => {
    const query = modelSearchQuery.value.toLowerCase().trim()
    const typeFilter = activeModelType.value

    const factoryMap = {}
    const seen = new Set()
    for (const cat of allCategory.value) {
      if (typeFilter !== 'all' && cat.type !== typeFilter) continue
      for (const factory of cat.factories) {
        for (const model of factory.models) {
          if (query && !model.name.toLowerCase().includes(query)
              && !(model.fullName || '').toLowerCase().includes(query)
              && !(model.factory || '').toLowerCase().includes(query)) continue
          const key = model.factory || i18n.global.t('playground.model.other')
          const dedupKey = `${key}:${model.name}`
          if (seen.has(dedupKey)) continue
          seen.add(dedupKey)
          if (!factoryMap[key]) factoryMap[key] = []
          factoryMap[key].push(model)
        }
      }
    }
    return Object.entries(factoryMap).map(([factory, models]) => ({ factory, models }))
  })

  const loadSingleModel = async (modelName) => {
    if (modelsCache.value[modelName]) {
      return modelsCache.value[modelName]
    }
    // 1) 莲花本系统已配置模型（含完整 endpoints / modelSchema）
    const lotus = await getLotusModel(modelName).catch(() => null)
    if (lotus) {
      modelsCache.value[modelName] = lotus
      return lotus
    }
    // 2) 官方直连：本地厂商预设
    if (getCatalogMode() === 'official') {
      const local = getLocalModel(modelName)
      if (local) modelsCache.value[modelName] = local
      return local
    }
    // 3) Huobao /sys/model；失败再回落本地同名预设
    try {
      let res = await getModelByName(modelName)
      if (!res) res = await getModelByFullName(modelName)
      if (res) {
        modelsCache.value[modelName] = res
        return res
      }
    } catch (error) {
      console.warn(`Load model ${modelName} via /sys/model failed:`, error)
    }
    const local = getLocalModel(modelName)
    if (local) modelsCache.value[modelName] = local
    return local
  }

  const loadCategoryData = async () => {
    // 优先：莲花设置里已启用的 text/image/video 模型
    try {
      const lotus = await getLotusCategoryData()
      if (Array.isArray(lotus) && lotus.length) {
        allCategory.value = lotus
        return
      }
    } catch (error) {
      console.warn('[catalog] 读取莲花 ai-configs 失败', error)
    }

    if (getCatalogMode() === 'official') {
      allCategory.value = getLocalCategoryData()
      return
    }
    try {
      const [types, modelPageData] = await Promise.all([
        getModelTypes(),
        getModelPage({ size: 1000, current: 1, enable: true }),
      ])
      if (!types || typeof types !== 'object' || !modelPageData) {
        allCategory.value = await buildFallbackCategories()
        return
      }
      const typesList = map2list(types)
      if (!typesList.length) {
        allCategory.value = await buildFallbackCategories()
        return
      }
      const allModels = (modelPageData.records || [])
        .filter((m) => !(m.comingSoon && !m.enable))
        .sort((a, b) => {
          const ta = a.launchTime || ''
          const tb = b.launchTime || ''
          if (ta !== tb) return tb.localeCompare(ta)
          return String(b.createTime || '').localeCompare(String(a.createTime || ''))
        })

      const newCategories = []
      for (const type of typesList) {
        const typeModels = allModels.filter((m) =>
          String(m.type || '').split(',').map((t) => t.trim()).includes(String(type.value)))
        if (typeModels.length > 0) {
          const factoryMap = {}
          typeModels.forEach((model) => {
            const factory = model.factory || i18n.global.t('playground.model.other')
            if (!factoryMap[factory]) factoryMap[factory] = []
            factoryMap[factory].push(model)
          })

          newCategories.push({
            name: type.label,
            type: type.value,
            factories: Object.entries(factoryMap).map(([name, models]) => ({ name, models })),
          })
        }
      }
      allCategory.value = newCategories.length ? newCategories : await buildFallbackCategories()
    } catch (error) {
      console.warn('[catalog] 网关 /sys/model 不可用，回退莲花配置 / 本地目录', error)
      try {
        allCategory.value = await buildFallbackCategories()
      } catch (fallbackError) {
        allCategory.value = getLocalCategoryData()
        console.error('加载分类数据失败:', fallbackError)
      }
    }
  }

  return {
    modelNames,
    selectedModelName,
    modelsCache,
    allCategory,
    cascaderValue,
    showModelDrawer,
    modelSearchQuery,
    activeModelType,
    drawerWidth,
    modelTypeLabel,
    modelTypeTagType,
    filteredModelGroups,
    loadSingleModel,
    loadCategoryData
  }
}
