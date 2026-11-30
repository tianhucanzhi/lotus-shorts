/**
 * 莲花风格预设：优先拉 /api/v1/style-presets，失败时回退内置种子（与 backend 种子对齐）。
 */
import { getLotusAuthToken } from '../utils/desktopBridge.js'

/** 与 backend/src/db/sqlite-schema.ts stylePresetSeeds 保持同名同 value；prompt 精简到画布够用 */
export const FALLBACK_STYLE_PRESETS = [
  {
    name: '真人古装',
    value: 'live-guzhuang',
    description: '真人古装影视质感，汉服宫装与历史场景写实成片',
    prompt: 'ultra-realistic cinematic Chinese costume drama live-action look, period historical film photography, authentic traditional Chinese hanfu, natural Asian skin tones, true human anatomy, shallow depth of field, cinematic framing, avoid cartoon anime 3D render illustration',
  },
  {
    name: '真人现代剧',
    value: 'live-xiandai',
    description: '真人现代都市影视质感，当代服饰与城市场景写实成片',
    prompt: 'ultra-realistic cinematic modern Chinese short-drama live-action look, contemporary urban film photography, authentic present-day fashion, natural Asian skin tones, true human anatomy, shallow depth of field, cinematic framing, avoid cartoon anime 3D render ancient costume',
  },
  {
    name: '3D 漫剧',
    value: '3d',
    description: '竖屏 3D 漫剧：精美游戏 CG 二次元角色，非真人写真',
    prompt: 'premium Chinese 3D manju / donghua character key art, high-end game CG beauty render, stylized anime-idol face, smooth porcelain skin, silky hair, richly detailed fantasy costume, soft cinematic beauty lighting, clearly not a real person, avoid live-action photography real human pores',
  },
  {
    name: '日漫赛璐璐',
    value: 'anime',
    description: '日式赛璐璐动画风格',
    prompt: 'Japanese TV anime style, clean cel shading, crisp black line art, vivid saturated colors, expressive large-eyed character design, detailed anime backgrounds, avoid 3D CGI photorealism',
  },
  {
    name: '吉卜力手绘',
    value: 'ghibli',
    description: '吉卜力手绘治愈风',
    prompt: 'Studio Ghibli hand-drawn animation style, soft painterly brushwork, lush warm watercolor backgrounds, nostalgic warm glow, muted earthy palette, avoid hard cel shading 3D photorealism',
  },
  {
    name: '水彩绘本',
    value: 'watercolor',
    description: '水彩插画质感',
    prompt: 'delicate watercolor storybook illustration, soft translucent washes, paper texture, pastel palette, avoid bold outlines 3D photorealism',
  },
  {
    name: '美式漫画',
    value: 'comic',
    description: '美式漫画粗线条风格',
    prompt: 'Western graphic-novel comic book style, bold black ink outlines, halftone shading, dynamic saturated colors, avoid watercolor photorealism 3D',
  },
  {
    name: '国风 2.5D',
    value: 'guofeng',
    description: '国风动画/仙侠剧质感，2.5D 半写实',
    prompt: 'Chinese guofeng 2.5D illustration style, semi-realistic donghua-quality art, elegant flowing lines, traditional Chinese aesthetic, soft luminous lighting, avoid flat cel western comic photorealism',
  },
  {
    name: '韩系网漫',
    value: 'webtoon',
    description: '韩国条漫/网漫精致上色风',
    prompt: 'Korean webtoon manhwa style, clean digital painting soft gradient shading, slim elegant proportions, large expressive eyes, romantic dreamy lighting, avoid heavy ink 3D watercolor',
  },
  {
    name: '黑白漫画',
    value: 'noir',
    description: '黑白漫/ Noir 高对比墨水风',
    prompt: 'black and white manga illustration, high-contrast monochrome ink, dynamic hatching, screentone gray, strictly no color, avoid photorealism 3D',
  },
]

const STORAGE_KEY = 'lotus.canvas.assetImageStyle'

function authHeaders() {
  const headers = { Accept: 'application/json' }
  try {
    const token = getLotusAuthToken() || localStorage.getItem('lotus:auth_token')
    if (token) headers.Authorization = `Bearer ${token}`
  } catch { /* ignore */ }
  return headers
}

function normalizePreset(row) {
  if (!row) return null
  const value = String(row.value || '').trim()
  const name = String(row.name || value).trim()
  const prompt = String(row.prompt || '').trim()
  if (!value || !name || !prompt) return null
  return {
    value,
    name,
    prompt,
    description: String(row.description || '').trim(),
  }
}

export async function fetchStylePresets() {
  try {
    const resp = await fetch('/api/v1/style-presets', {
      credentials: 'same-origin',
      headers: authHeaders(),
    })
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
    const body = await resp.json().catch(() => null)
    const list = body?.data !== undefined ? body.data : body
    const presets = (Array.isArray(list) ? list : [])
      .map(normalizePreset)
      .filter(Boolean)
    if (presets.length) return presets
  } catch {
    /* fallback */
  }
  return FALLBACK_STYLE_PRESETS.map((item) => ({ ...item }))
}

export function readRememberedStyleValue() {
  try {
    return localStorage.getItem(STORAGE_KEY) || ''
  } catch {
    return ''
  }
}

export function rememberStyleValue(value) {
  try {
    if (value) localStorage.setItem(STORAGE_KEY, value)
    else localStorage.removeItem(STORAGE_KEY)
  } catch { /* ignore */ }
}
