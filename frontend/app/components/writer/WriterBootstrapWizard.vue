<template>
  <div class="wizard-shell">
    <div class="wizard-hero">
      <div class="wizard-badge">
        <Sparkles :size="13" />
        <span>AI 编剧室 · 0 → 1 短剧立项引擎</span>
      </div>
      <h2 class="wizard-title">从一句话灵感或小说原著，打造爆款短剧</h2>
      <p class="wizard-sub">自动构建「故事圣经 + 分集节拍板 + 情绪曲线」，并与项目素材库及 AI 分镜流水线无缝衔接</p>
    </div>

    <!-- 四种创作起稿模式 -->
    <div class="mode-grid">
      <button
        v-for="m in modes"
        :key="m.id"
        type="button"
        :class="['mode-card', { active: form.sourceMode === m.id }]"
        @click="form.sourceMode = m.id"
      >
        <div class="mode-icon">
          <component :is="m.icon" :size="18" />
        </div>
        <div class="mode-body">
          <div class="mode-name">{{ m.name }}</div>
          <div class="mode-desc">{{ m.desc }}</div>
        </div>
      </button>
    </div>

    <!-- 主表单卡片 -->
    <div class="wizard-card">
      <!-- 赛道标签 -->
      <div class="field-block">
        <div class="field-head">
          <label class="field-label">短剧赛道</label>
          <button type="button" class="tpl-pick-btn" @click="$emit('open-templates')">
            <BookOpen :size="13" />
            <span>{{ selectedTemplateName ? `已选模板：${selectedTemplateName}` : '选用爆款拉片模板' }}</span>
          </button>
        </div>
        <div class="track-chips">
          <button
            v-for="tr in tracks"
            :key="tr"
            type="button"
            :class="['track-chip', { active: form.genreTrack === tr && !customTrackEditing }]"
            @click="selectBuiltinTrack(tr)"
          >{{ tr }}</button>
          <button
            v-if="customTrackValue && !customTrackEditing"
            type="button"
            :class="['track-chip is-custom', { active: form.genreTrack === customTrackValue }]"
            title="点击重新编辑自定义赛道"
            @click="openCustomTrack"
          ># {{ customTrackValue }}</button>
          <div v-if="customTrackEditing" class="custom-track-inline">
            <input
              ref="customTrackInputEl"
              v-model="customTrackDraft"
              type="text"
              maxlength="16"
              class="custom-track-input"
              placeholder="输入自定义赛道..."
              @keydown.enter.prevent="confirmCustomTrack"
              @keydown.esc="cancelCustomTrack"
            />
            <button type="button" class="custom-track-ok" @click="confirmCustomTrack">确定</button>
          </div>
          <button
            v-else
            type="button"
            class="track-chip is-add"
            @click="openCustomTrack"
          >+ 自定义</button>
        </div>
      </div>

      <!-- 核心参数行 -->
      <div class="params-row">
        <div class="param-item">
          <label class="field-label">规划总集数</label>
          <div class="stepper-chips">
            <button
              v-for="n in [6, 10, 20, 30, 60]"
              :key="n"
              type="button"
              :class="['mini-chip', { active: form.episodeCount === n }]"
              @click="setEpisodeCount(n)"
            >{{ n }} 集</button>
            <div class="custom-num-wrap">
              <input
                v-model.number="form.episodeCount"
                type="number"
                min="1"
                max="120"
                class="custom-num-input"
                placeholder="自定义"
                @change="setEpisodeCount(form.episodeCount)"
              />
              <span>集</span>
            </div>
          </div>
        </div>
        <div class="param-item">
          <label class="field-label">单集目标时长</label>
          <div class="stepper-chips">
            <button
              v-for="d in [60, 90, 120]"
              :key="d"
              type="button"
              :class="['mini-chip', { active: form.episodeDuration === d }]"
              @click="setEpisodeDuration(d)"
            >{{ d }} 秒</button>
            <div class="custom-num-wrap">
              <input
                v-model.number="form.episodeDuration"
                type="number"
                min="15"
                max="300"
                class="custom-num-input"
                placeholder="自定义"
                @change="setEpisodeDuration(form.episodeDuration)"
              />
              <span>秒</span>
            </div>
          </div>
        </div>
        <div class="param-item">
          <label class="field-label">付费卡点集</label>
          <div class="paywall-input-wrap">
            <span>第</span>
            <input
              v-model.number="form.paywallEpisode"
              type="number"
              min="1"
              :max="form.episodeCount"
              class="paywall-input"
            />
            <span>集爆发</span>
          </div>
        </div>
      </div>

      <!-- 灵感 / 小说 / 参考文本输入 -->
      <div v-if="form.sourceMode !== 'blank'" class="field-block">
        <div class="field-head">
          <label class="field-label">{{ sourceInputLabel }}</label>
          <div class="field-tools">
            <label v-if="form.sourceMode === 'novel' || form.sourceMode === 'reference'" class="upload-txt-btn">
              <Upload :size="12" />
              <span>导入 TXT/MD</span>
              <input type="file" accept=".txt,.md,.text" hidden @change="onImportFile" />
            </label>
            <button
              v-if="form.sourceMode === 'idea'"
              type="button"
              class="ai-idea-btn"
              :disabled="suggestingIdeas || loading"
              @click="suggestIdeasNow"
            >
              <Loader2 v-if="suggestingIdeas" :size="12" class="spin" />
              <Sparkles v-else :size="12" />
              <span>{{ suggestingIdeas ? `AI 构思中 ${ideaElapsed}s...` : (ideaSuggestions.length ? '换一批灵感' : 'AI 帮写灵感') }}</span>
            </button>
            <button v-if="form.sourceMode === 'idea'" type="button" class="sample-btn" @click="fillSampleIdea">
              <Wand2 :size="12" />
              <span>填入爆款示例</span>
            </button>
          </div>
        </div>

        <!-- AI 结合剧名和简介生成的 4 套故事灵感方案 -->
        <div v-if="form.sourceMode === 'idea' && ideaSuggestions.length" class="idea-suggest-box">
          <div class="isb-head">
            <span>结合《{{ dramaTitle }}》生成的 {{ ideaSuggestions.length }} 套创作方向 · 点击任意方案即可选用</span>
            <button type="button" class="isb-close" title="收起" @click="ideaSuggestions = []">×</button>
          </div>
          <div class="isb-grid">
            <button
              v-for="(item, idx) in ideaSuggestions"
              :key="idx"
              type="button"
              :class="['isb-card', { selected: form.sourceText === item.idea }]"
              @click="pickIdea(item)"
            >
              <div class="isb-card-top">
                <span class="isb-angle">{{ item.angle }}</span>
                <strong class="isb-title">{{ item.hookTitle }}</strong>
              </div>
              <p class="isb-idea">{{ item.idea }}</p>
            </button>
          </div>
        </div>

        <textarea
          v-model="form.sourceText"
          class="source-textarea"
          :rows="form.sourceMode === 'idea' ? 4 : 7"
          :placeholder="sourcePlaceholder"
        />
        <div class="textarea-foot">
          <span>{{ form.sourceText.length }} 字</span>
          <span v-if="selectedTemplateName" class="tpl-hint">将按「{{ selectedTemplateName }}」节奏公式构建全剧结构</span>
        </div>
      </div>

      <!-- 受众补充 -->
      <div class="field-block">
        <label class="field-label">目标受众与情绪基调（可选）</label>
        <input
          v-model="form.targetAudience"
          type="text"
          class="text-input"
          placeholder="例如：20-40岁下沉市场女频，节奏极快、每集至少2次情绪反转、台词接地气"
        />
      </div>

      <!-- 底部提交 -->
      <div class="wizard-actions">
        <label class="auto-beats-check">
          <input v-model="autoGenerateBeats" type="checkbox" />
          <span>生成故事圣经后，自动生成前 {{ Math.min(10, form.episodeCount) }} 集节拍板</span>
        </label>
        <div class="wizard-btns">
          <button
            v-if="form.sourceMode === 'blank'"
            type="button"
            class="btn btn-primary btn-lg"
            :disabled="loading"
            @click="submitBlank"
          >
            <FilePlus2 :size="15" />
            <span>直接进入空白编剧室</span>
          </button>
          <button
            v-else
            type="button"
            class="btn btn-primary btn-lg"
            :disabled="loading"
            @click="submitAI"
          >
            <Loader2 v-if="loading" :size="15" class="spin" />
            <Sparkles v-else :size="15" />
            <span>{{ loading ? loadingText : 'AI 一键立项并生成故事圣经' }}</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import {
  BookOpen,
  FilePlus2,
  FileText,
  Flame,
  Lightbulb,
  Loader2,
  Sparkles,
  Upload,
  Wand2,
} from 'lucide-vue-next'

import { toast } from 'vue-sonner'
import { writerAPI } from '~/composables/useApi'
import { toastError } from '~/composables/useToast'

const props = defineProps<{
  dramaId: number
  dramaTitle: string
  dramaStyle?: string
  dramaDescription?: string
  model?: string
  configId?: number
  loading?: boolean
  loadingText?: string
  selectedTemplateName?: string
  selectedTemplateContent?: string
}>()

const emit = defineEmits<{
  (e: 'submit', payload: any): void
  (e: 'create-blank', payload: any): void
  (e: 'open-templates'): void
}>()

const modes = [
  { id: 'idea', name: '一句话灵感', desc: '输入脑洞或梗概，AI 扩写整剧圣经与分集', icon: Lightbulb },
  { id: 'novel', name: '小说长文拆集', desc: '导入原著小说，自动提炼主线并按短剧节奏拆集', icon: FileText },
  { id: 'reference', name: '爆款拉片仿写', desc: '贴入爆款参考，抽离叙事结构做原创换壳改编', icon: Flame },
  { id: 'blank', name: '空白编剧模式', desc: '专业编剧自主搭建设定与大纲，AI 随时待命', icon: FilePlus2 },
]

const tracks = [
  '重生逆袭', '霸总甜宠', '都市爽剧', '古风权谋',
  '民国谍战', '穿越大男主', '仙侠玄幻', '宫斗宅斗',
  '都市悬疑', '末世求生', '科幻机甲', 'AI漫剧',
  '年代家庭', '校园青春', '战神归来', '职场商战', '萌宝神医',
]

const customTrackValue = ref('')
const customTrackDraft = ref('')
const customTrackEditing = ref(false)
const customTrackInputEl = ref<HTMLInputElement | null>(null)

function selectBuiltinTrack(tr: string) {
  customTrackEditing.value = false
  form.genreTrack = tr
}

async function openCustomTrack() {
  customTrackDraft.value = customTrackValue.value
  customTrackEditing.value = true
  await nextTick()
  customTrackInputEl.value?.focus()
}

function confirmCustomTrack() {
  const val = customTrackDraft.value.trim()
  if (val) {
    customTrackValue.value = val
    form.genreTrack = val
  }
  customTrackEditing.value = false
}

function cancelCustomTrack() {
  customTrackEditing.value = false
}

function inferInitialTrack(title = '', desc = '', style = ''): string {
  const text = `${title} ${desc}`.toLowerCase()
  const rules: Array<[RegExp, string]> = [
    [/机甲|星际|赛博|太空|科幻|飞船|芯片|ai觉醒|未来都市/, '科幻机甲'],
    [/末世|丧尸|极寒|囤货|废土|求生|灾变|安全屋/, '末世求生'],
    [/修仙|仙侠|宗门|剑道|灵根|魔尊|飞升|玄幻|秘境|修真|丹药/, '仙侠玄幻'],
    [/宫斗|宅斗|后宫|庶女|嫡女|主母|王妃|皇后|贵妃|休书|侯府|替嫁/, '宫斗宅斗'],
    [/穿越|入宋|大明|大唐|大秦|北宋|南宋|三国|乱世|铁军|热武器/, '穿越大男主'],
    [/民国|谍战|谍影|旗袍|租界|上海滩|特工|密令|卧底|军统|督军|少帅|电报/, '民国谍战'],
    [/朝堂|权谋|皇帝|皇子|世子|宰相|锦衣卫|古风|武侠|江湖/, '古风权谋'],
    [/悬疑|凶手|密室|循环|失踪|诡异|规则怪谈|刑侦|探案|心理医生|谋杀|倒计时/, '都市悬疑'],
    [/战神|统帅|龙王|军神|兵王|退伍|铁血|镇国/, '战神归来'],
    [/萌宝|奶娃|神医|天才宝宝|双胞胎|带球跑/, '萌宝神医'],
    [/霸总|闪婚|先婚后爱|甜宠|总裁|豪门|契约婚|白月光|追妻|千金/, '霸总甜宠'],
    [/年代|八零|九零|80年代|90年代|下岗|知青|改革开放|供销社|裁缝|婆媳|大院/, '年代家庭'],
    [/校园|高考|学霸|校花|青春|同桌|班主任|高中|大学/, '校园青春'],
    [/职场|商战|实习生|裁员|资本|并购|收购|总监|创业|董事会/, '职场商战'],
    [/异能|觉醒|系统|漫剧|兽潮|副本|转职/, 'AI漫剧'],
    [/重生|逆袭|复仇|打脸|退婚|赘婿|隐世|鉴宝/, '重生逆袭'],
  ]
  for (const [re, track] of rules) {
    if (re.test(text)) return track
  }
  const styleMap: Record<string, string> = {
    'scifi-cyber': '科幻机甲',
    'suspense-noir': '都市悬疑',
    noir: '都市悬疑',
    'live-niandai': '年代家庭',
    'live-guzhuang': '古风权谋',
    '3d': '仙侠玄幻',
    guofeng: '仙侠玄幻',
    webtoon: '霸总甜宠',
    anime: 'AI漫剧',
    '3d-modern': '都市爽剧',
    'live-xiandai': '都市爽剧',
    ghibli: '校园青春',
    watercolor: '校园青春',
    comic: '都市爽剧',
  }
  return styleMap[style] || '重生逆袭'
}

const form = reactive({
  sourceMode: 'idea',
  genreTrack: inferInitialTrack(props.dramaTitle, props.dramaDescription, props.dramaStyle),
  episodeCount: 60,
  episodeDuration: 90,
  paywallEpisode: 10,
  sourceText: props.dramaDescription?.trim() || '',
  targetAudience: '',
})

const route = useRoute()
onMounted(() => {
  if (route.query.mode === 'novel') {
    form.sourceMode = 'novel'
  }
  try {
    const key = `lotus:writer_import:${props.dramaId}`
    const imported = sessionStorage.getItem(key)
    if (imported) {
      form.sourceMode = 'novel'
      form.sourceText = imported.slice(0, 50000)
      sessionStorage.removeItem(key)
      toast.info('已自动带入长文本，请确认参数后一键拆分为多集')
    }
  } catch { /* ignore */ }
})

const autoGenerateBeats = ref(true)
const suggestingIdeas = ref(false)
const ideaElapsed = ref(0)
const ideaSuggestions = ref<Array<{ angle: string; hookTitle: string; idea: string }>>([])

async function suggestIdeasNow() {
  suggestingIdeas.value = true
  ideaElapsed.value = 0
  const timer = setInterval(() => { ideaElapsed.value += 1 }, 1000)
  try {
    const excludeAngles = ideaSuggestions.value.map(x => `${x.angle}:${x.hookTitle}`)
    const res = await writerAPI.suggestIdeas(props.dramaId, {
      genreTrack: form.genreTrack,
      hint: form.sourceText.trim() || undefined,
      excludeAngles,
      count: 3,
      model: props.model,
      configId: props.configId,
    })
    ideaSuggestions.value = res?.items || []
    if (!ideaSuggestions.value.length) toast.warning('未生成候选方案，请重试')
  } catch (err) {
    toastError(err)
  } finally {
    clearInterval(timer)
    suggestingIdeas.value = false
  }
}

function pickIdea(item: { angle: string; hookTitle: string; idea: string }) {
  form.sourceText = item.idea
  toast.success(`已选用方案「${item.angle}」`)
}

const sourceInputLabel = computed(() => {
  if (form.sourceMode === 'novel') return '粘贴或导入小说 / 长文本'
  if (form.sourceMode === 'reference') return '粘贴爆款参考剧本或拉片文本'
  return '输入你的故事灵感 / 核心梗概'
})

const trackPlaceholders: Record<string, string> = {
  重生逆袭: '描述你的核心设定、主角身份反差、开篇危机与爽点目标（例如：穿越/重生回关键节点，凭先知或底牌破局反杀，一步步改写命运）...',
  霸总甜宠: '描述男女主身份反差、相遇契机、核心误会与情感拉扯方向（例如：先婚后爱/契约关系，在高甜互动与护短打脸中逐渐动心）...',
  都市爽剧: '描述主角隐藏身份、开篇遭遇的轻视与打压、以及逐层亮出底牌反击的节奏主线...',
  古风权谋: '描述时代背景、主角身世处境、开篇死局/阴谋与借力打力的破局主线（例如：替嫁/庶女/寒门入局，步步为营反杀权贵）...',
  民国谍战: '描述乱世租界/孤城背景、主角隐藏的双重身份、开篇情报危机或潜伏任务，以及真假难辨的智斗反转主线...',
  都市悬疑: '描述离奇开局事件、核心规则或时间倒计时、关键线索与层层反转的真相方向...',
  AI漫剧: '描述异界/末世/科幻世界观、主角觉醒的核心能力、高燃视觉奇观与升级打怪主线...',
  年代家庭: '描述时代年代背景、核心家庭矛盾或时代机遇、主角靠智慧与韧性逆转人生的主线...',
}

const trackSamples: Record<string, string> = {
  重生逆袭: '特种兵教官意外携带一整套现代战术装备穿越到北宋末年靖康前夜，开局便撞见金兵斥候屠村。面对冷兵器时代的绝境，他凭热武器与现代战术雷霆反杀，收拢流民、打造铁军，在乱世之中逆天改命、护我河山……',
  霸总甜宠: '设计师苏念在婚礼前夕撞破未婚夫与闺蜜背叛，情急之下与陌生高冷男子闪婚领证。她以为对方只是普通投行职员，却不知他正是掌控全城商业版图的财团掌门人，每次她陷入危机，他都在暗中不动声色为她撑腰……',
  都市爽剧: '隐退多年的顶级鉴宝宗师在古玩街当小店员，却被势利亲戚和行业新贵当众羞辱是穷酸骗子。直到拍卖会压轴国宝真伪难辨、满场大佬束手无策时，他随手点破百年机关，全场瞬间起立躬身……',
  古风权谋: '侯府庶女沈清辞大婚当夜被嫡姐设计陷害，险些沉塘。她冷静设局反将一军，借入主东宫之机暗查十年前生母冤案，在波谲云诡的后宅与朝堂博弈中步步为营，掀翻幕后黑手……',
  民国谍战: '1937年孤岛上海，表面风光旖旎的旗袍店女老板实为代号“青鸾”的地下情报员。一份藏于刺绣纹样中的绝密密令意外引来敌特与军统双重追杀，她必须在霓虹舞厅与暗巷枪火间步步周旋、揪出内鬼、送出救命情报……',
  都市悬疑: '凌晨三点，心理医生陈默接到一通来自“三天后的自己”的求救电话，电话里警告他绝对不要给明天第一位病人开门。次日诊室门铃响起，门外站着的竟是昨晚新闻里已经失踪的女孩……',
  AI漫剧: '灵气复苏百年后，所有人觉醒机甲与异能，唯独少年陆燃被测出零天赋沦为笑柄。兽潮攻城绝境之际，他体内沉睡的太古星核轰然觉醒，一念召唤弑神机甲，以凡躯撕裂苍穹……',
  年代家庭: '1986年冬，国营纺织厂改制前夜，下岗女工林秀芳被婆家嫌弃扫地出门。她咬牙盘下街角废弃裁缝铺，凭一手绝活与超前眼光抓住改革开放浪潮，从摆地摊一步步做成全省知名服装品牌……',
}

const sourcePlaceholder = computed(() => {
  if (form.sourceMode === 'novel') return '粘贴小说章节或大纲（支持长文本），AI 将自动去除水戏，提炼核心冲突并按短剧节奏规划分集...'
  if (form.sourceMode === 'reference') return '粘贴一段你想对标的爆款短剧剧本或故事结构，AI 将保留爽点节奏并为你原创全新人设与剧情...'
  return trackPlaceholders[form.genreTrack] || '输入你的核心脑洞、主角设定、开篇危机与故事走向，AI 将为你构建完整故事圣经与分集节拍...'
})

function fillSampleIdea() {
  form.sourceText = trackSamples[form.genreTrack] || trackSamples.重生逆袭
}

function onImportFile(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = () => {
    form.sourceText = String(reader.result || '').slice(0, 50000)
  }
  reader.readAsText(file, 'utf-8')
  input.value = ''
}

function setEpisodeCount(n: number) {
  const v = Math.min(120, Math.max(1, Math.round(Number(n) || 60)))
  form.episodeCount = v
  if (form.paywallEpisode > v) form.paywallEpisode = Math.min(10, v)
}

function setEpisodeDuration(d: number) {
  form.episodeDuration = Math.min(300, Math.max(15, Math.round(Number(d) || 90)))
}

function submitAI() {
  emit('submit', {
    ...form,
    structureTemplate: props.selectedTemplateContent || '',
    autoGenerateBeats: autoGenerateBeats.value,
  })
}

function submitBlank() {
  emit('create-blank', {
    ...form,
    structureTemplate: props.selectedTemplateContent || '',
  })
}
</script>

<style scoped>
.wizard-shell {
  width: 100%;
  max-width: 1240px;
  margin: 0 auto;
  padding: 14px 4px 36px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.wizard-hero {
  text-align: center;
  padding: 6px 0 2px;
}
.wizard-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 12px;
  border-radius: 999px;
  background: var(--accent-bg);
  color: var(--accent-text);
  font-size: 11.5px;
  font-weight: 700;
  margin-bottom: 10px;
}
.wizard-title {
  margin: 0 0 6px;
  font-size: 22px;
  font-weight: 800;
  color: var(--text-0);
  letter-spacing: -0.02em;
}
.wizard-sub {
  margin: 0;
  font-size: 13px;
  color: var(--text-3);
}

.mode-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}
.mode-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  padding: 14px;
  border-radius: var(--radius-lg);
  border: 1px solid var(--border);
  background: var(--surface-raised);
  text-align: left;
  cursor: pointer;
  transition: all 0.18s ease;
}
.mode-card:hover {
  border-color: var(--border-hover, var(--accent));
  transform: translateY(-1px);
}
.mode-card.active {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent-bg) 42%, var(--surface-raised));
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 22%, transparent);
}
.mode-icon {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg-2, var(--bg-hover));
  color: var(--text-1);
}
.mode-card.active .mode-icon {
  background: var(--accent);
  color: #fff;
}
.mode-name {
  font-size: 13.5px;
  font-weight: 700;
  color: var(--text-0);
}
.mode-desc {
  font-size: 11.5px;
  color: var(--text-3);
  line-height: 1.45;
  margin-top: 2px;
}

.wizard-card {
  background: var(--surface-raised);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 20px 22px;
  box-shadow: var(--shadow-card);
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.field-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.field-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.field-label {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--text-1);
}
.field-tools {
  display: flex;
  align-items: center;
  gap: 8px;
}
.tpl-pick-btn,
.sample-btn,
.upload-txt-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--bg-input, var(--bg-2));
  color: var(--text-1);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
}
.tpl-pick-btn:hover,
.sample-btn:hover,
.upload-txt-btn:hover {
  border-color: var(--accent);
  color: var(--accent-text);
}
.ai-idea-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 11px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--border));
  background: var(--accent-bg);
  color: var(--accent-text);
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
}
.ai-idea-btn:hover:not(:disabled) {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}
.ai-idea-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.idea-suggest-box {
  padding: 10px 12px;
  border-radius: var(--radius);
  border: 1px solid color-mix(in srgb, var(--accent) 32%, var(--border));
  background: var(--bg-subtle, var(--bg-1));
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.isb-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11.5px;
  color: var(--text-2);
  font-weight: 600;
}
.isb-close {
  border: none;
  background: transparent;
  color: var(--text-3);
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
  padding: 0 4px;
}
.isb-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.isb-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: var(--surface-raised);
  text-align: left;
  cursor: pointer;
  transition: all 0.15s ease;
}
.isb-card:hover {
  border-color: var(--accent);
  transform: translateY(-1px);
}
.isb-card.selected {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent-bg) 42%, var(--surface-raised));
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 20%, transparent);
}
.isb-card-top {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.isb-angle {
  flex-shrink: 0;
  font-size: 10.5px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--accent-bg);
  color: var(--accent-text);
}
.isb-title {
  font-size: 12.5px;
  color: var(--text-0);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.isb-idea {
  margin: 0;
  font-size: 11.5px;
  color: var(--text-2);
  line-height: 1.55;
}

.track-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.track-chip,
.mini-chip {
  height: 28px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--bg-input, var(--bg-2));
  color: var(--text-2);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
}
.track-chip.active,
.mini-chip.active {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}
.track-chip.is-add {
  border-style: dashed;
  color: var(--accent-text);
  background: transparent;
}
.track-chip.is-add:hover {
  border-color: var(--accent);
  background: var(--accent-bg);
}
.custom-track-inline {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  padding: 0 4px 0 9px;
  border-radius: 999px;
  border: 1px solid var(--accent);
  background: var(--surface-raised);
}
.custom-track-input {
  width: 112px;
  border: none;
  background: transparent;
  color: var(--text-0);
  font-size: 12px;
  outline: none;
}
.custom-track-ok {
  height: 20px;
  padding: 0 8px;
  border-radius: 999px;
  border: none;
  background: var(--accent);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}

.params-row {
  display: grid;
  grid-template-columns: 1.4fr 1fr 0.8fr;
  gap: 14px;
  padding: 12px 14px;
  border-radius: var(--radius);
  background: var(--bg-subtle, var(--bg-1));
  border: 1px solid var(--border);
}
.param-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.stepper-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.mini-chip {
  height: 25px;
  padding: 0 9px;
  font-size: 11.5px;
}
.custom-num-wrap {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 25px;
  padding: 0 7px 0 4px;
  border-radius: 999px;
  border: 1px dashed var(--border);
  background: var(--surface-raised);
  font-size: 11px;
  color: var(--text-3);
}
.custom-num-wrap:focus-within {
  border-style: solid;
  border-color: var(--accent);
}
.custom-num-input {
  width: 44px;
  border: none;
  background: transparent;
  color: var(--text-0);
  font-size: 11.5px;
  font-weight: 700;
  text-align: center;
  outline: none;
}
.paywall-input-wrap {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--text-2);
}
.paywall-input {
  width: 58px;
  height: 26px;
  padding: 0 8px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface-raised);
  color: var(--text-0);
  font-size: 12.5px;
  font-weight: 700;
  text-align: center;
}

.source-textarea,
.text-input {
  width: 100%;
  box-sizing: border-box;
  border-radius: var(--radius);
  border: 1px solid var(--border);
  background: var(--bg-input, var(--surface-base));
  color: var(--text-0);
  font-family: inherit;
  font-size: 13px;
  line-height: 1.65;
  padding: 10px 12px;
  resize: vertical;
}
.source-textarea:focus,
.text-input:focus {
  outline: none;
  border-color: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 16%, transparent);
}
.textarea-foot {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  color: var(--text-3);
}
.tpl-hint {
  color: var(--accent-text);
  font-weight: 600;
}

.wizard-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-top: 8px;
  border-top: 1px solid var(--border);
  flex-wrap: wrap;
}
.auto-beats-check {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12.5px;
  color: var(--text-2);
  cursor: pointer;
}
.btn-lg {
  height: 38px;
  padding: 0 20px;
  font-size: 13px;
  font-weight: 700;
  border-radius: 999px;
}
.spin {
  animation: spin 1s linear infinite;
}
@keyframes spin {
  to { transform: rotate(360deg); }
}

@media (max-width: 960px) {
  .mode-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .params-row { grid-template-columns: 1fr; }
  .isb-grid { grid-template-columns: 1fr; }
}
@media (max-width: 768px) {
  .wizard-shell {
    padding: 4px 0 24px;
    gap: 12px;
  }
  .wizard-title { font-size: 18px; }
  .wizard-sub { font-size: 12px; line-height: 1.5; }
  .mode-grid { gap: 8px; }
  .mode-card { padding: 10px; gap: 6px; }
  .mode-icon { width: 28px; height: 28px; border-radius: 8px; }
  .mode-name { font-size: 12.5px; }
  .mode-desc { font-size: 11px; }
  .wizard-card { padding: 14px 12px; gap: 14px; }
  .field-head { flex-wrap: wrap; gap: 6px; }
  .field-tools { width: 100%; flex-wrap: wrap; }
  .params-row { padding: 10px; gap: 12px; }
  .source-textarea,
  .text-input { font-size: 15px; }
  .wizard-actions {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
  }
  .wizard-btns,
  .wizard-btns .btn-lg {
    width: 100%;
    justify-content: center;
  }
}
</style>
