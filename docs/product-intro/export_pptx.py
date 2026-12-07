# -*- coding: utf-8 -*-
"""Export Lotus Shorts product intro deck to PPTX (light theme)."""
from __future__ import annotations

from pathlib import Path

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.util import Emu, Inches, Pt

ROOT = Path(__file__).resolve().parent
ASSETS = ROOT / "assets"
OUT = ROOT / "莲花短剧-产品功能介绍.pptx"

# Product light theme tokens
BG = RGBColor(0xF6, 0xF2, 0xE8)
SURFACE = RGBColor(0xFF, 0xFD, 0xF8)
TEXT0 = RGBColor(0x14, 0x11, 0x0C)
TEXT2 = RGBColor(0x5C, 0x55, 0x48)
ACCENT = RGBColor(0xC4, 0x5A, 0x48)
ACCENT_TEXT = RGBColor(0xA3, 0x3B, 0x2B)
MUTED = RGBColor(0x7B, 0x72, 0x65)

# Widescreen 16:9
SLIDE_W = Inches(13.333)
SLIDE_H = Inches(7.5)


def set_slide_bg(slide, color: RGBColor) -> None:
    fill = slide.shapes.add_shape(
        1,  # rectangle
        0,
        0,
        SLIDE_W,
        SLIDE_H,
    )
    fill.fill.solid()
    fill.fill.fore_color.rgb = color
    fill.line.fill.background()
    # send to back
    spTree = slide.shapes._spTree
    sp = fill._element
    spTree.remove(sp)
    spTree.insert(2, sp)


def add_text(
    slide,
    left,
    top,
    width,
    height,
    text: str,
    *,
    size=18,
    bold=False,
    color=TEXT0,
    align=PP_ALIGN.LEFT,
    font_name="Microsoft YaHei",
):
    box = slide.shapes.add_textbox(left, top, width, height)
    tf = box.text_frame
    tf.word_wrap = True
    tf.auto_size = None
    p = tf.paragraphs[0]
    p.alignment = align
    run = p.add_run()
    run.text = text
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.color.rgb = color
    run.font.name = font_name
    return box


def add_bullets(slide, left, top, width, height, items: list[str], size=15):
    box = slide.shapes.add_textbox(left, top, width, height)
    tf = box.text_frame
    tf.word_wrap = True
    for i, item in enumerate(items):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = PP_ALIGN.LEFT
        p.level = 0
        p.space_after = Pt(8)
        run = p.add_run()
        run.text = "●  " + item
        run.font.size = Pt(size)
        run.font.color.rgb = TEXT0
        run.font.name = "Microsoft YaHei"
    return box


def fit_image(slide, path: Path, left, top, max_w, max_h):
    if not path.exists():
        return None
    from PIL import Image

    with Image.open(path) as im:
        iw, ih = im.size
    max_w_px = max_w
    max_h_px = max_h
    # Convert EMU to inches then keep ratio against picture pixels
    max_w_in = max_w / 914400
    max_h_in = max_h / 914400
    ratio = iw / ih
    box_ratio = max_w_in / max_h_in
    if ratio >= box_ratio:
        w = max_w
        h = int(max_w / ratio)
    else:
        h = max_h
        w = int(max_h * ratio)
    x = left + (max_w - w) // 2
    y = top + (max_h - h) // 2
    return slide.shapes.add_picture(str(path), x, y, width=w, height=h)


def add_logo(slide, left=Inches(0.45), top=Inches(0.18), size=Inches(0.34)):
    logo = ASSETS / "logo.png"
    if logo.exists():
        slide.shapes.add_picture(str(logo), left, top, width=size, height=size)


def add_header(slide, page: int, total: int = 12):
    add_logo(slide)
    add_text(
        slide,
        Inches(0.88),
        Inches(0.2),
        Inches(6),
        Inches(0.35),
        "莲花短剧 · 产品功能介绍",
        size=12,
        color=ACCENT_TEXT,
        bold=True,
    )
    add_text(
        slide,
        Inches(11.2),
        Inches(0.22),
        Inches(1.6),
        Inches(0.35),
        f"{page:02d} / {total:02d}",
        size=12,
        color=MUTED,
        align=PP_ALIGN.RIGHT,
    )


def feature_slide(prs, page, kicker, title, bullets, image_name):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    set_slide_bg(slide, BG)
    add_header(slide, page)
    add_text(slide, Inches(0.55), Inches(0.55), Inches(12), Inches(0.35), kicker, size=13, color=ACCENT_TEXT, bold=True)
    add_text(slide, Inches(0.55), Inches(0.9), Inches(12), Inches(0.55), title, size=26, bold=True, color=TEXT0)
    add_bullets(slide, Inches(0.55), Inches(1.5), Inches(12.2), Inches(1.35), bullets, size=14)
    img = ASSETS / image_name
    # image area
    fit_image(slide, img, Inches(0.45), Inches(2.95), Inches(12.4), Inches(4.2))
    return slide


def main():
    prs = Presentation()
    prs.slide_width = SLIDE_W
    prs.slide_height = SLIDE_H

    # 1 Cover
    s = prs.slides.add_slide(prs.slide_layouts[6])
    set_slide_bg(s, BG)
    add_header(s, 1)
    add_text(s, Inches(0.55), Inches(0.7), Inches(12), Inches(0.35), "Lotus Shorts", size=13, color=ACCENT_TEXT, bold=True)
    add_text(s, Inches(0.55), Inches(1.05), Inches(12), Inches(0.9), "从一个创意到一部短剧", size=36, bold=True, color=TEXT0)
    add_text(
        s,
        Inches(0.55),
        Inches(1.95),
        Inches(12.2),
        Inches(0.7),
        "莲花短剧是 AI 短剧 / 漫剧一站式制作工具：剧本改写、资产提取、分镜拆解、生图生视频、成片拼接，全流程在同一工作台完成。",
        size=15,
        color=TEXT2,
    )
    add_text(
        s,
        Inches(0.55),
        Inches(2.55),
        Inches(12),
        Inches(0.35),
        "面向创作者与团队  ·  Web / 桌面端  ·  竖屏短剧友好  ·  免费试用 shorts.yunfm.cn",
        size=13,
        color=MUTED,
    )
    fit_image(s, ASSETS / "light-projects.png", Inches(0.45), Inches(3.0), Inches(12.4), Inches(4.15))

    # 2 Why
    feature_slide(
        prs,
        2,
        "为什么需要它",
        "把短剧生产从「多工具拼接」变成「一条流水线」",
        [
            "小说 / 大纲一键进入可拍剧本，不再来回改格式",
            "角色、场景、道具自动提取并生成形象，保持视觉统一",
            "按分镜批量出视频，失败可重试，成片可拼接导出",
            "文本 / 图片 / 视频模型可分开配置，适配不同成本与画质",
        ],
        "light-assets.jpg",
    )

    # 3 Pipeline
    s = prs.slides.add_slide(prs.slide_layouts[6])
    set_slide_bg(s, BG)
    add_header(s, 3)
    add_text(s, Inches(0.55), Inches(0.55), Inches(12), Inches(0.35), "产品主流程", size=13, color=ACCENT_TEXT, bold=True)
    add_text(s, Inches(0.55), Inches(0.95), Inches(12), Inches(0.55), "五步完成一集短剧", size=28, bold=True)
    add_text(
        s,
        Inches(0.55),
        Inches(1.55),
        Inches(12),
        Inches(0.45),
        "左侧导航即工作流：剧本 → 资产 → 视频 → 导出；每一步都能回退重做，进度一目了然。",
        size=15,
        color=TEXT2,
    )
    steps = [
        ("01", "创建项目", "填写剧名、简介，可选 AI 生成封面，进入剧集管理。"),
        ("02", "剧本改写", "原始内容 → AI 格式化剧本，便于后续拆镜与提词。"),
        ("03", "资产制作", "自动提取角色 / 场景 / 道具，批量生图或上传替换。"),
        ("04", "视频制作", "分镜描述 + 参考图 + 提示词，逐镜生成竖屏镜头。"),
        ("05", "拼接导出", "勾选镜头一键拼接，下载完整成片。"),
    ]
    card_w = Inches(2.3)
    gap = Inches(0.18)
    start_x = Inches(0.5)
    for i, (num, title, desc) in enumerate(steps):
        x = start_x + i * (card_w + gap)
        shape = s.shapes.add_shape(1, x, Inches(2.4), card_w, Inches(4.3))
        shape.fill.solid()
        shape.fill.fore_color.rgb = SURFACE
        shape.line.color.rgb = RGBColor(0xE2, 0xD8, 0xC4)
        add_text(s, x + Inches(0.15), Inches(2.6), card_w - Inches(0.3), Inches(0.35), num, size=12, color=ACCENT_TEXT, bold=True)
        add_text(s, x + Inches(0.15), Inches(3.05), card_w - Inches(0.3), Inches(0.45), title, size=18, bold=True)
        add_text(s, x + Inches(0.15), Inches(3.6), card_w - Inches(0.3), Inches(2.6), desc, size=13, color=TEXT2)

    # 4-11 feature pages
    feature_slide(
        prs,
        4,
        "功能 01 · 项目启动台",
        "多项目管理与状态筛选",
        [
            "卡片式总览：封面、风格、角色数、场景数、集数",
            "按「待开始 / 进行中 / 已完成」快速筛选",
            "搜索与最近更新排序，方便团队并行多部剧",
        ],
        "light-projects.png",
    )
    feature_slide(
        prs,
        5,
        "功能 02 · 剧集与素材库",
        "按集推进，制作进度可视化",
        [
            "剧集列表查看每集状态、分辨率、合成进度",
            "一键「进入制作」跳到对应流水线",
            "素材库汇总角色 / 场景等资产，跨集复用",
        ],
        "light-drama.png",
    )
    feature_slide(
        prs,
        6,
        "功能 03 · AI 剧本改写",
        "小说 / 大纲 → 可拍剧本",
        [
            "自动整理场次、对白与动作描述",
            "支持跳过改写、重新改写，再进入资产制作",
            "顶部可单独指定文本模型（如 DeepSeek 等）",
        ],
        "light-script.png",
    )
    feature_slide(
        prs,
        7,
        "功能 04 · 角色 / 场景 / 道具",
        "智能提取 + 批量生图",
        [
            "从剧本自动提取角色、场景、道具并去重",
            "批量生成形象，单卡可「重绘 / 上传」替换",
            "保留最终提示词，方便调风格与一致性",
        ],
        "light-assets.jpg",
    )
    feature_slide(
        prs,
        8,
        "功能 05 · 分镜视频",
        "参考图驱动的镜头级生成",
        [
            "左侧任务列表看每镜完成 / 失败状态",
            "分镜描述、视频提示词、参考素材同屏编辑",
            "右侧预览竖屏成片，可调时长并重绘",
        ],
        "light-video.png",
    )
    feature_slide(
        prs,
        9,
        "功能 06 · 成片导出",
        "勾选镜头，一键拼接下载",
        [
            "镜头素材网格勾选，支持清空与批量拼接",
            "成片列表展示时长，支持下载 / 删除",
            "内置 FFmpeg 拼接，无需额外装剪辑软件",
        ],
        "light-export.jpg",
    )
    feature_slide(
        prs,
        10,
        "功能 07 · 无限画布",
        "自由拼装文本、图片、视频节点",
        [
            "双击添加节点，适合灵感板与非线性编排",
            "自动布局、适配画布、AI 助手辅助创作",
            "与主流程互补：流水线做量产，画布做探索",
        ],
        "light-canvas.png",
    )
    feature_slide(
        prs,
        11,
        "功能 08 · 模型与配置",
        "文本 / 图片 / 视频分路配置",
        [
            "制作页顶栏随时切换默认文本、图片、视频模型",
            "设置页集中维护 AI 服务配置与快捷接入",
            "支持多语言界面：中文 / English / 日本語 / 한국어",
            "OpenAI 兼容 · Gemini · Seedance · MiniMax · 百炼 Wan",
        ],
        "light-settings.png",
    )

    # 12 CTA
    s = prs.slides.add_slide(prs.slide_layouts[6])
    set_slide_bg(s, BG)
    add_header(s, 12)
    add_text(s, Inches(0.55), Inches(0.6), Inches(12), Inches(0.35), "下一步", size=13, color=ACCENT_TEXT, bold=True, align=PP_ALIGN.CENTER)
    add_text(s, Inches(0.55), Inches(1.0), Inches(12.2), Inches(0.6), "用真实界面走完一集短剧", size=30, bold=True, align=PP_ALIGN.CENTER)
    add_text(
        s,
        Inches(1.2),
        Inches(1.65),
        Inches(10.9),
        Inches(0.55),
        "打开试用站，新建项目 → AI 改写 → 资产 → 视频 → 导出。界面截图均取自产品浅色主题实机。",
        size=15,
        color=TEXT2,
        align=PP_ALIGN.CENTER,
    )
    samples = ["sample-1.png", "sample-2.jpg", "sample-3.jpg"]
    sample_w = Inches(3.5)
    gap = Inches(0.35)
    total_w = 3 * sample_w + 2 * gap
    start = (SLIDE_W - total_w) // 2
    for i, name in enumerate(samples):
        x = start + i * (sample_w + gap)
        fit_image(s, ASSETS / name, x, Inches(2.4), sample_w, Inches(4.0))
    add_text(
        s,
        Inches(0.55),
        Inches(6.7),
        Inches(12.2),
        Inches(0.4),
        "免费试用  https://shorts.yunfm.cn    © 楼图（上海）信息科技有限公司",
        size=13,
        color=MUTED,
        align=PP_ALIGN.CENTER,
    )

    prs.save(OUT)
    print(f"Wrote {OUT}")


if __name__ == "__main__":
    main()
