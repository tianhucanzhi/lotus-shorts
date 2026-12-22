/**
 * SQLite 启动建表 DDL + 种子数据（自 mysql-schema.ts 翻译）
 * - AUTO_INCREMENT → AUTOINCREMENT；删除 ENGINE/CHARSET；TINYINT(1) → INTEGER
 * - MySQL 内联 INDEX 拆为独立 CREATE INDEX IF NOT EXISTS
 * - 种子语句去掉 FROM DUAL（SQLite 非法），幂等语义（WHERE NOT EXISTS）保留
 */
import type Database from 'better-sqlite3'
import {
  REAL_API_TEXT_MODELS,
  REAL_API_REMOVED_TEXT_MODELS,
  REAL_API_IMAGE_MODELS,
  REAL_API_VIDEO_MODELS,
  mergeRealApiModels,
} from '../../../shared/real-api-models.mjs'

export const sqliteSchemaStatements = [
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    email TEXT,
    password_hash TEXT NOT NULL,
    display_name TEXT,
    role TEXT NOT NULL DEFAULT 'user',
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS dramas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    title TEXT NOT NULL,
    description TEXT,
    genre TEXT,
    style TEXT DEFAULT '3d',
    aspect_ratio TEXT DEFAULT '16:9',
    total_episodes INTEGER DEFAULT 1,
    total_duration INTEGER DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'draft',
    thumbnail TEXT,
    tags TEXT,
    metadata TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  )`,

  `CREATE TABLE IF NOT EXISTS episodes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    drama_id INTEGER NOT NULL,
    episode_number INTEGER NOT NULL,
    title TEXT NOT NULL,
    content TEXT,
    script_content TEXT,
    description TEXT,
    duration INTEGER DEFAULT 0,
    status TEXT DEFAULT 'draft',
    video_url TEXT,
    thumbnail TEXT,
    image_config_id INTEGER,
    video_config_id INTEGER,
    resolution TEXT DEFAULT '720p',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  )`,

  `CREATE TABLE IF NOT EXISTS characters (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    drama_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    role TEXT,
    description TEXT,
    appearance TEXT,
    styling TEXT,
    final_prompt TEXT,
    personality TEXT,
    image_url TEXT,
    reference_images TEXT,
    reference_audios TEXT,
    voice_style TEXT,
    seed_value TEXT,
    sort_order INTEGER,
    local_path TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  )`,

  `CREATE TABLE IF NOT EXISTS scenes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    drama_id INTEGER NOT NULL,
    episode_id INTEGER,
    location TEXT NOT NULL,
    time TEXT NOT NULL,
    prompt TEXT NOT NULL,
    lighting TEXT,
    final_prompt TEXT,
    storyboard_count INTEGER DEFAULT 1,
    image_url TEXT,
    reference_images TEXT,
    status TEXT DEFAULT 'pending',
    local_path TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  )`,

  `CREATE TABLE IF NOT EXISTS storyboards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    episode_id INTEGER NOT NULL,
    scene_id INTEGER,
    storyboard_number INTEGER NOT NULL,
    title TEXT,
    location TEXT,
    time TEXT,
    shot_type TEXT,
    angle TEXT,
    movement TEXT,
    result TEXT,
    atmosphere TEXT,
    image_prompt TEXT,
    video_prompt TEXT,
    bgm_prompt TEXT,
    sound_effect TEXT,
    description TEXT,
    duration INTEGER DEFAULT 0,
    composed_image TEXT,
    first_frame_image TEXT,
    last_frame_image TEXT,
    reference_images TEXT,
    video_url TEXT,
    subtitle_url TEXT,
    composed_video_url TEXT,
    status TEXT DEFAULT 'pending',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  )`,

  `CREATE TABLE IF NOT EXISTS episode_characters (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    episode_id INTEGER NOT NULL,
    character_id INTEGER NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_episode_characters_episode_id ON episode_characters (episode_id)`,
  `CREATE INDEX IF NOT EXISTS idx_episode_characters_character_id ON episode_characters (character_id)`,

  `CREATE TABLE IF NOT EXISTS episode_scenes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    episode_id INTEGER NOT NULL,
    scene_id INTEGER NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_episode_scenes_episode_id ON episode_scenes (episode_id)`,
  `CREATE INDEX IF NOT EXISTS idx_episode_scenes_scene_id ON episode_scenes (scene_id)`,

  `CREATE TABLE IF NOT EXISTS episode_props (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    episode_id INTEGER NOT NULL,
    prop_id INTEGER NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_episode_props_episode_id ON episode_props (episode_id)`,
  `CREATE INDEX IF NOT EXISTS idx_episode_props_prop_id ON episode_props (prop_id)`,

  `CREATE TABLE IF NOT EXISTS storyboard_characters (
    storyboard_id INTEGER NOT NULL,
    character_id INTEGER NOT NULL,
    variant_id INTEGER,
    PRIMARY KEY (storyboard_id, character_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_storyboard_characters_character_id ON storyboard_characters (character_id)`,

  `CREATE TABLE IF NOT EXISTS character_variants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id INTEGER NOT NULL,
    label TEXT NOT NULL,
    image_url TEXT,
    local_path TEXT,
    final_prompt TEXT,
    source TEXT NOT NULL,
    preset_key TEXT,
    sort_order INTEGER DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_character_variants_character_id ON character_variants (character_id)`,

  `CREATE TABLE IF NOT EXISTS storyboard_props (
    storyboard_id INTEGER NOT NULL,
    prop_id INTEGER NOT NULL,
    PRIMARY KEY (storyboard_id, prop_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_storyboard_props_prop_id ON storyboard_props (prop_id)`,

  `CREATE TABLE IF NOT EXISTS ai_service_configs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    service_type TEXT NOT NULL,
    provider TEXT,
    name TEXT NOT NULL,
    base_url TEXT NOT NULL,
    api_key TEXT NOT NULL,
    model TEXT,
    endpoint TEXT,
    query_endpoint TEXT,
    priority INTEGER DEFAULT 0,
    is_default INTEGER DEFAULT 0,
    is_active INTEGER DEFAULT 1,
    settings TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS ai_service_providers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    display_name TEXT,
    service_type TEXT NOT NULL,
    provider TEXT NOT NULL,
    default_url TEXT,
    preset_models TEXT,
    description TEXT,
    is_active INTEGER DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,

  // 注意：依赖 user_id 的索引不在此创建——旧库表可能尚无该列，须等 ensureColumn 后再建（见 migrateStylePresetsUniqueConstraint）
  `CREATE TABLE IF NOT EXISTS style_presets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    name TEXT NOT NULL,
    value TEXT NOT NULL,
    prompt TEXT NOT NULL,
    description TEXT,
    sort_order INTEGER DEFAULT 0,
    is_active INTEGER DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS sys_task (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL,
    storyboard_id INTEGER,
    drama_id INTEGER,
    scene_id INTEGER,
    character_id INTEGER,
    prop_id INTEGER,
    provider TEXT,
    prompt TEXT,
    model TEXT,
    params TEXT,
    task_id TEXT,
    result_url TEXT,
    local_path TEXT,
    status TEXT DEFAULT 'processing',
    error_msg TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    completed_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sys_task_type ON sys_task (type)`,
  `CREATE INDEX IF NOT EXISTS idx_sys_task_drama_id ON sys_task (drama_id)`,
  `CREATE INDEX IF NOT EXISTS idx_sys_task_storyboard_id ON sys_task (storyboard_id)`,

  `CREATE TABLE IF NOT EXISTS video_merges (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    episode_id INTEGER,
    drama_id INTEGER,
    title TEXT,
    provider TEXT NOT NULL,
    model TEXT NOT NULL,
    status TEXT DEFAULT 'pending',
    scenes TEXT,
    merged_url TEXT,
    duration INTEGER,
    progress INTEGER DEFAULT 0,
    task_id TEXT,
    error_msg TEXT,
    created_at TEXT NOT NULL,
    completed_at TEXT,
    deleted_at TEXT
  )`,

  `CREATE TABLE IF NOT EXISTS props (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    drama_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    type TEXT,
    description TEXT,
    prompt TEXT,
    final_prompt TEXT,
    image_url TEXT,
    reference_images TEXT,
    local_path TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  )`,

  `CREATE TABLE IF NOT EXISTS assets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    drama_id INTEGER,
    episode_id INTEGER,
    storyboard_id INTEGER,
    storyboard_num INTEGER,
    name TEXT,
    description TEXT,
    type TEXT,
    category TEXT,
    url TEXT,
    thumbnail_url TEXT,
    local_path TEXT,
    file_size INTEGER,
    mime_type TEXT,
    width INTEGER,
    height INTEGER,
    duration INTEGER,
    format TEXT,
    image_gen_id INTEGER,
    video_gen_id INTEGER,
    is_favorite INTEGER DEFAULT 0,
    view_count INTEGER DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  )`,

  // 应用级全局设置（key-value，如 AI 内容语言 content_language）
  `CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,

  // 剧本/分镜历史快照（AI 改写、重拆分镜、回滚前自动备份）
  `CREATE TABLE IF NOT EXISTS episode_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    drama_id INTEGER NOT NULL,
    episode_id INTEGER NOT NULL,
    snapshot_type TEXT NOT NULL,
    label TEXT,
    payload TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_episode_snapshots_lookup ON episode_snapshots (episode_id, snapshot_type, id DESC)`,
]

/**
 * 风格预设种子数据 — value 存入 dramas.style，prompt 注入生图提示词（作为前缀拼接）
 *
 * prompt 统一按多维结构书写，保证跨模型/跨镜头的风格控制力：
 *   核心媒介与渲染 → 线条/造型 → 上色/材质 → 光影 → 色彩调性 → 背景处理 → 画质锚点 → avoid 禁忌项
 */
export const stylePresetSeeds = [
  {
    name: '真人古装', value: 'live-guzhuang', sortOrder: 1,
    prompt: 'ultra-realistic cinematic Chinese costume drama live-action look, period historical film photography, authentic traditional Chinese hanfu and ancient court attire with intricate embroidery silk textures, natural Asian skin tones with realistic pores and fabric weave detail, true human anatomy and proportions, shallow depth of field with creamy bokeh, soft natural daylight or candlelit palace ambience, subtle film grain, 35mm and anamorphic cinematic framing, elegant muted jewel-tone period color grading, detailed palace garden mountain and historical architecture environments, consistent actor appearance and costume continuity across shots, avoid cartoon or anime features, avoid 3D render look, avoid illustration style, avoid modern clothing and props, avoid plastic waxy skin, avoid over-smoothing beauty filter',
    description: '真人古装影视质感，汉服宫装与历史场景写实成片',
  },
  {
    name: '真人现代剧', value: 'live-xiandai', sortOrder: 2,
    prompt: 'ultra-realistic cinematic modern Chinese short-drama live-action look, contemporary urban film photography, authentic present-day fashion and everyday clothing with natural fabric textures, natural Asian skin tones with realistic pores and makeup detail, true human anatomy and proportions, shallow depth of field with creamy bokeh, soft natural daylight or warm city night ambience, subtle film grain, 35mm and anamorphic cinematic framing, clean contemporary color grading with soft contrast, detailed modern city streets apartments cafes offices and lifestyle environments, consistent actor appearance and outfit continuity across shots, avoid cartoon or anime features, avoid 3D render look, avoid illustration style, avoid ancient costume hanfu and period props, avoid plastic waxy skin, avoid over-smoothing beauty filter',
    description: '真人现代都市影视质感，当代服饰与城市场景写实成片',
  },
  {
    name: '3D 漫剧', value: '3d', sortOrder: 3,
    prompt: 'premium Chinese 3D manju / donghua character key art, high-end game CG beauty render like polished Unreal Engine character showcase, elegant stylized anime-idol face with large luminous eyes refined brows small nose soft lips, smooth porcelain skin with gentle blush no visible pores freckles or real-photo makeup texture, silky flowing hair with crisp strand highlights, slim graceful body proportions, richly detailed fantasy costume with intricate gold filigree embroidery silk and metal materials, soft cinematic beauty lighting with delicate rim light, shallow glamorous depth of field, vivid jewel-tone color grading, ultra-detailed fabric and jewelry, masterpiece 3D anime character still clearly not a real person, avoid live-action photography, avoid real human skin pores and documentary film grain, avoid flat 2D cel anime line art, avoid chibi, avoid low-poly blurry plastic look',
    description: '竖屏 3D 漫剧：精美游戏 CG 二次元角色，非真人写真',
  },
  {
    name: '日漫赛璐璐', value: 'anime', sortOrder: 4,
    prompt: 'Japanese TV anime style, clean cel shading with hard-edged shadow shapes, crisp uniform black line art, vivid saturated color palette, expressive large-eyed character design with on-model proportions, detailed hand-painted anime backgrounds, dramatic anime key lighting with screentone highlights, key-visual poster quality, consistent character design across shots, avoid 3D CGI look, avoid painterly soft blending, avoid watercolor texture, avoid photorealism, avoid thick western comic outlines',
    description: '日式赛璐璐动画风格',
  },
  {
    name: '吉卜力手绘', value: 'ghibli', sortOrder: 5,
    prompt: 'Studio Ghibli hand-drawn animation style, soft painterly brushwork with organic hand-crafted line quality, lush warm watercolor painted backgrounds, gentle natural daylight with nostalgic warm glow, muted earthy natural color palette, whimsical cozy storybook atmosphere, subtle film-grain softness, theatrical background art quality, consistent character design across shots, avoid hard cel shading, avoid 3D render look, avoid neon over-saturated colors, avoid sharp digital edges, avoid photorealism',
    description: '吉卜力手绘治愈风',
  },
  {
    name: '水彩绘本', value: 'watercolor', sortOrder: 6,
    prompt: 'delicate watercolor storybook illustration, soft translucent color washes, visible cold-press paper texture, fluid hand-painted brushstrokes with gentle pigment bleeds, light airy atmosphere, harmonious pastel palette, whimsical children book charm, loose expressive edges, consistent character design across shots, avoid bold black outlines, avoid digital airbrush look, avoid harsh contrast, avoid 3D rendering, avoid photorealism',
    description: '水彩插画质感',
  },
  {
    name: '美式漫画', value: 'comic', sortOrder: 7,
    prompt: 'Western graphic-novel comic book style, bold confident black ink outlines, halftone dot shading and screentone gradients, dynamic saturated colors with dramatic contrast, dramatic spotlight lighting, flat graphic print look, sharp inking details, dynamic cinematic composition, consistent character design across shots, avoid painterly soft blending, avoid watercolor washes, avoid photorealistic rendering, avoid 3D CGI look, avoid anime cel shading',
    description: '美式漫画粗线条风格',
  },
  {
    name: '国风 2.5D', value: 'guofeng', sortOrder: 8,
    prompt: 'Chinese guofeng 2.5D illustration style, semi-realistic donghua-quality character art, elegant flowing line work, rich traditional Chinese aesthetic elements, layered ink-wash inspired atmospheric backgrounds, refined silk and fabric textures, soft luminous lighting with gentle haze, sophisticated muted jewel-tone palette, xianxia drama poster quality, consistent character design across shots, avoid flat cel shading, avoid western comic ink style, avoid photorealism, avoid plastic 3D look, avoid modern clothing and props unless specified',
    description: '国风动画/仙侠剧质感，2.5D 半写实',
  },
  {
    name: '韩系网漫', value: 'webtoon', sortOrder: 9,
    prompt: 'Korean webtoon manhwa style, clean digital painting with soft gradient shading, slim elegant character proportions, large expressive eyes with detailed highlights, soft glowing skin rendering, romantic dreamy lighting, modern pastel-to-vivid color palette, detailed fashion and fabric rendering, webtoon key visual quality, consistent character design across shots, avoid heavy black ink outlines, avoid halftone dots, avoid 3D render look, avoid watercolor paper texture, avoid chibi proportions',
    description: '韩国条漫/网漫精致上色风',
  },
  {
    name: '黑白漫画', value: 'noir', sortOrder: 10,
    prompt: 'black and white manga illustration, high-contrast monochrome ink work, dynamic hatching and cross-hatching shading, bold solid blacks with dramatic negative space, screentone gray gradation, expressive confident ink linework, cinematic noir lighting, professional manga page quality, consistent character design across shots, strictly no color, avoid grayscale blur smudging, avoid painterly soft edges, avoid photorealism, avoid 3D render look',
    description: '黑白漫/ Noir 高对比墨水风',
  },
]

/**
 * 旧版种子 prompt — 用于内容寻址升级：
 * 仅当库中行的 prompt 仍等于旧种子值（未被用户在设置页编辑过）才覆盖为新 prompt
 */
const LEGACY_SEED_PROMPTS: Record<string, string | string[]> = {
  // v1：含 jade accessories，易被视频模型当成必出玉佩
  'live-guzhuang': 'ultra-realistic cinematic Chinese costume drama live-action look, period historical film photography, authentic traditional Chinese hanfu and ancient court attire with intricate embroidery silk textures and jade accessories, natural Asian skin tones with realistic pores and fabric weave detail, true human anatomy and proportions, shallow depth of field with creamy bokeh, soft natural daylight or candlelit palace ambience, subtle film grain, 35mm and anamorphic cinematic framing, elegant muted jewel-tone period color grading, detailed palace garden mountain and historical architecture environments, consistent actor appearance and costume continuity across shots, avoid cartoon or anime features, avoid 3D render look, avoid illustration style, avoid modern clothing and props, avoid plastic waxy skin, avoid over-smoothing beauty filter',
  '3d': [
    '3D CG animation style, game-engine quality render, semi-realistic stylized characters, refined facial features, detailed materials and textures, cinematic lighting, high detail',
    // v2：半写实 + SSS 容易漂成真脸
    'high-quality 3D CG animation still, modern game-engine cinematic render, Unreal Engine and Pixar grade quality, semi-realistic stylized characters with refined facial features, clean sculpted anatomy, detailed skin shader with subtle subsurface scattering, PBR materials with crisp detailed textures, volumetric cinematic lighting with soft rim light, rich depth of field, polished film color grading, detailed environment art, sharp focus, consistent character design across shots, avoid flat lighting, avoid plastic waxy skin, avoid low-poly blurry look, avoid 2D flat cel shading, avoid anime line art',
    // v3：非真人但仍偏写实 CG → 再往二次元动漫靠
    'stylized Chinese 3D manju / donghua CG animation still, clearly animated 3D character not a real person, game-cinematic Unreal-style render with stylized proportions, slightly larger expressive eyes, simplified smooth skin without pores freckles or real makeup texture, clean sculpted cartoon-realistic facial planes, PBR costume materials with crisp fabric detail, soft studio key light plus rim light, polished cinematic color grading, sharp focus, consistent 3D character design across shots, look like premium vertical short-drama 3D animation key art, avoid photorealism, avoid live-action film still, avoid real human photography, avoid skin pores and subsurface-scattering hyperreal faces, avoid documentary camera bokeh and film grain, avoid 2D flat cel shading, avoid anime line art, avoid low-poly blurry look',
    // v4：偏 flat toon → 改为精美游戏 CG 二次元角色（大眼瓷肌、服饰金饰高细节）
    'Chinese 3D anime / donghua manju key art, stylized 3D cartoon animation character clearly not a real person, anime-like large expressive eyes and simplified cute-handsome facial features, smooth porcelain-like stylized skin with no pores freckles or real makeup, soft toon-shaded 3D look with gentle cel-inspired color blocks plus subtle ambient occlusion, slightly exaggerated anime proportions, glossy anime hair strands, colorful costume with clean readable shapes, soft studio rim light, vivid anime color grading, sharp focus, consistent 3D anime character design across shots, premium vertical short-drama 3D anime still, avoid photorealism, avoid live-action film still, avoid real human photography, avoid hyperreal Unreal skin SSS, avoid documentary bokeh and film grain, avoid western comic ink, avoid low-poly blurry look',
  ],
  anime: 'Japanese anime style, cel shading, clean crisp line art, vivid saturated colors, expressive character designs, detailed painted backgrounds',
  ghibli: 'Studio Ghibli style, hand-drawn animation, soft watercolor painted backgrounds, warm nostalgic lighting, gentle natural palette, whimsical cozy atmosphere',
  watercolor: 'watercolor illustration style, soft translucent washes, visible paper texture, delicate fluid brushwork, light airy atmosphere, hand-painted storybook feel',
  comic: 'Western comic book style, bold black ink outlines, halftone dot shading, dynamic saturated colors, dramatic contrast lighting, flat graphic novel look',
}

/**
 * 已下架的种子预设 — 内容寻址删除：仅当库中行的 prompt 仍是种子原文
 * （未被用户编辑过）才删除；用户改过的同名行视为用户数据保留。
 * live（真人写实）：真人影像过不了平台真人内容审核，下架。
 */
const REMOVED_SEED_PROMPTS: Record<string, string> = {
  live: 'ultra-realistic cinematic live-action look, professional film photography, natural skin tones with detailed pores and realistic texture, true human anatomy and proportions, shallow depth of field with creamy bokeh, cinematic three-point lighting, subtle film grain, 35mm lens cinematic framing, true-to-life color grading, detailed real-world environments, consistent actor appearance across shots, avoid cartoon or anime features, avoid 3D render look, avoid illustration style, avoid plastic waxy skin, avoid over-smoothing beauty filter',
}

// INSERT ... SELECT WHERE NOT EXISTS → 幂等：只补全局缺失行，不覆盖用户编辑 / 个人副本
// （SQLite 无 FROM DUAL，无 FROM 的 SELECT 合法）
const SEED_SQL = 'INSERT INTO style_presets ("name", "value", "prompt", "description", "sort_order", "is_active", "created_at", "updated_at") SELECT ?, ?, ?, ?, ?, 1, ?, ? WHERE NOT EXISTS (SELECT 1 FROM style_presets WHERE value = ? AND user_id IS NULL)'
// 内容寻址升级：仅全局行；命中旧种子原文才更新（个人副本与用户改过的全局行不动）
const UPGRADE_SQL = 'UPDATE style_presets SET "name" = ?, "prompt" = ?, "description" = ?, "sort_order" = ?, "updated_at" = ? WHERE "value" = ? AND "prompt" = ? AND user_id IS NULL'
// 同步种子默认排序：仅全局行（用户个人副本不动）
const SORT_SQL = 'UPDATE style_presets SET "sort_order" = ?, "updated_at" = ? WHERE "value" = ? AND user_id IS NULL'
// 内容寻址下架：仅全局行
const REMOVE_SQL = 'DELETE FROM style_presets WHERE "value" = ? AND "prompt" = ? AND user_id IS NULL'

function ensureColumn(sqlite: Database.Database, table: string, name: string, type: string) {
  const cols = new Set((sqlite.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map(c => c.name))
  if (!cols.has(name)) sqlite.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`)
}

function isRealApiServiceConfig(
  row: { service_type?: string; provider?: string | null; name?: string; base_url?: string },
  serviceType: 'text' | 'image' | 'video',
): boolean {
  if (String(row.service_type || '') !== serviceType) return false
  if (String(row.provider || '').toLowerCase() !== 'openai') return false
  const name = String(row.name || '')
  const base = String(row.base_url || '').toLowerCase()
  const nameHit = serviceType === 'text'
    ? (name.includes('莲花文本') || name.includes('Real-API'))
    : serviceType === 'image'
      ? (name.includes('莲花图片') || name.includes('Real-API'))
      : (name.includes('莲花视频') || name.includes('Real-API'))
  return nameHit || /real-api\.yunfm\.cn|yunfm\.cn/.test(base)
}

function parseModelList(raw: string | null | undefined): string[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean)
    if (typeof parsed === 'string' && parsed.trim()) return [parsed.trim()]
  } catch {
    const s = String(raw).trim()
    if (s) return [s]
  }
  return []
}

/**
 * 存量用户文本/图/视频配置不会随前端预设自动更新。
 * 启动时合并最新 Real-API 推荐模型：推荐在前，用户额外模型保留在后。
 */
function migrateRealApiMediaModels(sqlite: Database.Database) {
  const rows = sqlite.prepare(
    `SELECT id, service_type, provider, name, base_url, model FROM ai_service_configs`,
  ).all() as Array<{
    id: number
    service_type: string
    provider: string | null
    name: string
    base_url: string
    model: string | null
  }>
  const update = sqlite.prepare(
    `UPDATE ai_service_configs SET model = ?, updated_at = ? WHERE id = ?`,
  )
  let textPatched = 0
  let imagePatched = 0
  let videoPatched = 0
  const ts = new Date().toISOString()
  const recommendedByKind = {
    text: REAL_API_TEXT_MODELS,
    image: REAL_API_IMAGE_MODELS,
    video: REAL_API_VIDEO_MODELS,
  } as const
  const removedByKind = {
    text: REAL_API_REMOVED_TEXT_MODELS,
    image: [] as string[],
    video: [] as string[],
  } as const
  for (const row of rows) {
    const kind = (['text', 'image', 'video'] as const).find((k) => isRealApiServiceConfig(row, k))
    if (!kind) continue
    const { next, changed } = mergeRealApiModels(parseModelList(row.model), recommendedByKind[kind], removedByKind[kind])
    if (!changed) continue
    update.run(JSON.stringify(next), ts, row.id)
    if (kind === 'text') textPatched += 1
    else if (kind === 'image') imagePatched += 1
    else videoPatched += 1
  }
  if (textPatched > 0) console.log(`💬 Real-API 文本配置已同步最新推荐模型：${textPatched} 条`)
  if (imagePatched > 0) console.log(`🖼️ Real-API 图片配置已同步最新推荐模型：${imagePatched} 条`)
  if (videoPatched > 0) console.log(`🎬 Real-API 视频配置已同步最新推荐模型：${videoPatched} 条`)
}

/**
 * 旧库 style_presets 带表级 UNIQUE(value)，与 SaaS 个人副本冲突。
 * 检测到尚未建立局部唯一索引时重建表（保留数据），改为全局/用户两套局部唯一索引。
 */
function migrateStylePresetsUniqueConstraint(sqlite: Database.Database) {
  const indexes = sqlite.prepare(
    `SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'style_presets'`,
  ).all() as { name: string }[]
  if (indexes.some(i => i.name === 'idx_style_presets_user_value')) {
    sqlite.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_style_presets_global_value ON style_presets(value) WHERE user_id IS NULL')
    sqlite.exec('CREATE INDEX IF NOT EXISTS idx_style_presets_user_id ON style_presets(user_id)')
    return
  }

  sqlite.exec(`
    CREATE TABLE style_presets__saas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      name TEXT NOT NULL,
      value TEXT NOT NULL,
      prompt TEXT NOT NULL,
      description TEXT,
      sort_order INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    INSERT INTO style_presets__saas (id, user_id, name, value, prompt, description, sort_order, is_active, created_at, updated_at)
      SELECT id, user_id, name, value, prompt, description, sort_order, is_active, created_at, updated_at FROM style_presets;
    DROP TABLE style_presets;
    ALTER TABLE style_presets__saas RENAME TO style_presets;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_style_presets_global_value ON style_presets(value) WHERE user_id IS NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_style_presets_user_value ON style_presets(user_id, value) WHERE user_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_style_presets_user_id ON style_presets(user_id);
  `)
}

export function initSqliteSchema(sqlite: Database.Database) {
  for (const statement of sqliteSchemaStatements) {
    sqlite.exec(statement)
  }
  // 兼容已安装库：增量补列，不改写历史数据。
  const taskColumns = new Set((sqlite.prepare('PRAGMA table_info(sys_task)').all() as { name: string }[]).map(c => c.name))
  for (const [name, type] of Object.entries({ config_id: 'INTEGER', config_base_url: 'TEXT', stage: 'TEXT', error_code: 'TEXT' })) {
    if (!taskColumns.has(name)) sqlite.exec(`ALTER TABLE sys_task ADD COLUMN ${name} ${type}`)
  }
  ensureColumn(sqlite, 'dramas', 'user_id', 'INTEGER')
  ensureColumn(sqlite, 'ai_service_configs', 'user_id', 'INTEGER')
  ensureColumn(sqlite, 'style_presets', 'user_id', 'INTEGER')
  ensureColumn(sqlite, 'storyboard_characters', 'variant_id', 'INTEGER')
  ensureColumn(sqlite, 'characters', 'reference_audios', 'TEXT')
  ensureColumn(sqlite, 'characters', 'voice_style', 'TEXT')
  ensureColumn(sqlite, 'scenes', 'reference_images', 'TEXT')
  ensureColumn(sqlite, 'props', 'reference_images', 'TEXT')
  ensureColumn(sqlite, 'users', 'admin_menus', 'TEXT')
  ensureColumn(sqlite, 'video_merges', 'progress', 'INTEGER DEFAULT 0')
  sqlite.exec('CREATE INDEX IF NOT EXISTS idx_dramas_user_id ON dramas(user_id)')
  sqlite.exec('CREATE INDEX IF NOT EXISTS idx_ai_service_configs_user_id ON ai_service_configs(user_id)')
  sqlite.exec('CREATE INDEX IF NOT EXISTS idx_users_username ON users(username)')
  migrateStylePresetsUniqueConstraint(sqlite)
  migrateRealApiMediaModels(sqlite)
  const insertSeed = sqlite.prepare(SEED_SQL)
  const upgradeSeed = sqlite.prepare(UPGRADE_SQL)
  const sortSeed = sqlite.prepare(SORT_SQL)
  const removeSeed = sqlite.prepare(REMOVE_SQL)
  for (const s of stylePresetSeeds) {
    const ts = new Date().toISOString()
    insertSeed.run(s.name, s.value, s.prompt, s.description, s.sortOrder, ts, ts, s.value)
    const legacy = LEGACY_SEED_PROMPTS[s.value]
    const legacyList = !legacy ? [] : Array.isArray(legacy) ? legacy : [legacy]
    for (const legacyPrompt of legacyList) {
      const res = upgradeSeed.run(s.name, s.prompt, s.description, s.sortOrder, ts, s.value, legacyPrompt)
      if (res.changes > 0) console.log(`🎨 风格预设「${s.name}」已升级为最新种子提示词`)
    }
    sortSeed.run(s.sortOrder, ts, s.value)
  }
  for (const [value, prompt] of Object.entries(REMOVED_SEED_PROMPTS)) {
    const res = removeSeed.run(value, prompt)
    if (res.changes > 0) console.log(`🗑️ 风格预设「${value}」已下架`)
  }
}
