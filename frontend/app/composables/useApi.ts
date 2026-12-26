import { scheduleBalanceRefresh } from '~/composables/useRealApiBalance'

const BASE = '/api/v1'

const CONSUMPTION_POST_RE = /^\/(?:tasks(?:\/|$)|agent(?:\/|$)|writer(?:\/|$)|episodes\/\d+\/(?:extract|generate-video-prompts|batch-video-relay)|characters\/\d+\/generate-image|scenes\/\d+\/generate-image|props\/\d+\/generate-image|dramas\/generate-cover)/i

function authHeaders(extra?: HeadersInit): HeadersInit {
  const headers: Record<string, string> = { ...(extra as Record<string, string> || {}) }
  try {
    const token = localStorage.getItem('lotus:auth_token')
    if (token) headers.Authorization = `Bearer ${token}`
  } catch { /* ignore */ }
  return headers
}

function handleUnauthorized() {
  try {
    localStorage.removeItem('lotus:auth_token')
    localStorage.removeItem('lotus:auth_user')
  } catch { /* ignore */ }
  if (typeof window === 'undefined') return
  const path = window.location.pathname
  if (path.startsWith('/admin/login') || path === '/login') return
  const redirect = encodeURIComponent(path + window.location.search)
  if (path === '/admin' || path.startsWith('/admin/')) {
    window.location.href = `/admin/login?redirect=${redirect}`
    return
  }
  window.location.href = `/login?redirect=${redirect}`
}

async function req<T = any>(method: string, path: string, body?: any): Promise<T> {
  const opts: RequestInit = {
    method,
    headers: authHeaders({ 'Content-Type': 'application/json' }),
  }
  if (body) opts.body = JSON.stringify(body)

  const start = performance.now()
  console.log(`%c[API] %c${method} %c${path}`, 'color:#888', 'color:#4fc3f7;font-weight:bold', 'color:#ccc', body || '')

  try {
    const resp = await fetch(`${BASE}${path}`, opts)
    const json = await resp.json()
    const ms = Math.round(performance.now() - start)

    if (resp.status === 401 || json.code === 401) {
      console.log(`%c[API] %c${method} ${path} %c401 %c${ms}ms`, 'color:#888', 'color:#ef5350', 'color:#ef5350;font-weight:bold', 'color:#888', json.message || '')
      handleUnauthorized()
      throw new Error(json.message || '请先登录')
    }

    if (!resp.ok || (json.code && json.code >= 400)) {
      console.log(`%c[API] %c${method} ${path} %c${resp.status} %c${ms}ms`, 'color:#888', 'color:#ef5350', 'color:#ef5350;font-weight:bold', 'color:#888', json.message || '')
      throw new Error(json.message || `${resp.status}`)
    }

    console.log(`%c[API] %c${method} ${path} %c${resp.status} %c${ms}ms`, 'color:#888', 'color:#66bb6a', 'color:#66bb6a;font-weight:bold', 'color:#888')
    const data = json.data ?? json
    if (method === 'POST' && CONSUMPTION_POST_RE.test(path)) {
      scheduleBalanceRefresh(2000)
    } else if (method === 'GET' && /^\/tasks\/\d+$/.test(path) && data?.status === 'completed') {
      scheduleBalanceRefresh(1200)
    }
    return data
  } catch (err: any) {
    if (!err.message?.match(/^\d{3}$/)) {
      const ms = Math.round(performance.now() - start)
      console.log(`%c[API] %c${method} ${path} %cERROR %c${ms}ms`, 'color:#888', 'color:#ef5350', 'color:#ef5350;font-weight:bold', 'color:#888', err.message)
    }
    throw err
  }
}

function filenameFromDisposition(header: string | null, fallback: string): string {
  if (!header) return fallback
  const star = header.match(/filename\*=UTF-8''([^;]+)/i)
  if (star) {
    try { return decodeURIComponent(star[1].trim()) } catch { /* fall through */ }
  }
  const plain = header.match(/filename="?([^";]+)"?/i)
  return plain?.[1] || fallback
}

/** 带登录令牌下载文件（导出字幕/剪映草稿等）；后端返回 JSON 错误时抛出其 message */
export async function downloadWithAuth(path: string, fallbackName: string): Promise<void> {
  const resp = await fetch(`${BASE}${path}`, { headers: authHeaders() })
  const type = resp.headers.get('Content-Type') || ''
  if (resp.status === 401) {
    handleUnauthorized()
    throw new Error('请先登录')
  }
  if (!resp.ok || type.includes('application/json')) {
    const json = await resp.json().catch(() => null)
    throw new Error(json?.message || `下载失败（${resp.status}）`)
  }
  const blob = await resp.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filenameFromDisposition(resp.headers.get('Content-Disposition'), fallbackName)
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export const api = {
  get: <T = any>(p: string) => req<T>('GET', p),
  post: <T = any>(p: string, b?: any) => req<T>('POST', p, b),
  put: <T = any>(p: string, b?: any) => req<T>('PUT', p, b),
  patch: <T = any>(p: string, b?: any) => req<T>('PATCH', p, b),
  del: <T = any>(p: string) => req<T>('DELETE', p),
}

export const dramaAPI = {
  list: () => api.get<{ items: any[] }>('/dramas'),
  get: (id: number) => api.get(`/dramas/${id}`),
  create: (data: any) => api.post('/dramas', data),
  update: (id: number, data: any) => api.put(`/dramas/${id}`, data),
  del: (id: number) => api.del(`/dramas/${id}`),
  generateCover: (data: any) => api.post<{ task_id: number }>('/dramas/generate-cover', data),
}

export const episodeAPI = {
  create: (data: any) => api.post('/episodes', data),
  update: (id: number, data: any) => api.put(`/episodes/${id}`, data),
  del: (id: number) => api.del(`/episodes/${id}`),
  characters: (id: number) => api.get(`/episodes/${id}/characters`),
  scenes: (id: number) => api.get(`/episodes/${id}/scenes`),
  props: (id: number) => api.get(`/episodes/${id}/props`),
  storyboards: (id: number) => api.get(`/episodes/${id}/storyboards`),
  pipelineStatus: (id: number) => api.get(`/episodes/${id}/pipeline-status`),
  extract: (id: number, target: string, model?: string, configId?: number) => api.post(`/episodes/${id}/extract`, { target, model: model || undefined, config_id: configId || undefined }),
  extractStatus: (id: number) => api.get(`/episodes/${id}/extract-status`),
  generateVideoPrompts: (id: number, model?: string, configId?: number, storyboardIds?: number[]) => api.post(`/episodes/${id}/generate-video-prompts`, { model: model || undefined, config_id: configId || undefined, storyboard_ids: storyboardIds?.length ? storyboardIds : undefined }),
  videoPromptsStatus: (id: number) => api.get(`/episodes/${id}/video-prompts-status`),
  snapshots: (id: number, type?: 'script' | 'storyboards') => api.get<any[]>(`/episodes/${id}/snapshots${type ? `?type=${type}` : ''}`),
  snapshotContent: (id: number, snapshotId: number) => api.get<{ content: string }>(`/episodes/${id}/snapshots/${snapshotId}/content`),
  createSnapshot: (id: number, type: 'script' | 'storyboards', label?: string) => api.post(`/episodes/${id}/snapshots`, { type, label }),
  restoreSnapshot: (id: number, snapshotId: number) => api.post(`/episodes/${id}/snapshots/${snapshotId}/restore`),
  startBatchVideoRelay: (id: number, payload: any) => api.post<any>(`/episodes/${id}/batch-video-relay`, payload),
  getBatchVideoRelay: (id: number) => api.get<any>(`/episodes/${id}/batch-video-relay`),
  stopBatchVideoRelay: (id: number) => api.post<any>(`/episodes/${id}/batch-video-relay/stop`),
}

export const storyboardAPI = {
  create: (data: any) => api.post('/storyboards', data),
  update: (id: number, data: any) => api.put(`/storyboards/${id}`, data),
  del: (id: number) => api.del(`/storyboards/${id}`),
  relayFromPrev: (id: number) =>
    api.post<{ first_frame_image: string; from_storyboard_id: number; from_storyboard_number: number; source: string }>(`/storyboards/${id}/relay-from-prev`),
  extractLastFrame: (id: number, applyToNext = true) =>
    api.post<{ frame_url: string; target_storyboard_id: number | null; target_storyboard_number: number | null }>(`/storyboards/${id}/extract-last-frame`, { apply_to_next: applyToNext }),
}

export const characterAPI = {
  create: (data: any) => api.post('/characters', data),
  update: (id: number, data: any) => api.put(`/characters/${id}`, data),
  del: (id: number) => api.del(`/characters/${id}`),
  voicePresets: () => api.get<{ items: any[] }>('/characters/voice-presets'),
  autoAssignVoices: (dramaId: number, episodeId?: number, force = false) =>
    api.post<{ assigned_count: number; items: any[] }>('/characters/auto-assign-voices', {
      drama_id: dramaId,
      episode_id: episodeId || undefined,
      force,
    }),
  extractVoiceFromStoryboard: (characterId: number, storyboardId: number, startSec = 0, durationSec = 8) =>
    api.post<{ audio_url: string; character: any }>(`/characters/${characterId}/extract-voice`, {
      storyboard_id: storyboardId,
      start_sec: startSec,
      duration_sec: durationSec,
    }),
  generatePrompt: (id: number, episodeId: number, force = false, textModel?: string, textConfigId?: number) => api.post(`/characters/${id}/generate-prompt`, { episode_id: episodeId, force, text_model: textModel || undefined, text_config_id: textConfigId || undefined }),
  generateImage: (id: number, episodeId: number, model?: string, configId?: number, textModel?: string, textConfigId?: number) => api.post(`/characters/${id}/generate-image`, { episode_id: episodeId, model: model || undefined, config_id: configId || undefined, text_model: textModel || undefined, text_config_id: textConfigId || undefined }),
  batchImages: (ids: number[], episodeId: number, model?: string, configId?: number, textModel?: string, textConfigId?: number) => api.post('/characters/batch-generate-images', { character_ids: ids, episode_id: episodeId, model: model || undefined, config_id: configId || undefined, text_model: textModel || undefined, text_config_id: textConfigId || undefined }),
  listVariants: (id: number) => api.get(`/characters/${id}/variants`),
  createVariant: (id: number, data: { image_url: string; label?: string; local_path?: string }) => api.post(`/characters/${id}/variants`, data),
  generateVariant: (id: number, episodeId: number, presetKey: string, model?: string, configId?: number, textModel?: string, textConfigId?: number, extra?: { outfit?: string; label?: string }) => api.post(`/characters/${id}/variants/generate`, { episode_id: episodeId, preset_key: presetKey, outfit: extra?.outfit || undefined, label: extra?.label || undefined, model: model || undefined, config_id: configId || undefined, text_model: textModel || undefined, text_config_id: textConfigId || undefined }),
  updateVariant: (id: number, variantId: number, data: any) => api.put(`/characters/${id}/variants/${variantId}`, data),
  deleteVariant: (id: number, variantId: number) => api.del(`/characters/${id}/variants/${variantId}`),
}

export const sceneAPI = {
  create: (data: any) => api.post('/scenes', data),
  update: (id: number, data: any) => api.put(`/scenes/${id}`, data),
  del: (id: number) => api.del(`/scenes/${id}`),
  generatePrompt: (id: number, episodeId: number, force = false, textModel?: string, textConfigId?: number) => api.post(`/scenes/${id}/generate-prompt`, { episode_id: episodeId, force, text_model: textModel || undefined, text_config_id: textConfigId || undefined }),
  generateImage: (id: number, episodeId: number, model?: string, configId?: number, textModel?: string, textConfigId?: number) => api.post(`/scenes/${id}/generate-image`, { episode_id: episodeId, model: model || undefined, config_id: configId || undefined, text_model: textModel || undefined, text_config_id: textConfigId || undefined }),
}

export const propAPI = {
  create: (data: any) => api.post('/props', data),
  update: (id: number, data: any) => api.put(`/props/${id}`, data),
  del: (id: number) => api.del(`/props/${id}`),
  generatePrompt: (id: number, episodeId: number, force = false, textModel?: string, textConfigId?: number) => api.post(`/props/${id}/generate-prompt`, { episode_id: episodeId, force, text_model: textModel || undefined, text_config_id: textConfigId || undefined }),
  generateImage: (id: number, episodeId: number, model?: string, configId?: number, textModel?: string, textConfigId?: number) => api.post(`/props/${id}/generate-image`, { episode_id: episodeId, model: model || undefined, config_id: configId || undefined, text_model: textModel || undefined, text_config_id: textConfigId || undefined }),
}

// 统一生成任务（图片/视频）：POST 带 type 字段，列表按 type 过滤
export const taskAPI = {
  generate: (d: any) => api.post('/tasks', d),
  recover: (id: number) => api.post(`/tasks/${id}/recover`),
  diagnostics: (id: number) => api.get(`/tasks/${id}/diagnostics`),
  get: (id: number) => api.get(`/tasks/${id}`),
  del: (id: number) => api.del(`/tasks/${id}`),
  list: (params?: { type?: 'image' | 'video'; drama_id?: number; storyboard_id?: number }) => {
    const query = new URLSearchParams()
    if (params?.type) query.set('type', params.type)
    if (params?.drama_id) query.set('drama_id', String(params.drama_id))
    if (params?.storyboard_id) query.set('storyboard_id', String(params.storyboard_id))
    return api.get(`/tasks${query.size ? `?${query.toString()}` : ''}`)
  },
  // 按集聚合生成任务（sys_task + video_merges）
  listByEpisode: (episodeId: number) => api.get<{ tasks: any[]; merges: any[] }>(`/episodes/${episodeId}/generation-tasks`),
}

async function uploadReq<T = any>(path: string, file: File): Promise<T> {
  const fd = new FormData()
  fd.append('file', file)
  console.log(`%c[API] %cPOST %c${path} %c${file.name}`, 'color:#888', 'color:#4fc3f7;font-weight:bold', 'color:#ccc', 'color:#888')
  const resp = await fetch(`${BASE}${path}`, { method: 'POST', body: fd, headers: authHeaders() })
  const json = await resp.json()
  if (resp.status === 401 || json.code === 401) {
    handleUnauthorized()
    throw new Error(json.message || '请先登录')
  }
  if (!resp.ok || (json.code && json.code >= 400)) {
    console.log(`%c[API] %cPOST ${path} %c${resp.status}`, 'color:#888', 'color:#ef5350', 'color:#ef5350;font-weight:bold')
    throw new Error(json.message || `${resp.status}`)
  }
  return json.data ?? json
}

export const uploadAPI = {
  image: (f: File) => uploadReq<{ url: string; path: string }>('/upload/image', f),
  video: (f: File) => uploadReq<{ url: string; path: string }>('/upload/video', f),
  audio: (f: File) => uploadReq<{ url: string; path: string }>('/upload/audio', f),
}
export const mergeAPI = {
  merge: (epId: number, storyboardIds?: number[]) => api.post(`/merge/episodes/${epId}/merge`, storyboardIds?.length ? { storyboard_ids: storyboardIds } : {}),
  status: (epId: number) => api.get(`/merge/episodes/${epId}/merge`),
  list: (epId: number) => api.get<any[]>(`/merge/episodes/${epId}/merges`),
  del: (epId: number, mergeId: number) => api.del(`/merge/episodes/${epId}/merges/${mergeId}`),
  downloadSubtitles: (epId: number, format: 'srt' | 'ass' = 'srt', storyboardIds?: number[]) => {
    const q = new URLSearchParams({ format })
    if (storyboardIds?.length) q.set('storyboard_ids', storyboardIds.join(','))
    return downloadWithAuth(`/merge/episodes/${epId}/subtitles?${q.toString()}`, `subtitles.${format}`)
  },
  downloadJianyingDraft: (epId: number, storyboardIds?: number[]) => {
    const q = storyboardIds?.length ? `?storyboard_ids=${storyboardIds.join(',')}` : ''
    return downloadWithAuth(`/merge/episodes/${epId}/jianying-draft${q}`, 'jianying_draft.zip')
  },
}
export const aiConfigAPI = {
  list: (t?: string) => api.get(`/ai-configs${t ? `?service_type=${t}` : ''}`),
  create: (d: any) => api.post('/ai-configs', d),
  update: (id: number, d: any) => api.put(`/ai-configs/${id}`, d),
  del: (id: number) => api.del(`/ai-configs/${id}`),
  test: (d: any) => api.post('/ai-configs/test', d),
  /** 读取本系统已落库的 Real-API 开户信息 */
  getRealApiAccount: () => api.get<{
    username: string
    password: string
    api_key: string
    site_url?: string | null
    user_id?: number | null
    activation_code?: string | null
    user_invite_code?: string | null
    balance_usd?: number | null
  } | null>('/ai-configs/real-api/account'),
  /** 落库 Real-API 开户信息（旧版 localStorage 迁移用） */
  saveRealApiAccount: (d: {
    username?: string
    password?: string
    api_key?: string
    site_url?: string | null
    user_id?: number | null
    activation_code?: string | null
    user_invite_code?: string | null
    balance_usd?: number | null
  }) => api.post<typeof d>('/ai-configs/real-api/account', d),
  /** 一键开通 Real-API 账号并返回 username/password/api_key */
  autoRegisterRealApi: (d?: { username?: string; force?: boolean }) => api.post<{
    username: string
    password: string
    api_key: string
    site_url: string
    user_id?: number | null
    activation_code?: string | null
    user_invite_code?: string | null
    balance_usd?: number | null
  }>('/ai-configs/real-api/auto-register', d || {}),
  /** 查询 Real-API 账户余额 */
  realApiBalance: (d?: { user_id?: number | null; username?: string; password?: string }) =>
    api.post<{ balance_usd: number | null }>('/ai-configs/real-api/balance', d || {}),
  /** 按 API Key 反查 Real-API 账号/余额并落库 */
  resolveRealApiByKey: (apiKey: string) => api.post<{
    username: string
    password: string
    api_key: string
    site_url?: string | null
    user_id?: number | null
    activation_code?: string | null
    user_invite_code?: string | null
    balance_usd?: number | null
  }>('/ai-configs/real-api/resolve-by-key', { api_key: apiKey }),
  /** 按激活码签发 Real-API 自动登录 URL；redirect 如 /console/recharge */
  realApiLoginTicket: (activationCode: string, redirect?: string) => api.post<{
    login_url: string
    username?: string
    expires_in?: number
  }>('/ai-configs/real-api/login-ticket', {
    activation_code: activationCode,
    ...(redirect ? { redirect } : {}),
  }),
}

// lang 缺省/为 zh 时读写基础版（不带 query，保持原请求形态）
const langQ = (lang?: string) => (lang && lang !== 'zh' ? `?lang=${lang}` : '')

export const promptAPI = {
  list: () => api.get('/prompts'),
  get: (type: string, lang?: string) => api.get(`/prompts/${type}${langQ(lang)}`),
  update: (type: string, d: any, lang?: string) => api.put(`/prompts/${type}${langQ(lang)}`, d),
  reset: (type: string, lang?: string) => api.post(`/prompts/${type}/reset${langQ(lang)}`),
}

export const skillsAPI = {
  list: (lang?: string) => api.get(`/skills${langQ(lang)}`),
  get: (id: string, lang?: string) => api.get(`/skills/${id}${langQ(lang)}`),
  create: (data: { id: string; name: string; description?: string }) => api.post('/skills', data),
  update: (id: string, content: string, lang?: string) => api.put(`/skills/${id}${langQ(lang)}`, { content }),
  del: (id: string) => api.del(`/skills/${id}`),
}

export type ComfyuiWorkflowKind = 't2i' | 't2i_minimax' | 'i2i' | 'i2v' | 'i2v_cloud'

export const comfyuiWorkflowAPI = {
  kinds: () => api.get<Array<{
    kind: ComfyuiWorkflowKind
    label: string
    path: string
    absolute_path: string
    is_default: boolean
    has_content: boolean
    runtime_ready: boolean
  }>>('/comfyui-workflow/kinds'),
  get: (kind: ComfyuiWorkflowKind = 't2i') => api.get<{
    kind: ComfyuiWorkflowKind
    label: string
    path: string
    absolute_path: string
    is_default: boolean
    runtime_ready: boolean
    content: string
    nodes: Record<string, string> | null
    parse_error: string | null
  }>(`/comfyui-workflow?kind=${kind}`),
  update: (kind: ComfyuiWorkflowKind, content: string) => api.put('/comfyui-workflow', { kind, content }),
  reset: (kind: ComfyuiWorkflowKind) => api.post('/comfyui-workflow/reset', { kind }),
  validate: (kind: ComfyuiWorkflowKind, content: string) => api.post<{
    ok: boolean
    kind?: ComfyuiWorkflowKind
    nodes?: Record<string, string> | null
    error?: string
  }>('/comfyui-workflow/validate', { kind, content }),
}

export const stylePresetAPI = {
  list: (all = false) => api.get(`/style-presets${all ? '?all=1' : ''}`),
  create: (d: any) => api.post('/style-presets', d),
  update: (id: number, d: any) => api.put(`/style-presets/${id}`, d),
  del: (id: number) => api.del(`/style-presets/${id}`),
}

export const storageAPI = {
  info: () => api.get('/storage'),
}

export const licenseAPI = {
  status: (refresh = false) => api.get<any>(`/license/status${refresh ? '?refresh=1' : ''}`),
  registerByInvite: (inviteCode: string) => api.post<any>('/license/register-by-invite', { invite_code: inviteCode }),
  activate: (code: string) => api.post<any>('/license/activate', { code }),
  heartbeat: () => api.post<any>('/license/heartbeat', {}),
}

export const settingsAPI = {
  contentLanguage: () => api.get<{ language: string }>('/settings/content-language'),
  bannedWords: () => api.get<{ words: { word: string; replace: string }[] }>('/settings/banned-words'),
  setBannedWords: (words: { word: string; replace?: string }[]) => api.put<{ words: { word: string; replace: string }[] }>('/settings/banned-words', { words }),
  setContentLanguage: (language: string) => api.put('/settings/content-language', { language }),
}

function qs(params: Record<string, string | undefined | null>) {
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v != null && v !== '') sp.set(k, v)
  }
  const s = sp.toString()
  return s ? `?${s}` : ''
}

export const adminAPI = {
  overview: () => api.get('/admin/overview'),
  users: (q?: string) => api.get(`/admin/users${qs({ q })}`),
  createUser: (d: { username: string; password: string; display_name?: string; role?: string; admin_menus?: string[] }) => api.post('/admin/users', d),
  updateUser: (id: number, d: { role?: string; status?: string; display_name?: string; password?: string; admin_menus?: string[] }) => api.put(`/admin/users/${id}`, d),
  dramas: (opts?: { q?: string; status?: string }) => api.get(`/admin/dramas${qs(opts || {})}`),
  deleteDrama: (id: number) => api.del(`/admin/dramas/${id}`),
  transferDrama: (id: number, user_id: number | null) => api.put(`/admin/dramas/${id}/owner`, { user_id }),
  tasks: (opts?: { status?: string; type?: string; q?: string }) => api.get(`/admin/tasks${qs(opts || {})}`),
  task: (id: number) => api.get(`/admin/tasks/${id}`),
  cancelTask: (id: number) => api.post(`/admin/tasks/${id}/cancel`),
  styles: () => api.get('/admin/styles'),
  restoreDefaultStyles: () => api.post('/admin/styles/restore-defaults'),
  createStyle: (d: any) => api.post('/admin/styles', d),
  updateStyle: (id: number, d: any) => api.put(`/admin/styles/${id}`, d),
  deleteStyle: (id: number) => api.del(`/admin/styles/${id}`),
  aiConfigs: () => api.get('/admin/ai-configs'),
  system: () => api.get('/admin/system'),
}

export const serverUpdateAPI = {
  state: () => api.get('/server-update/state'),
  check: () => api.post('/server-update/check'),
  apply: () => api.post('/server-update/apply'),
}

/** 消费 POST SSE 流（编剧室流式写剧本 / 划词精修） */
export async function streamSSEPost(
  path: string,
  body: any,
  handlers: {
    onChunk?: (text: string) => void
    onDone?: (payload: any) => void
    signal?: AbortSignal
  },
): Promise<any> {
  const resp = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
    signal: handlers.signal,
  })
  if (resp.status === 401) {
    handleUnauthorized()
    throw new Error('请先登录')
  }
  const contentType = resp.headers.get('Content-Type') || ''
  if (!resp.ok || contentType.includes('application/json')) {
    const json = await resp.json().catch(() => null)
    throw new Error(json?.message || `请求失败（${resp.status}）`)
  }
  if (!resp.body) throw new Error('浏览器不支持流式响应')

  const reader = resp.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''
  let currentEvent = 'message'
  let donePayload: any = null

  const processBlock = (block: string) => {
    let ev = 'message'
    const dataLines: string[] = []
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith('event:')) ev = line.slice(6).trim()
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
    }
    if (!dataLines.length) return
    currentEvent = ev
    const raw = dataLines.join('\n')
    let parsed: any = raw
    try { parsed = JSON.parse(raw) } catch { /* plain text */ }
    if (currentEvent === 'chunk') {
      handlers.onChunk?.(typeof parsed === 'string' ? parsed : (parsed?.text || ''))
    } else if (currentEvent === 'done') {
      donePayload = parsed
      handlers.onDone?.(parsed)
      scheduleBalanceRefresh(1500)
    } else if (currentEvent === 'error') {
      throw new Error(parsed?.message || '流式生成失败')
    }
  }

  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const parts = buffer.split(/\r?\n\r?\n/)
    buffer = parts.pop() || ''
    for (const part of parts) {
      if (part.trim()) processBlock(part)
    }
  }
  if (buffer.trim()) processBlock(buffer)
  return donePayload
}

export const writerAPI = {
  suggestTitles: (data: { description?: string; style?: string; styleDesc?: string; hint?: string; excludeTitles?: string[]; count?: number }) =>
    api.post<{ items: Array<{ title: string; track: string; tagline: string }> }>('/writer/suggest-titles', data),
  suggestIdeas: (dramaId: number, data: { genreTrack?: string; hint?: string; excludeAngles?: string[]; count?: number; model?: string; configId?: number }) =>
    api.post<{ items: Array<{ angle: string; hookTitle: string; idea: string }> }>(`/writer/${dramaId}/ai/suggest-ideas`, data),
  workspace: (dramaId: number) => api.get(`/writer/${dramaId}/workspace`),
  saveBible: (dramaId: number, data: any) => api.put(`/writer/${dramaId}/bible`, data),
  createBeat: (dramaId: number, data: any) => api.post(`/writer/${dramaId}/beats`, data),
  updateBeat: (dramaId: number, beatId: number, data: any) => api.put(`/writer/${dramaId}/beats/${beatId}`, data),
  deleteBeat: (dramaId: number, beatId: number) => api.del(`/writer/${dramaId}/beats/${beatId}`),
  reorderBeats: (dramaId: number, ids: number[]) => api.patch(`/writer/${dramaId}/beats/reorder`, { ids }),
  bootstrap: (dramaId: number, data: any) => api.post(`/writer/${dramaId}/ai/bootstrap`, data),
  generateBeats: (dramaId: number, data: any) => api.post(`/writer/${dramaId}/ai/generate-beats`, data),
  streamEpisode: (dramaId: number, data: any, handlers: { onChunk?: (t: string) => void; onDone?: (p: any) => void; signal?: AbortSignal }) =>
    streamSSEPost(`/writer/${dramaId}/ai/stream-episode`, data, handlers),
  refineSelection: (dramaId: number, data: any, handlers: { onChunk?: (t: string) => void; onDone?: (p: any) => void; signal?: AbortSignal }) =>
    streamSSEPost(`/writer/${dramaId}/ai/refine-selection`, data, handlers),
  diagnose: (dramaId: number, data: any) => api.post(`/writer/${dramaId}/ai/diagnose`, data),
  extractBeatMeta: (dramaId: number, data: any) => api.post(`/writer/${dramaId}/ai/extract-beat-meta`, data),
  syncAssets: (dramaId: number) => api.post(`/writer/${dramaId}/sync-assets`),
  syncEpisodes: (dramaId: number, beatIds?: number[]) => api.post(`/writer/${dramaId}/sync-episodes`, beatIds ? { beatIds } : {}),
  templates: () => api.get('/writer/templates'),
  deconstructTemplate: (data: any) => api.post('/writer/templates/deconstruct', data),
  deleteTemplate: (id: number) => api.del(`/writer/templates/${id}`),
  exportFile: (dramaId: number, format: 'docx' | 'md', dramaTitle: string) =>
    downloadWithAuth(`/writer/${dramaId}/export?format=${format}`, `${dramaTitle}-标准剧本.${format}`),
  openPrintableHtml: async (dramaId: number) => {
    const resp = await fetch(`${BASE}/writer/${dramaId}/export?format=html`, { headers: authHeaders() })
    if (!resp.ok) throw new Error('导出预览失败')
    const html = await resp.text()
    const win = window.open('', '_blank')
    if (win) {
      win.document.open()
      win.document.write(html)
      win.document.close()
    }
  },
}
