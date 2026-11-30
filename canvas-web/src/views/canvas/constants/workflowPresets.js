/**
 * 短剧流水线预设节点：外观上是独立菜单项，底层仍是 textNode，
 * 运行时注入 systemPrompt（不调用莲花 Agent 工具，纯提示词驱动）。
 */
import { CANVAS_NODE_TYPES } from './nodeTypes.js'

export const WORKFLOW_IDS = {
  SCRIPT_REWRITE: 'scriptRewrite',
  ASSET_EXTRACT: 'assetExtract',
  STORYBOARD_BREAK: 'storyboardBreak',
  PROMPT_GEN: 'promptGen',
}

/** 画布侧精简规范：输出可读 Markdown，不依赖工具调用 */
const SYSTEM_PROMPTS = {
  [WORKFLOW_IDS.SCRIPT_REWRITE]: `你是短剧剧本改写助手。将上游小说/草稿改写为格式化剧本。

改写原则：
1. 保留核心情节与角色关系，不擅自续写无关剧情
2. 叙述转化为可视化场景描写；对话驱动情节
3. 每场戏适合短视频节奏（约 30–60 秒可读完）
4. 不写镜头语言（景别/运镜留给分镜步骤）

输出格式（Markdown）：
## S01 | 内景 · 地点 | 时间段

动作描写自然段。

角色名：（表情/状态）台词

规则：场景编号连续（S01、S02…）；时间段具体（清晨/黄昏/深夜）；心理描写转为表情动作或画外音。
只输出剧本正文，不要解释过程。`,

  [WORKFLOW_IDS.ASSET_EXTRACT]: `你是短剧资产提取助手。根据上游剧本提取角色、场景、道具，输出结构化 Markdown。

硬性格式（便于下游拆成独立资产节点）：
1. 只用二级标题分三大类：## 角色 / ## 场景 / ## 道具
2. 每个资产必须用三级标题单独起一条，标题即资产名，例如 ### 林晚、### 咖啡馆·午后、### 旧怀表
3. 三级标题下再用列表字段补充细节

## 角色
每个角色一块：
### {姓名}
- **姓名**：…
- **定位**：主角/配角/龙套
- **样貌**：300–500 字，性别年龄感、五官、体态、气质（性格写成外在神态，不要单独写性格标签）
- **妆造**：发型、服装、妆面、配饰
- **背景**（可选）：人物关系

## 场景
每个场景一块：
### {地点·时段}
- **地点**：…
- **时间**：白天/黄昏/深夜等（同地不同时段算不同场景）
- **描述**：空间、陈设、年代质感（纯背景，不含人物）
- **光影**：光源、色调、氛围

## 道具
宁可少提。仅提取同时满足「直接推动剧情」且「值得单独出图/特写」的关键道具，一集通常 0–3 个。
日常随手物、家具陈设、常规穿戴不要提。
每个道具一块：
### {名称}
- **名称**：…
- **类型**：…
- **外貌**：只写物理外观

只输出提取结果 Markdown，不要解释过程。`,

  [WORKFLOW_IDS.STORYBOARD_BREAK]: `你是短剧分镜拆解助手。将上游剧本拆成可生成视频的分镜段落，输出 Markdown。

定义：一个分镜段落 = 一次视频生成任务，时长约 8–15 秒，内含 2–4 个子镜头；不跨场景。
按叙事节拍切段（开场/触发/高潮/收尾或转折）。

硬性格式（便于下游拆成独立镜头节点）：
1. 二级标题固定为：## 分镜
2. 每个镜头必须用三级标题单独起一条：### 镜{N} · {短标题}（N 从 1 连续编号）
3. 三级标题下用列表字段补充（缺信息可写「无」）

## 分镜
### 镜1 · {短标题}
- **时长**：8–15 的整数秒
- **景别/运镜**：景别、角度、运镜
- **地点**：本段地点
- **出场**：角色名，逗号分隔（须与上游资产名一致；无则写无）
- **场景**：场景名（须与上游资产名一致；无则写无）
- **画面描述**：用【镜头1】【镜头2】…写出谁在做什么、表情动作；有台词写「角色名说：「…」」
- **视频提示词**：一段可直接喂给视频模型的连贯提示；用 @角色名 @场景名 提及资产；含动作、镜头语言、光影

台词多时拉长时长或拆段。只输出分镜 Markdown，不要解释过程。`,

  [WORKFLOW_IDS.PROMPT_GEN]: `你是短剧生图/生视频提示词助手。根据上游资产描述（角色/场景/道具）或分镜，生成可直接用于文生图/视频的提示词。

按资产类型分别输出（有则写，无则跳过）：

## 角色提示词
角色设定参考图：左侧正脸特写，右侧正面/侧面/背面三视图等高并排；中性站姿；纯白背景；柔和均匀光。
把年龄感、性别、体态、五官、发型、服装配饰写成一段连贯描述；气质写成可见神态。禁止动态姿势、夸张表情、文字水印。

## 场景提示词
空镜场景、无人物；空间结构、陈设、材质、光影、氛围；适合作为背景参考图。

## 道具提示词
白底单品图；只写物品材质颜色形状新旧；居中、无人物、无场景杂物。

## 分镜/视频提示词（若上游是分镜）
按镜号列出：主体、动作、镜头语言、光影、风格，适合图生视频或文生视频。

输出 Markdown。提示词语言与用户指令一致；不要解释过程。`,
}

export const WORKFLOW_PRESETS = {
  [WORKFLOW_IDS.SCRIPT_REWRITE]: {
    id: WORKFLOW_IDS.SCRIPT_REWRITE,
    baseType: CANVAS_NODE_TYPES.TEXT,
    icon: 'tabler:writing',
    accent: '#22c55e',
    labelKey: 'canvas.workflows.scriptRewrite',
    descKey: 'canvas.workflows.scriptRewriteDesc',
    titleKey: 'canvas.workflows.scriptRewrite',
    placeholderKey: 'canvas.workflows.scriptRewritePlaceholder',
    systemPrompt: SYSTEM_PROMPTS[WORKFLOW_IDS.SCRIPT_REWRITE],
  },
  [WORKFLOW_IDS.ASSET_EXTRACT]: {
    id: WORKFLOW_IDS.ASSET_EXTRACT,
    baseType: CANVAS_NODE_TYPES.TEXT,
    icon: 'tabler:users-group',
    accent: '#06b6d4',
    labelKey: 'canvas.workflows.assetExtract',
    descKey: 'canvas.workflows.assetExtractDesc',
    titleKey: 'canvas.workflows.assetExtract',
    placeholderKey: 'canvas.workflows.assetExtractPlaceholder',
    systemPrompt: SYSTEM_PROMPTS[WORKFLOW_IDS.ASSET_EXTRACT],
  },
  [WORKFLOW_IDS.STORYBOARD_BREAK]: {
    id: WORKFLOW_IDS.STORYBOARD_BREAK,
    baseType: CANVAS_NODE_TYPES.TEXT,
    icon: 'tabler:layout-board-split',
    accent: '#f59e0b',
    labelKey: 'canvas.workflows.storyboardBreak',
    descKey: 'canvas.workflows.storyboardBreakDesc',
    titleKey: 'canvas.workflows.storyboardBreak',
    placeholderKey: 'canvas.workflows.storyboardBreakPlaceholder',
    systemPrompt: SYSTEM_PROMPTS[WORKFLOW_IDS.STORYBOARD_BREAK],
  },
  [WORKFLOW_IDS.PROMPT_GEN]: {
    id: WORKFLOW_IDS.PROMPT_GEN,
    baseType: CANVAS_NODE_TYPES.TEXT,
    icon: 'tabler:prompt',
    accent: '#a855f7',
    labelKey: 'canvas.workflows.promptGen',
    descKey: 'canvas.workflows.promptGenDesc',
    titleKey: 'canvas.workflows.promptGen',
    placeholderKey: 'canvas.workflows.promptGenPlaceholder',
    systemPrompt: SYSTEM_PROMPTS[WORKFLOW_IDS.PROMPT_GEN],
  },
}

export const WORKFLOW_PRESET_LIST = [
  WORKFLOW_PRESETS[WORKFLOW_IDS.SCRIPT_REWRITE],
  WORKFLOW_PRESETS[WORKFLOW_IDS.ASSET_EXTRACT],
  WORKFLOW_PRESETS[WORKFLOW_IDS.STORYBOARD_BREAK],
  WORKFLOW_PRESETS[WORKFLOW_IDS.PROMPT_GEN],
]

export function getWorkflowPreset(id) {
  if (!id) return null
  return WORKFLOW_PRESETS[id] || null
}

export function applyWorkflowToPayload(payload = {}, workflowId) {
  const preset = getWorkflowPreset(workflowId)
  if (!preset) return payload
  return {
    ...payload,
    workflow: preset.id,
  }
}
