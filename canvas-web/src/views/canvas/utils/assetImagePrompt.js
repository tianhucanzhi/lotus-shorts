/**
 * 资产节点 → 生图提示词（风格前缀 + 类型构图规范 + 资产正文）
 * 对齐莲花 prompt-generator：角色三视图 / 场景空镜 / 道具白底。
 */

function cleanBlock(value) {
  return String(value || '').trim()
}

export function buildAssetImagePrompt({
  kind,
  name = '',
  markdown = '',
  stylePrompt = '',
  customStyle = '',
} = {}) {
  const style = [cleanBlock(stylePrompt), cleanBlock(customStyle)].filter(Boolean).join(', ')
  const body = cleanBlock(markdown) || cleanBlock(name)
  const title = cleanBlock(name)

  let framing = ''
  if (kind === 'scene') {
    framing = [
      '固定机位广角镜头，清晰的建立镜头，空场景，画面中没有任何人物，',
      '前景、中景、后景三层分层构图，出入口、地面、墙面与主要陈设的固定相对位置清晰可读，',
      '空间结构连续自洽，电影质感。根据以下场景设定生成：',
    ].join('')
  } else if (kind === 'prop') {
    framing = [
      '单品产品图，标准产品摄影视角，物品各部分比例准确，',
      '孤立放置在纯白背景上，居中完整入镜，边缘完整无裁切，',
      '背景纯净不承载任何叙事内容，无其他物品、无人物、无场景，',
      '柔和均匀的影棚光，轻淡阴影，高细节。根据以下道具设定生成：',
    ].join('')
  } else {
    framing = [
      '角色设定参考图，左侧为正脸特写，右侧并列展示正面、90度侧面、背面三张等高全身视图，',
      '特写与全身视图都是同一角色，全身入镜，中性A字站姿，三张全身视图等高并排、头顶脚底对齐，',
      '正脸特写与三个视图的脸、发型和服装完全一致，纯白背景，柔和均匀的光线，清晰设定图质感。',
      '根据以下角色设定生成：',
    ].join('')
  }

  return [style, framing, title && title !== body ? `名称：${title}` : '', body]
    .filter(Boolean)
    .join('\n\n')
}
