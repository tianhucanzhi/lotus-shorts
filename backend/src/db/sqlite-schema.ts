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
  REAL_API_REMOVED_VIDEO_MODELS,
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
    resolution TEXT DEFAULT '480p',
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

  // AI 编剧室：整剧故事圣经（1:1 绑定 dramas.id）
  `CREATE TABLE IF NOT EXISTS drama_story_bibles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    drama_id INTEGER NOT NULL UNIQUE,
    source_mode TEXT NOT NULL DEFAULT 'idea',
    source_text TEXT,
    logline TEXT,
    genre_track TEXT,
    target_audience TEXT,
    episode_count INTEGER NOT NULL DEFAULT 10,
    episode_duration INTEGER NOT NULL DEFAULT 90,
    paywall_episode INTEGER DEFAULT 10,
    worldview TEXT,
    characters_json TEXT,
    scenes_json TEXT,
    props_json TEXT,
    foreshadowing_json TEXT,
    structure_template TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_drama_story_bibles_drama_id ON drama_story_bibles (drama_id)`,

  // AI 编剧室：分集节拍板与编剧草稿（1:N 绑定 dramas.id）
  `CREATE TABLE IF NOT EXISTS drama_episode_beats (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    drama_id INTEGER NOT NULL,
    episode_number INTEGER NOT NULL,
    episode_id INTEGER,
    title TEXT NOT NULL,
    hook TEXT,
    conflict TEXT,
    twist TEXT,
    cliffhanger TEXT,
    summary TEXT,
    emotion_score INTEGER NOT NULL DEFAULT 60,
    is_paywall INTEGER NOT NULL DEFAULT 0,
    draft_script TEXT,
    diagnosis_json TEXT,
    status TEXT NOT NULL DEFAULT 'outline',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_drama_episode_beats_drama_id ON drama_episode_beats (drama_id)`,
  `CREATE INDEX IF NOT EXISTS idx_drama_episode_beats_ep_num ON drama_episode_beats (drama_id, episode_number)`,

  // AI 编剧室：爆款拉片与短剧结构模板库
  `CREATE TABLE IF NOT EXISTS script_templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    name TEXT NOT NULL,
    genre_track TEXT NOT NULL,
    description TEXT,
    structure_json TEXT NOT NULL,
    source_excerpt TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_script_templates_user_id ON script_templates (user_id)`,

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
    description: '真人古装影视质感，权谋/宅斗/穿越汉服写实成片',
  },
  {
    name: '真人现代剧', value: 'live-xiandai', sortOrder: 2,
    prompt: 'ultra-realistic cinematic modern Chinese short-drama live-action look, contemporary urban film photography, authentic present-day fashion and everyday clothing with natural fabric textures, natural Asian skin tones with realistic pores and makeup detail, true human anatomy and proportions, shallow depth of field with creamy bokeh, soft natural daylight or warm city night ambience, subtle film grain, 35mm and anamorphic cinematic framing, clean contemporary color grading with soft contrast, detailed modern city streets apartments cafes offices and lifestyle environments, consistent actor appearance and outfit continuity across shots, avoid cartoon or anime features, avoid 3D render look, avoid illustration style, avoid ancient costume hanfu and period props, avoid plastic waxy skin, avoid over-smoothing beauty filter',
    description: '真人现代都市影视质感，霸总/战神/职场/甜宠写实成片',
  },
  {
    name: '真人年代 / 民国', value: 'live-niandai', sortOrder: 3,
    prompt: 'ultra-realistic cinematic Chinese period retro live-action drama look, authentic 1930s Republic-era or 1980s-1990s vintage Chinese film photography, period-accurate tailoring qipao trench coats wool suits cotton jackets and vintage hairstyles with authentic weathered fabric textures, natural Asian skin tones with realistic pores and subtle warmth, true human anatomy and proportions, nostalgic 35mm Kodak film grain and soft halation, warm amber and muted teal vintage color grading, atmospheric old Shanghai boulevards shikumen alleys brick courtyards vintage factories and dimly lit parlors, consistent actor appearance and period costume continuity across shots, avoid modern smartphones skyscrapers or contemporary streetwear, avoid ancient hanfu, avoid cartoon or anime features, avoid 3D render look, avoid plastic waxy skin',
    description: '80/90年代致富剧与民国豪门谍战复古影视质感',
  },
  {
    name: '3D 现代漫剧', value: '3d-modern', sortOrder: 4,
    prompt: 'premium Chinese modern 3D manju / next-gen urban game CG character key art like high-end Unreal Engine 5 romance and sci-fi urban cinematic render, handsome and gorgeous stylized 3D anime-idol faces with luminous expressive eyes refined features and smooth porcelain skin with no real-photo pores or documentary grain, silky modern hairstyles with crisp strand highlights, sleek contemporary fashion tailored suits trench coats evening gowns streetwear and modern accessories with realistic PBR fabric leather and metal textures, glamorous modern city skyline luxury apartments rain-slicked neon streets and upscale interiors, cinematic beauty lighting with soft rim light and shallow depth of field, polished contemporary color grading, clearly stylized 3D virtual character not a live-action photo, avoid live-action photography, avoid real human skin pores, avoid ancient hanfu or fantasy armor, avoid flat 2D cel anime line art, avoid chibi, avoid low-poly plastic look',
    description: '次世代都市 3D 漫剧（对标恋与深空/吞噬星空都市篇），现代穿搭非真人',
  },
  {
    name: '3D 仙侠漫剧', value: '3d', sortOrder: 5,
    prompt: 'premium Chinese 3D xianxia manju / donghua character key art, high-end game CG beauty render like polished Unreal Engine character showcase, elegant stylized anime-idol face with large luminous eyes refined brows small nose soft lips, smooth porcelain skin with gentle blush no visible pores freckles or real-photo makeup texture, silky flowing long hair with crisp strand highlights, slim graceful body proportions, richly detailed xianxia fantasy and ancient costume with intricate gold filigree embroidery flowing silk and metallic ornaments, soft cinematic beauty lighting with delicate rim light, shallow glamorous depth of field, vivid jewel-tone color grading, ultra-detailed fabric and jewelry, masterpiece 3D anime character still clearly not a real person, avoid live-action photography, avoid real human skin pores and documentary film grain, avoid modern streetwear, avoid flat 2D cel anime line art, avoid chibi, avoid low-poly blurry plastic look',
    description: '玄幻修仙/古风 3D 国漫 CG 角色，丝绸金饰高细节、非真人写真',
  },
  {
    name: '国风 2.5D', value: 'guofeng', sortOrder: 6,
    prompt: 'Chinese guofeng 2.5D illustration style, semi-realistic donghua-quality character art, elegant flowing line work, rich traditional Chinese aesthetic elements, layered ink-wash inspired atmospheric backgrounds, refined silk and fabric textures, soft luminous lighting with gentle haze, sophisticated muted jewel-tone palette, xianxia drama poster quality, consistent character design across shots, avoid flat cel shading, avoid western comic ink style, avoid photorealism, avoid plastic 3D look, avoid modern clothing and props unless specified',
    description: '国风动画/仙侠剧质感，2.5D 半写实主力画风',
  },
  {
    name: '赛博科幻 / 末世', value: 'scifi-cyber', sortOrder: 7,
    prompt: 'cinematic sci-fi cyberpunk and post-apocalyptic visual style, high-budget futuristic concept art and Unreal Engine cinematic look, sleek tactical armor exosuits weathered survival gear and holographic HUD interfaces, towering megacities rain-soaked neon alleys ruined wasteland fortresses and glowing energy effects, dramatic volumetric fog cyan-magenta and tungsten rim lighting, crisp metallic carbon-fiber and distressed concrete textures, anamorphic lens flare and high-contrast cinematic color grading, consistent character design and gear continuity across shots, avoid pastoral fairytale look, avoid ancient hanfu, avoid flat pastel cartoon, avoid low-detail blurry surfaces',
    description: '科幻机甲、赛博朋克与末世求生废土硬核视觉',
  },
  {
    name: '韩系网漫', value: 'webtoon', sortOrder: 8,
    prompt: 'Korean webtoon manhwa style, clean digital painting with soft gradient shading, slim elegant character proportions, large expressive eyes with detailed highlights, soft glowing skin rendering, romantic dreamy lighting, modern pastel-to-vivid color palette, detailed fashion and fabric rendering, webtoon key visual quality, consistent character design across shots, avoid heavy black ink outlines, avoid halftone dots, avoid 3D render look, avoid watercolor paper texture, avoid chibi proportions',
    description: '韩国条漫/网漫精致上色风，女频甜宠/霸总主力',
  },
  {
    name: '日漫赛璐璐', value: 'anime', sortOrder: 9,
    prompt: 'Japanese TV anime style, clean cel shading with hard-edged shadow shapes, crisp uniform black line art, vivid saturated color palette, expressive large-eyed character design with on-model proportions, detailed hand-painted anime backgrounds, dramatic anime key lighting with screentone highlights, key-visual poster quality, consistent character design across shots, avoid 3D CGI look, avoid painterly soft blending, avoid watercolor texture, avoid photorealism, avoid thick western comic outlines',
    description: '日式赛璐璐 2D 动画风格，热血/校园/异能',
  },
  {
    name: '暗黑悬疑电影', value: 'suspense-noir', sortOrder: 10,
    prompt: 'cinematic dark suspense thriller film look, neo-noir mystery drama photography, high-contrast chiaroscuro lighting with deep moody shadows and cold rain-slicked reflections, tense atmospheric interiors dim corridors flickering fluorescent lights and foggy midnight streets, muted desaturated teal-slate and cold amber film color grading, subtle 35mm film grain, sharp psychological tension in character expressions and body language, realistic modern clothing and grounded gritty environments, consistent character appearance across shots, avoid bright cheerful pastel tones, avoid comedy cartoon look, avoid flat even studio lighting, avoid anime or chibi features',
    description: '高张力暗调电影质感，刑侦/循环/规则怪谈悬疑专属',
  },
  {
    name: '吉卜力手绘', value: 'ghibli', sortOrder: 11,
    prompt: 'Studio Ghibli hand-drawn animation style, soft painterly brushwork with organic hand-crafted line quality, lush warm watercolor painted backgrounds, gentle natural daylight with nostalgic warm glow, muted earthy natural color palette, whimsical cozy storybook atmosphere, subtle film-grain softness, theatrical background art quality, consistent character design across shots, avoid hard cel shading, avoid 3D render look, avoid neon over-saturated colors, avoid sharp digital edges, avoid photorealism',
    description: '吉卜力手绘治愈风，适合情感/童话/治愈题材',
  },
  {
    name: '美式漫画', value: 'comic', sortOrder: 12,
    prompt: 'Western graphic-novel comic book style, bold confident black ink outlines, halftone dot shading and screentone gradients, dynamic saturated colors with dramatic contrast, dramatic spotlight lighting, flat graphic print look, sharp inking details, dynamic cinematic composition, consistent character design across shots, avoid painterly soft blending, avoid watercolor washes, avoid photorealistic rendering, avoid 3D CGI look, avoid anime cel shading',
    description: '美式漫画粗线条风格，适合出海/硬派题材',
  },
  {
    name: '黑白漫画', value: 'noir', sortOrder: 13,
    prompt: 'black and white manga illustration, high-contrast monochrome ink work, dynamic hatching and cross-hatching shading, bold solid blacks with dramatic negative space, screentone gray gradation, expressive confident ink linework, cinematic noir lighting, professional manga page quality, consistent character design across shots, strictly no color, avoid grayscale blur smudging, avoid painterly soft edges, avoid photorealism, avoid 3D render look',
    description: '黑白漫 / Noir 高对比墨水风',
  },
  {
    name: '水彩绘本', value: 'watercolor', sortOrder: 14,
    prompt: 'delicate watercolor storybook illustration, soft translucent color washes, visible cold-press paper texture, fluid hand-painted brushstrokes with gentle pigment bleeds, light airy atmosphere, harmonious pastel palette, whimsical children book charm, loose expressive edges, consistent character design across shots, avoid bold black outlines, avoid digital airbrush look, avoid harsh contrast, avoid 3D rendering, avoid photorealism',
    description: '水彩插画绘本质感',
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
    // v5：拆分 3D 现代漫剧 / 3D 仙侠漫剧 前的通用 3D 漫剧种子
    'premium Chinese 3D manju / donghua character key art, high-end game CG beauty render like polished Unreal Engine character showcase, elegant stylized anime-idol face with large luminous eyes refined brows small nose soft lips, smooth porcelain skin with gentle blush no visible pores freckles or real-photo makeup texture, silky flowing hair with crisp strand highlights, slim graceful body proportions, richly detailed fantasy costume with intricate gold filigree embroidery silk and metal materials, soft cinematic beauty lighting with delicate rim light, shallow glamorous depth of field, vivid jewel-tone color grading, ultra-detailed fabric and jewelry, masterpiece 3D anime character still clearly not a real person, avoid live-action photography, avoid real human skin pores and documentary film grain, avoid flat 2D cel anime line art, avoid chibi, avoid low-poly blurry plastic look',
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
    video: REAL_API_REMOVED_VIDEO_MODELS,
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
  seedBuiltinScriptTemplates(sqlite)
}

const BUILTIN_SCRIPT_TEMPLATES = [
  {
    name: '重生复仇 · 黄金十集爆发流',
    genreTrack: '重生逆袭',
    description: '开篇3秒极致屈辱/惨死重生，前3集快速立威打脸，第10集身份/证据彻底掀桌卡付费点。',
    structure: {
      hookFormula: '前3秒直接切入生死危局或极度屈辱现场，台词一句点破前世今生反差',
      pacingCurve: 'EP1-2极速立威 → EP3-5智斗设局 → EP6-8反派反扑危机 → EP9-10真相引爆付费卡点',
      cliffhangerStyle: '强反转定格：主角亮出底牌瞬间、或反派惊恐失声的半句话截断',
      dialogueStyle: '短句强情绪，每句不超过18字，善用反问与冷笑反差',
    },
  },
  {
    name: '隐世大佬 · 装猪吃虎打脸流',
    genreTrack: '都市爽剧',
    description: '主角低调隐忍遭势利眼轻视，每次危急关头逐层揭露马甲，层层递进爽感拉满。',
    structure: {
      hookFormula: '势利亲戚/反派当众羞辱，主角不动声色，镜头给到隐藏信物或神秘来电',
      pacingCurve: '小打脸(EP1-3) → 行业大佬下跪(EP4-6) → 幕后BOSS登场(EP7-9) → 终极马甲半揭晓(EP10)',
      cliffhangerStyle: '大人物突然推门下跪喊“尊上/先生”，全场震惊定格',
      dialogueStyle: '反派嚣张浮夸，主角惜字如金、一针见血',
    },
  },
  {
    name: '先婚后爱 · 极限拉扯甜虐流',
    genreTrack: '霸总甜宠',
    description: '契约婚姻+误会拉扯，高甜壁咚与醋意名场面高频交替，兼顾情绪价值与情感悬念。',
    structure: {
      hookFormula: '民政局/婚礼现场突发变故，临时闪婚高冷神秘对象，第一句台词定契约规则',
      pacingCurve: '欢喜冤家同居(EP1-3) → 护短打脸绿茶(EP4-6) → 动心试探(EP7-8) → 身份误会/白月光危机(EP9-10)',
      cliffhangerStyle: '暧昧极限靠近被打断，或藏在抽屉里的旧照片/秘密曝光',
      dialogueStyle: '推拉感强、嘴硬心软，多用潜台词和眼神动作描写',
    },
  },
  {
    name: '古风权谋 · 替嫁/庶女逆袭流',
    genreTrack: '古风权谋',
    description: '深宅大院步步惊心，女主清醒毒舌、借力打力，兼具视觉美学与高智商爽感。',
    structure: {
      hookFormula: '大婚夜/祠堂受罚开局，反手识破毒计反将一军',
      pacingCurve: '立稳脚跟(EP1-3) → 掌家查账反杀(EP4-6) → 朝堂暗流牵连(EP7-9) → 宫宴惊天反转(EP10)',
      cliffhangerStyle: '圣旨突降或密信落入敌手，主角冷眼微笑“好戏才刚开始”',
      dialogueStyle: '半古风通俗化，有韵味但不晦涩，金句铿锵有力',
    },
  },
  {
    name: '高能悬疑 · 密室/循环解谜流',
    genreTrack: '都市悬疑',
    description: '强信息密度+每集抛出一个新线索并推翻上一集假设，极适合高完播率留存。',
    structure: {
      hookFormula: '离奇现场/神秘倒计时/诡异电话直接切入，制造强好奇心缺口',
      pacingCurve: '发现异常(EP1-2) → 首个嫌疑人翻车(EP3-5) → 规则升级/内鬼浮现(EP6-8) → 真凶身份惊天反转(EP9-10)',
      cliffhangerStyle: '监控画面最后1秒闪过熟悉身影，或受害者突然睁眼',
      dialogueStyle: '紧凑克制、充满信息量，用动作和细节线索替代大段解释',
    },
  },
  {
    name: 'AI 漫剧 · 异能觉醒热血燃流',
    genreTrack: 'AI漫剧',
    description: '专为 AI 视觉表现优化，强调高燃视觉奇观、清晰单人/双人特写构图与极速升级节奏。',
    structure: {
      hookFormula: '末世/异界危机爆发，废柴主角觉醒SSS级禁忌异能，视觉特效瞬间拉满',
      pacingCurve: '觉醒初战(EP1-2) → 秘境夺宝升级(EP3-5) → 强敌围剿绝境反杀(EP6-8) → 终极BOSS降临(EP9-10)',
      cliffhangerStyle: '主角瞳孔变色/武器形态进化，能量光柱冲天而起定格',
      dialogueStyle: '中二燃感+简洁战吼，画面动作极度可视化，利于AI直接出分镜',
    },
  },
  {
    name: '穿越大男主 · 降维打击科技兴国流',
    genreTrack: '穿越大男主',
    description: '现代特种兵/工程师携带热武器或硬核知识穿回古代乱世，冷兵器时代降维碾压、收编铁军。',
    structure: {
      hookFormula: '开局落地乱世死局（屠村/抄家/边关破城），主角掏出跨时代底牌一击逆转',
      pacingCurve: '绝境立威(EP1-2) → 亮出黑科技震惊古人(EP3-5) → 招兵买马打脸权贵(EP6-8) → 大军压境反杀付费卡点(EP9-10)',
      cliffhangerStyle: '敌军万骑压境，主角冷笑按下引爆器/架起现代重火力定格',
      dialogueStyle: '硬核干脆、古今思维反差拉满，善用视觉冲击替代长篇科普',
    },
  },
  {
    name: '仙侠玄幻 · 退婚废柴逆天证道流',
    genreTrack: '仙侠玄幻',
    description: '开局灵根被夺/当众退婚，觉醒上古剑骨或禁忌神瞳，宗门大比一路碾压横扫天骄。',
    structure: {
      hookFormula: '宗门大殿当众退婚羞辱，主角立下三年之约，体内沉睡神物瞬间苏醒',
      pacingCurve: '破境反杀欺辱者(EP1-3) → 秘境斩妖夺机缘(EP4-6) → 宗门大比震惊长老(EP7-8) → 昔日未婚妻悔恨+强敌降临(EP9-10)',
      cliffhangerStyle: '剑意冲霄撕裂苍穹，古宗老祖破关而出惊呼“禁忌体质”',
      dialogueStyle: '铿锵霸气、金句燃感强，招式画面清晰易出 AI 特效图',
    },
  },
  {
    name: '宫斗宅斗 · 主母掌家手撕白莲流',
    genreTrack: '宫斗宅斗',
    description: '嫡女/主母清醒不恋爱脑，专治绿茶小妾与偏心婆母，账本证据甩脸、步步夺权。',
    structure: {
      hookFormula: '开局婆母逼交嫁妆/小妾装病栽赃，女主不哭不闹直接反手甩出铁证',
      pacingCurve: '立规矩夺掌家权(EP1-3) → 揭穿假孕/克扣银两(EP4-6) → 借外祖/皇室势力反压(EP7-8) → 和离掀桌/渣男追妻火葬场(EP9-10)',
      cliffhangerStyle: '女主淡定喝茶亮出休书/御赐金牌，全场跪地失色',
      dialogueStyle: '字字珠玑、笑里藏刀，礼法压人爽感十足',
    },
  },
  {
    name: '末世求生 · 重生囤货安全屋流',
    genreTrack: '末世求生',
    description: '极寒/丧尸末世前重生，觉醒无限空间狂囤百亿物资，打造堡垒看白眼狼邻居雪地跪求。',
    structure: {
      hookFormula: '前世被亲戚邻居分食冻死，睁眼回到末世前7天，银行卡百亿到账',
      pacingCurve: '疯狂囤货改堡垒(EP1-2) → 极寒降临反派嚣张(EP3-4) → 屋内火锅红酒屋外冰天雪地对比打脸(EP5-7) → 暴徒强攻安全屋反杀(EP8-10)',
      cliffhangerStyle: '监控里暴徒砸门，主角慢悠悠启动电网/机枪防线定格',
      dialogueStyle: '极度反差感，物资细节可视化强，情绪宣泄直接',
    },
  },
  {
    name: '科幻机甲 · 废星少年星际争霸流',
    genreTrack: '科幻机甲',
    description: '赛博/星际废土开局，捡到失落古文明核心打造神级机甲，单挑财阀舰队。',
    structure: {
      hookFormula: '废品回收站里残破机甲突然睁眼认主，财阀追兵已封锁整条街区',
      pacingCurve: '初驾机甲突围(EP1-2) → 地下机甲擂台连胜(EP3-5) → 揭露财阀黑幕遭通缉(EP6-8) → 轨道空降神级形态迎战舰队(EP9-10)',
      cliffhangerStyle: '全息警报拉响，巨型机甲展开光翼冲破大气层定格',
      dialogueStyle: '冷峻科技感+热血宣言，强视觉镜头调度',
    },
  },
  {
    name: '年代家庭 · 八零下岗逆袭致富流',
    genreTrack: '年代家庭',
    description: '80/90年代改制浪潮，受气主妇/下岗工人靠超前眼光摆摊建厂，打脸势利婆家。',
    structure: {
      hookFormula: '腊月大雪天被恶婆婆赶出家门，主角怀揣仅剩五十块钱立誓翻身',
      pacingCurve: '第一桶金惊艳全街(EP1-3) → 极品亲戚眼红使绊被反杀(EP4-6) → 拿下国营大单建厂(EP7-8) → 昔日嫌弃她的全家上门求收留(EP9-10)',
      cliffhangerStyle: '主角开着桑塔纳回村，手拿万元存折让恶婆婆当众哑口无言',
      dialogueStyle: '烟火气足、接地气、极易引发中老年与下沉市场共鸣',
    },
  },
  {
    name: '战神归来 · 护女/护妻雷霆清算流',
    genreTrack: '战神归来',
    description: '镇国统帅隐姓埋名归乡，却见女儿/爱妻受尽欺凌，一通电话十万将士压境清算。',
    structure: {
      hookFormula: '雨夜女儿被恶霸踩碎救命药，父亲捡起染血的五星勋章拨通绝密红机',
      pacingCurve: '单手镇压小恶霸(EP1-2) → 幕后豪门叫嚣动用黑白两道(EP3-5) → 军车封城大人物战栗跪拜(EP6-8) → 揪出当年害家真凶终极审判(EP9-10)',
      cliffhangerStyle: '直升机轰鸣降落，全城大屏亮出统帅令，反派瘫软在地',
      dialogueStyle: '铁血威严、句句千钧，极强压迫感与护短爽点',
    },
  },
  {
    name: '职场商战 · 实习生掀翻黑心资本流',
    genreTrack: '职场商战',
    description: '背锅被裁的底层打工人实为顶级收购方幕后操盘手，反手做空黑心上司与无良公司。',
    structure: {
      hookFormula: '庆功宴上总监抢功并当众羞辱开除主角，主角平静签字转身接听百亿并购电话',
      pacingCurve: '隐忍离场埋雷(EP1-2) → 竞标会神级方案打脸前司(EP3-5) → 资本围剿前总监跪求放过(EP6-8) → 董事会大门推开主角坐上董事长位(EP9-10)',
      cliffhangerStyle: '主角把辞退通知书拍回前老板桌上：“现在，轮到你收拾东西了”',
      dialogueStyle: '犀利克制、现代职场金句密集，强代入感',
    },
  },
  {
    name: '萌宝神医 · 天才奶娃助攻认亲流',
    genreTrack: '萌宝神医',
    description: '神医女主携高智商萌宝归国，萌宝神助攻智斗绿茶反派，揭开豪门生父秘密。',
    structure: {
      hookFormula: '机场萌宝一眼撞上冷面首富，奶声奶气一句话戳破反派假孕阴谋',
      pacingCurve: '神医妙手救豪门老爷子(EP1-3) → 萌宝整蛊绿茶名场面(EP4-6) → DNA报告暗中被调包危机(EP7-8) → 宴会厅大屏曝光真相一家认亲(EP9-10)',
      cliffhangerStyle: '萌宝举起黑客平板把反派丑闻投上全场大屏，冷面首富红了眼眶',
      dialogueStyle: '反差萌+甜爽交织，萌宝金句频出极具传播力',
    },
  },
  {
    name: '校园青春 · 学霸重生护花逆袭流',
    genreTrack: '校园青春',
    description: '重回高考前夕，弥补青春遗憾，用满级心智横扫考场、智斗校园恶霸并守护白月光。',
    structure: {
      hookFormula: '班主任当众嘲讽吊车尾没救了，重生主角随手解出竞赛压轴题惊呆全班',
      pacingCurve: '月考黑马打脸势利眼(EP1-3) → 提前化解校花家庭危机(EP4-6) → 省级竞赛夺冠+校园暗流(EP7-8) → 毕业晚会高甜告白与未来反转(EP9-10)',
      cliffhangerStyle: '成绩榜单第一名赫然出现主角名字，昔日嘲讽者彻底失态',
      dialogueStyle: '清爽少年感+轻喜剧反差，情感细腻有代入感',
    },
  },
  {
    name: '出海爆款 · 狼人/豪门复仇强冲突流',
    genreTrack: '都市爽剧',
    description: '专为 TikTok / ReelShort 海外短剧节奏设计：每 45 秒一次强冲突，直给情感与极致身份反转。',
    structure: {
      hookFormula: '前3秒直接爆发背叛/驱逐/退婚现场，冲突零铺垫直给观众情绪暴击',
      pacingCurve: '极致受辱被逐(EP1-2) → 神秘顶级盟友/Alpha伸手相助(EP3-5) → 华丽蜕变重返名流晚宴(EP6-8) → 当众揭穿骗局让背叛者身败名裂(EP9-10)',
      cliffhangerStyle: '镜头猛推主角眼神特写或神秘大人物当众单膝行礼截断',
      dialogueStyle: '极简短句、情绪外放直白，极易翻译为英/日/韩等多语种出海',
    },
  },
]

function seedBuiltinScriptTemplates(sqlite: Database.Database) {
  const existing = sqlite.prepare(`SELECT name FROM script_templates WHERE user_id IS NULL`).all() as { name: string }[]
  const existingNames = new Set(existing.map(r => r.name))
  const insert = sqlite.prepare(`
    INSERT INTO script_templates (user_id, name, genre_track, description, structure_json, source_excerpt, created_at, updated_at)
    VALUES (NULL, ?, ?, ?, ?, NULL, ?, ?)
  `)
  const ts = new Date().toISOString()
  for (const tpl of BUILTIN_SCRIPT_TEMPLATES) {
    if (existingNames.has(tpl.name)) continue
    insert.run(tpl.name, tpl.genreTrack, tpl.description, JSON.stringify(tpl.structure), ts, ts)
  }
}
