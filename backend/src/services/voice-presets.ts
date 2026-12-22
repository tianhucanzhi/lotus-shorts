/**
 * 角色参考音色库（16 套短剧高频人设干声样本）+ 智能人设匹配 + FFmpeg 分镜视频抽干声
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import ffmpeg from 'fluent-ffmpeg'
import ffmpegStatic from 'ffmpeg-static'
import { DATA_ROOT } from '../utils/paths.js'

if (typeof ffmpegStatic === 'string' && ffmpegStatic) {
  ffmpeg.setFfmpegPath(ffmpegStatic)
}

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const BUNDLED_VOICES_DIR = path.resolve(__dirname, '../../assets/voices')
const STATIC_VOICES_DIR = path.join(DATA_ROOT, 'static', 'voices')
const EXTRACTED_VOICES_DIR = path.join(DATA_ROOT, 'static', 'uploads')

export interface VoicePreset {
  id: string
  name: string
  gender: 'male' | 'female'
  tags: string[]
  voiceStyle: string
  sampleText: string
  audioUrl: string
}

export const VOICE_PRESETS: VoicePreset[] = [
  {
    id: 'male-ceo',
    name: '低沉霸总',
    gender: 'male',
    tags: ['霸总', '总裁', '豪门', '隐世大佬', '掌权'],
    voiceStyle: '低沉磁性成年男声，冷静克制、语速沉稳有压迫感',
    sampleText: '规矩是我定的。从今天起，这盘棋怎么走，由我说了算。',
    audioUrl: '/static/voices/male-ceo.mp3',
  },
  {
    id: 'male-general',
    name: '铁血战神',
    gender: 'male',
    tags: ['战神', '将军', '特种兵', '统帅', '硬汉', '穿越大男主'],
    voiceStyle: '浑厚铿锵成年男声，威严果决、字字千钧',
    sampleText: '全军听令，寸土不让！犯我河山者，今日必叫他有来无回。',
    audioUrl: '/static/voices/male-general.mp3',
  },
  {
    id: 'male-youth',
    name: '清朗少年',
    gender: 'male',
    tags: ['少年', '青年', '校园', '热血', '逆袭男主'],
    voiceStyle: '清朗阳光青年男声，充满朝气与锋芒',
    sampleText: '别小看我，三年前你们欠我的，今天我会一点一点亲手拿回来！',
    audioUrl: '/static/voices/male-youth.mp3',
  },
  {
    id: 'male-scholar',
    name: '温润公子',
    gender: 'male',
    tags: ['公子', '书生', '世子', '古风男主', '深情男二'],
    voiceStyle: '温润儒雅青年男声，语调从容克制、清雅有礼',
    sampleText: '姑娘不必惊慌，此事暗流涌动，不如先听我细细道来。',
    audioUrl: '/static/voices/male-scholar.mp3',
  },
  {
    id: 'male-villain',
    name: '阴鸷反派',
    gender: 'male',
    tags: ['反派', '阴鸷', '权贵', '幕后黑手', '奸臣', '敌特'],
    voiceStyle: '冷峻阴沉成年男声，略带讥讽与危险压迫感',
    sampleText: '呵，凭你也想跟我斗？在这座城里，还没人能从我手里全身而退。',
    audioUrl: '/static/voices/male-villain.mp3',
  },
  {
    id: 'male-elder',
    name: '沧桑老者',
    gender: 'male',
    tags: ['老者', '老爷子', '长老', '父亲', '老臣', '师父'],
    voiceStyle: '沉稳厚重老年男声，语速偏慢、饱经沧桑',
    sampleText: '年轻人，沉住气。风雨欲来，能笑到最后的，从来不是最急的那个人。',
    audioUrl: '/static/voices/male-elder.mp3',
  },
  {
    id: 'male-sidekick',
    name: '市井小弟',
    gender: 'male',
    tags: ['小弟', '跟班', '市井', '搞笑', '伙计', '配角'],
    voiceStyle: '轻快接地气青年男声，语速稍快带市井喜感',
    sampleText: '哎哟哥，您可算来了！刚才那帮人嚣张得不行，差点把咱场子给掀了！',
    audioUrl: '/static/voices/male-sidekick.mp3',
  },
  {
    id: 'male-suspense',
    name: '冷峻侦探',
    gender: 'male',
    tags: ['侦探', '刑侦', '特工', '卧底', '心理医生', '悬疑'],
    voiceStyle: '冷静低沉理性男声，吐字清晰克制、自带悬疑张力',
    sampleText: '门锁是从里面反锁的，时间对不上。真正的问题，藏在昨晚那通电话里。',
    audioUrl: '/static/voices/male-suspense.mp3',
  },
  {
    id: 'female-queen',
    name: '清冷御姐',
    gender: 'female',
    tags: ['御姐', '大女主', '主母', '皇后', '女强人', '清冷'],
    voiceStyle: '清冷利落御姐女声，冷静从容、气场强大',
    sampleText: '收起你那点小心思。在我面前演戏，你还嫩了点。',
    audioUrl: '/static/voices/female-queen.mp3',
  },
  {
    id: 'female-sweet',
    name: '甜美少女',
    gender: 'female',
    tags: ['少女', '甜宠', '校花', '元气', '可爱', '青春'],
    voiceStyle: '清甜灵动少女女声，明亮活泼、充满朝气',
    sampleText: '真的吗？太好了！我就知道你一定会来帮我的，我们快走吧！',
    audioUrl: '/static/voices/female-sweet.mp3',
  },
  {
    id: 'female-lady',
    name: '民国名媛',
    gender: 'female',
    tags: ['民国', '旗袍', '名媛', '大家闺秀', '嫡女', '优雅'],
    voiceStyle: '温润优雅轻熟女声，语调克制含蓄、极具年代韵味',
    sampleText: '霓虹夜色下，真话往往藏在笑意里。先生，这杯酒，你敢喝吗？',
    audioUrl: '/static/voices/female-lady.mp3',
  },
  {
    id: 'female-villain',
    name: '狠辣绿茶',
    gender: 'female',
    tags: ['绿茶', '白莲', '恶毒女配', '小妾', '反派女', '心机'],
    voiceStyle: '娇柔带刺青年女声，表面柔弱、语尾暗藏锋芒',
    sampleText: '姐姐怎么能这么说人家呢？我也是为了你好呀，免得你待会儿下不来台。',
    audioUrl: '/static/voices/female-villain.mp3',
  },
  {
    id: 'female-gentle',
    name: '温柔知性',
    gender: 'female',
    tags: ['温柔', '知性', '白月光', '神医', '贤妻', '治愈'],
    voiceStyle: '温婉柔美成年女声，娓娓道来、治愈有亲和力',
    sampleText: '别怕，不管前面还有多少风浪，这一次，我都陪你一起面对。',
    audioUrl: '/static/voices/female-gentle.mp3',
  },
  {
    id: 'female-fierce',
    name: '泼辣婆母',
    gender: 'female',
    tags: ['婆母', '恶婆婆', '极品亲戚', '大妈', '市井女', '泼辣'],
    voiceStyle: '洪亮泼辣中年女声，烟火气足、情绪外放',
    sampleText: '哎呀妈呀，你还有理了是不是？今天不把这事儿说清楚，谁也别想出门！',
    audioUrl: '/static/voices/female-fierce.mp3',
  },
  {
    id: 'female-kid',
    name: '软萌萌宝',
    gender: 'female',
    tags: ['萌宝', '奶娃', '儿童', '小孩', '童声'],
    voiceStyle: '清脆稚嫩童声，灵气十足、俏皮可爱',
    sampleText: '坏阿姨不要再骗爸爸啦！你的小秘密全都被我偷偷拍下来咯！',
    audioUrl: '/static/voices/female-kid.mp3',
  },
  {
    id: 'female-warrior',
    name: '英气侠女',
    gender: 'female',
    tags: ['侠女', '女将军', '剑修', '特工女', '末世女战神', '飒爽'],
    voiceStyle: '飒爽果断青年女声，英气干脆、不拖泥带水',
    sampleText: '废话少说，拔剑吧！今日这一战，不死不休。',
    audioUrl: '/static/voices/female-warrior.mp3',
  },
  {
    id: 'male-emperor',
    name: '威严帝王',
    gender: 'male',
    tags: ['皇帝', '帝王', '摄政王', '掌教', '古风权谋'],
    voiceStyle: '庄重威严浑厚男声，不怒自威、自带君王气场',
    sampleText: '普天之下，莫非王土。朕给你的，才是你的；朕不给，你不能抢。',
    audioUrl: '/static/voices/male-emperor.mp3',
  },
  {
    id: 'male-swordsman',
    name: '孤傲剑客',
    gender: 'male',
    tags: ['剑修', '剑客', '杀手', '武侠', '仙侠高冷'],
    voiceStyle: '冷冽清越青年男声，惜字如金、锋芒内敛',
    sampleText: '剑已出鞘，不问恩怨，只论生死。退下，或者留下。',
    audioUrl: '/static/voices/male-swordsman.mp3',
  },
  {
    id: 'male-tw-warm',
    name: '温柔暖男',
    gender: 'male',
    tags: ['暖男', '医生', '深情男二', '治愈', '台湾腔'],
    voiceStyle: '温润柔和青年男声，语调轻缓治愈、极具亲和力',
    sampleText: '没关系，就算全世界都误会你，我也会一直站在你这边。',
    audioUrl: '/static/voices/male-tw-warm.mp3',
  },
  {
    id: 'male-hk-boss',
    name: '港风大佬',
    gender: 'male',
    tags: ['港风', '粤语', '商战大佬', '帮主', '复古豪门'],
    voiceStyle: '沉稳港风粤语男声，自带复古江湖与商界霸气',
    sampleText: '呢单生意唔系你讲咗算，喺呢个地头，规矩由我话事。',
    audioUrl: '/static/voices/male-hk-boss.mp3',
  },
  {
    id: 'male-scifi',
    name: '冷静指挥官',
    gender: 'male',
    tags: ['科幻', '机甲', '指挥官', '末世领袖', '战术'],
    voiceStyle: '干练克制成年男声，节奏精准、极具战场指挥感',
    sampleText: '警告，防线第三扇区失守。所有机甲编队立刻切换战斗模式！',
    audioUrl: '/static/voices/male-scifi.mp3',
  },
  {
    id: 'male-playboy',
    name: '纨绔少爷',
    gender: 'male',
    tags: ['纨绔', '富二代', '嚣张', '炮灰前夫', '反派少爷'],
    voiceStyle: '轻佻张扬青年男声，带玩世不恭与挑衅感',
    sampleText: '哟，这不是大名鼎鼎的废物吗？怎么，今天也敢来这种地方丢人现眼？',
    audioUrl: '/static/voices/male-playboy.mp3',
  },
  {
    id: 'male-boy',
    name: '机灵男童',
    gender: 'male',
    tags: ['男童', '小神童', '小少爷', '书童', '萌娃'],
    voiceStyle: '清脆灵动男童声，聪明机灵、朝气十足',
    sampleText: '哼，大人真是笨死了！这道机关明明按三下就能打开呀！',
    audioUrl: '/static/voices/male-boy.mp3',
  },
  {
    id: 'male-narrator',
    name: '悬疑旁白',
    gender: 'male',
    tags: ['旁白', '规则怪谈', '悬疑解说', '历史旁白'],
    voiceStyle: '低沉磁性叙事男声，语速沉稳、擅长营造悬念氛围',
    sampleText: '凌晨三点，电梯停在了不存在的十四层。所有人都不知道，游戏才刚刚开始。',
    audioUrl: '/static/voices/male-narrator.mp3',
  },
  {
    id: 'female-empress',
    name: '霸气太后',
    gender: 'female',
    tags: ['太后', '女帝', '老夫人', '豪门掌权', '宫斗'],
    voiceStyle: '端庄威严成熟女声，不怒自威、压迫感十足',
    sampleText: '哀家执掌后宫三十年，什么风浪没见过？来人，把她给我带下去！',
    audioUrl: '/static/voices/female-empress.mp3',
  },
  {
    id: 'female-tw-sweet',
    name: '甜糯娇妻',
    gender: 'female',
    tags: ['娇妻', '甜宠', '软妹', '撒娇', '台湾腔'],
    voiceStyle: '软糯温柔青年女声，甜美娇俏、撒娇治愈感强',
    sampleText: '你今天怎么这么晚才回来呀？我一直在等你一起吃晚餐呢。',
    audioUrl: '/static/voices/female-tw-sweet.mp3',
  },
  {
    id: 'female-tw-cool',
    name: '知性律师',
    gender: 'female',
    tags: ['律师', '职场精英', '女总监', '主播', '干练'],
    voiceStyle: '清亮干练知性女声，逻辑清晰、专业气场强',
    sampleText: '证据链已经全部锁定，这场官司，你们从一开始就没有胜算。',
    audioUrl: '/static/voices/female-tw-cool.mp3',
  },
  {
    id: 'female-hk-diva',
    name: '港风红颜',
    gender: 'female',
    tags: ['港风', '粤语', '歌女', '女大佬', '复古千金'],
    voiceStyle: '妩媚干练港风粤语女声，复古韵味与气场并存',
    sampleText: '呢杯酒我敬你，不过行出呢道门之后，大家就各行各路。',
    audioUrl: '/static/voices/female-hk-diva.mp3',
  },
  {
    id: 'female-shaanxi',
    name: '泼辣乡邻',
    gender: 'female',
    tags: ['西北方言', '年代剧', '村姑', '悍妻', '喜剧'],
    voiceStyle: '浓郁西北方言女声，直爽接地气、极具年代烟火气',
    sampleText: '你这娃咋这么倔呢？好话不听，非得撞了南墙才晓得回头！',
    audioUrl: '/static/voices/female-shaanxi.mp3',
  },
  {
    id: 'female-dongbei',
    name: '豪爽大姐',
    gender: 'female',
    tags: ['东北方言', '闺蜜', '搞笑大姐', '热心邻居', '年代'],
    voiceStyle: '爽朗豪气东北女声，幽默直率、喜感拉满',
    sampleText: '姐们儿别怕，有啥事儿咱直接上，谁敢欺负你我第一个不答应！',
    audioUrl: '/static/voices/female-dongbei.mp3',
  },
  {
    id: 'female-fairy',
    name: '仙气灵女',
    gender: 'female',
    tags: ['仙侠', '圣女', '狐妖', '精灵', '空灵'],
    voiceStyle: '空灵清澈空谷女声，轻柔飘逸、不食人间烟火',
    sampleText: '尘缘未了，何必执着于前世因果？随我回仙山去吧。',
    audioUrl: '/static/voices/female-fairy.mp3',
  },
  {
    id: 'female-ai-sys',
    name: '冰冷系统音',
    gender: 'female',
    tags: ['系统', 'AI助手', '金手指', '科幻播报', '机械感'],
    voiceStyle: '精准克制电子感女声，无多余情绪、适合系统与科幻播报',
    sampleText: '叮！检测到宿主生命体征危急，SSS级禁忌系统已强制绑定激活。',
    audioUrl: '/static/voices/female-ai-sys.mp3',
  },
]

const PRESET_BY_ID = new Map(VOICE_PRESETS.map(p => [p.id, p]))

export function getVoicePresetById(id: string): VoicePreset | undefined {
  return PRESET_BY_ID.get(id)
}

/** 启动时确保内置音色干声已落盘到 DATA_ROOT/static/voices/（幂等） */
export function ensureBuiltinVoiceAssets(): void {
  if (!fs.existsSync(BUNDLED_VOICES_DIR)) return
  fs.mkdirSync(STATIC_VOICES_DIR, { recursive: true })
  for (const preset of VOICE_PRESETS) {
    const src = path.join(BUNDLED_VOICES_DIR, `${preset.id}.mp3`)
    const dst = path.join(STATIC_VOICES_DIR, `${preset.id}.mp3`)
    if (fs.existsSync(src) && !fs.existsSync(dst)) {
      try { fs.copyFileSync(src, dst) } catch { /* ignore */ }
    }
  }
}

/** 根据角色名称、定位、性格、外貌智能匹配最贴合的内置音色（尽量避免同剧重复） */
export function matchVoicePresetForCharacter(
  char: { name?: string | null; role?: string | null; description?: string | null; appearance?: string | null; personality?: string | null; styling?: string | null },
  usedPresetIds: Set<string> = new Set(),
): VoicePreset {
  const text = [char.name, char.role, char.description, char.appearance, char.personality, char.styling]
    .filter(Boolean)
    .join(' ')

  const isKid = /萌宝|奶娃|小孩|男童|女童|幼童|儿童|几岁|小朋友|宝宝|书童|小少爷/.test(text)
  if (isKid) {
    return /男童|小少爷|书童|男孩|儿子/.test(text) ? PRESET_BY_ID.get('male-boy')! : PRESET_BY_ID.get('female-kid')!
  }
  if (/系统|ai助手|机械音|播报/.test(text.toLowerCase())) return PRESET_BY_ID.get('female-ai-sys')!
  if (/旁白|解说/.test(text)) return PRESET_BY_ID.get('male-narrator')!

  const femaleSignals = (text.match(/女主|女性|女孩|少女|小姐|姑娘|夫人|太太|主母|皇后|贵妃|王妃|公主|女配|绿茶|白莲|小妾|丫鬟|旗袍|长裙|长发|红唇|娇|婉|姐|妹|妈|母|婆|姑|娘|嫂|女将|侠女|女老板|千金|名媛|御姐/g) || []).length
  const maleSignals = (text.match(/男主|男性|男孩|少年|先生|公子|少爷|总裁|霸总|将军|战神|统帅|皇帝|皇子|世子|王爷|宰相|特种兵|兵王|大叔|老者|老爷|长老|师父|反派男|男二|西装|胡须|寸头|兄|弟|哥|父|爸|叔|爷|伯|汉子|小弟|跟班|掌柜/g) || []).length
  const gender: 'male' | 'female' = femaleSignals > maleSignals ? 'female' : 'male'

  const rules: Array<[RegExp, string]> = gender === 'female'
    ? [
        [/太后|女帝|老夫人|老太君/, 'female-empress'],
        [/圣女|仙子|狐妖|精灵|神女|空灵/, 'female-fairy'],
        [/婆母|婆婆|大妈|泼辣|尖酸|悍妇|恶妇|中年妇/, 'female-fierce'],
        [/绿茶|白莲|小妾|恶毒|心机|毒辣|反派|妒忌|挑拨/, 'female-villain'],
        [/律师|总监|女主播|职场精英|干练/, 'female-tw-cool'],
        [/侠女|女将|剑修|飒爽|女战神|特工|杀手|冷酷打斗|军装/, 'female-warrior'],
        [/旗袍|民国|名媛|大家闺秀|舞厅|优雅|典雅/, 'female-lady'],
        [/御姐|主母|皇后|掌家|女王|女强人|清冷|冷艳|果断|霸气/, 'female-queen'],
        [/娇妻|软妹|撒娇|甜糯/, 'female-tw-sweet'],
        [/甜美|少女|校花|可爱|元气|活泼|单纯|天真|学生/, 'female-sweet'],
        [/闺蜜|东北|豪爽|热心大姐/, 'female-dongbei'],
        [/温柔|知性|贤妻|白月光|神医|善良|温婉|治愈/, 'female-gentle'],
      ]
    : [
        [/皇帝|帝王|摄政王|陛下|掌教|圣上/, 'male-emperor'],
        [/剑客|剑修|杀手|浪客|孤傲/, 'male-swordsman'],
        [/机甲|指挥官|舰长|科幻|战术/, 'male-scifi'],
        [/纨绔|富二代|炮灰前夫|花花公子/, 'male-playboy'],
        [/老者|老爷|长老|老臣|白发|花甲|年迈|沧桑|师父|祖父|爷爷|老掌门/, 'male-elder'],
        [/反派|阴鸷|奸臣|阴险|狠毒|毒辣|敌特|叛徒|恶霸|嚣张|幕后/, 'male-villain'],
        [/小弟|跟班|伙计|市井|滑头|搞笑|狗腿|跑腿/, 'male-sidekick'],
        [/战神|将军|统帅|特种兵|兵王|铁血|硬汉|军官|校尉|将领|铠甲/, 'male-general'],
        [/侦探|刑侦|卧底|特工|心理医生|法医|悬疑|冷静分析/, 'male-suspense'],
        [/公子|书生|世子|儒雅|文人|谦谦|温润|才子|长衫/, 'male-scholar'],
        [/暖男|深情男二|医生|治愈/, 'male-tw-warm'],
        [/少年|青年|校园|学生|学霸|热血|年轻|二十出头/, 'male-youth'],
        [/霸总|总裁|掌权|豪门|财阀|隐世大佬|冷峻|深沉/, 'male-ceo'],
      ]

  for (const [re, id] of rules) {
    if (re.test(text)) {
      const hit = PRESET_BY_ID.get(id)
      if (hit) return hit
    }
  }

  // 未命中具体规则时，从同性别池里优先挑一个本剧尚未使用的音色
  const pool = VOICE_PRESETS.filter(p => p.gender === gender)
  const unused = pool.find(p => !usedPresetIds.has(p.id))
  return unused || pool[0]
}

/** 将视频本地路径或 /static/... 或远程 URL 解析为 ffmpeg 可读输入 */
function resolveVideoInputForFfmpeg(videoUrl: string): string {
  const raw = String(videoUrl || '').trim()
  if (!raw) throw new Error('分镜暂无已生成的视频')
  if (/^https?:\/\//i.test(raw)) return raw
  const rel = raw.replace(/^\/+/, '')
  const candidate = path.join(DATA_ROOT, rel)
  if (fs.existsSync(candidate)) return candidate
  if (fs.existsSync(raw)) return raw
  throw new Error('未找到分镜视频文件')
}

/**
 * 使用 FFmpeg 从已生成的分镜视频中截取一段干净音频（默认完整提取最多 15s，支持自定义起止秒数），
 * 保存为角色参考音色干声 MP3，返回 /static/uploads/... 路径
 */
export async function extractVoiceFromVideo(
  videoUrl: string,
  opts?: { startSec?: number; durationSec?: number },
): Promise<string> {
  const input = resolveVideoInputForFfmpeg(videoUrl)
  fs.mkdirSync(EXTRACTED_VOICES_DIR, { recursive: true })
  const filename = `voice-extract-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}.mp3`
  const outPath = path.join(EXTRACTED_VOICES_DIR, filename)
  const startSec = Math.max(0, Number(opts?.startSec) || 0)
  const durationSec = Math.min(20, Math.max(1, Number(opts?.durationSec) || 15))

  await new Promise<void>((resolve, reject) => {
    const cmd = ffmpeg(input)
      .noVideo()
      .audioCodec('libmp3lame')
      .audioBitrate('128k')
      .audioChannels(1)
      .audioFrequency(24000)
      .duration(durationSec)
    if (startSec > 0) cmd.setStartTime(startSec)
    cmd
      .output(outPath)
      .on('end', () => resolve())
      .on('error', (err) => reject(new Error(`提取分镜音频失败：${err?.message || '视频可能不含音轨'}`)))
      .run()
  })

  if (!fs.existsSync(outPath) || fs.statSync(outPath).size < 512) {
    try { fs.unlinkSync(outPath) } catch { /* ignore */ }
    throw new Error('该分镜视频不含有效人声音轨，无法提取音色')
  }

  return `/static/uploads/${filename}`
}
