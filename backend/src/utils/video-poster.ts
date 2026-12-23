/**
 * 视频海报帧提取 — 供 <video poster> 使用，避免列表页为显示首帧而缓冲整个视频
 */
import fs from 'fs'
import path from 'path'
import { generateImageThumb, getAbsolutePath } from './storage.js'
import { ffmpeg, checkFfmpegSuite } from './ffmpeg.js'

/** 由视频相对路径推导海报帧路径：static/videos/x.mp4 → static/videos/x_poster.jpg */
export function posterPathFor(relativePath: string): string {
  return relativePath.replace(/\.[^./]+$/, '_poster.jpg')
}

/**
 * 抽取视频 0.5s 处画面作为海报帧（宽 640，等比缩放，与原视频同目录）。
 * 失败返回 null，不阻断主流程。
 */
export async function extractVideoPoster(relativePath: string): Promise<string | null> {
  try {
    // ffmpeg 二进制损坏（跨平台拷贝 node_modules / 下载不完整）时静默跳过，
    // 避免 fluent-ffmpeg 延迟回调里的同步 EFTYPE 崩掉整个进程
    const { ffmpeg: ffmpegOk } = await checkFfmpegSuite()
    if (!ffmpegOk) return null

    const posterRel = posterPathFor(relativePath)
    const posterAbs = getAbsolutePath(posterRel)
    await new Promise<void>((resolve, reject) => {
      ffmpeg(getAbsolutePath(relativePath))
        .screenshots({
          timestamps: ['0.5'],
          filename: path.basename(posterAbs),
          folder: path.dirname(posterAbs),
          size: '640x?',
        })
        .on('end', () => resolve())
        .on('error', reject)
    })
    return posterRel
  } catch (err) {
    console.warn(`[video-poster] 海报帧提取失败 ${relativePath}:`, (err as Error).message)
    return null
  }
}

/**
 * 抽取视频尾帧（用于「首尾帧接力」：把上一镜最后一帧设为下一镜首帧）。
 * 保持原分辨率高质量 JPEG，保存到 images/ 目录并生成缩略图。
 */
export async function extractVideoLastFrame(
  videoPathOrUrl: string,
  prefix = 'relay',
): Promise<string> {
  const { ffmpeg: ffmpegOk } = await checkFfmpegSuite()
  if (!ffmpegOk) {
    throw new Error('本机 ffmpeg 不可用，无法提取视频尾帧')
  }

  const trimmed = String(videoPathOrUrl || '').trim()
  if (!trimmed) throw new Error('视频地址为空，无法提取尾帧')
  const isRemote = /^https?:\/\//i.test(trimmed)
  const input = isRemote ? trimmed : getAbsolutePath(trimmed.replace(/^\/+/, ''))
  if (!isRemote && !fs.existsSync(input)) {
    throw new Error('本地视频文件不存在，无法提取尾帧')
  }

  const fileName = `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.jpg`
  const outRel = `static/images/${fileName}`
  const outAbs = getAbsolutePath(outRel)
  fs.mkdirSync(path.dirname(outAbs), { recursive: true })

  const runExtract = (seekOpt: string[]) => new Promise<void>((resolve, reject) => {
    ffmpeg(input)
      .inputOptions(seekOpt)
      .outputOptions(['-frames:v 1', '-q:v 2', '-y'])
      .output(outAbs)
      .on('end', () => resolve())
      .on('error', reject)
      .run()
  })

  try {
    // -sseof -0.15 直接定位到视频末尾前 0.15 秒取最后有效关键画面
    await runExtract(['-sseof', '-0.15'])
  } catch {
    // 极短视频或流式远程地址回退到 0.2s 抽帧
    await runExtract(['-ss', '0.2'])
  }

  if (!fs.existsSync(outAbs) || fs.statSync(outAbs).size < 256) {
    throw new Error('尾帧提取结果为空，请确认视频已正常生成')
  }

  await generateImageThumb(outRel).catch(() => {})
  return `/${outRel.replace(/^\/+/, '')}`
}
