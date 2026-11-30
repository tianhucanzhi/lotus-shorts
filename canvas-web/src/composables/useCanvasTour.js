/**
 * 画布上手引导（driver.js），对齐莲花主站 Help tour。
 * 「看过」优先写 /api/v1/settings/tours-seen（SaaS 按用户隔离），localStorage 兜底。
 * 节点步骤会 fitView 聚焦 + 脉冲描边，对准示例图上的真实节点。
 */
import { driver } from 'driver.js'
import 'driver.js/dist/driver.css'
import { getLotusAuthToken } from '@/utils/desktopBridge.js'

const SEEN_KEY = 'lotus:tours'
export const CANVAS_SAMPLE_TOUR_ID = 'canvas-chi-xie'

let seenSet = new Set()
let hydrated = false
let hydratePromise = null

function authHeaders(json = false) {
  const headers = { Accept: 'application/json' }
  if (json) headers['Content-Type'] = 'application/json'
  try {
    const token = getLotusAuthToken() || localStorage.getItem('lotus:auth_token')
    if (token) headers.Authorization = `Bearer ${token}`
  } catch { /* ignore */ }
  return headers
}

function readLocal() {
  try { return JSON.parse(localStorage.getItem(SEEN_KEY) || '[]') } catch { return [] }
}

function writeLocal(ids) {
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(ids)) } catch { /* ignore */ }
}

export function hydrateCanvasTours() {
  if (hydratePromise) return hydratePromise
  hydratePromise = (async () => {
    try {
      const res = await fetch('/api/v1/settings/tours-seen', {
        credentials: 'same-origin',
        headers: authHeaders(),
      })
      const json = await res.json().catch(() => null)
      const server = Array.isArray(json?.data?.seen) ? json.data.seen : []
      seenSet = new Set([...server, ...readLocal()])
    } catch {
      seenSet = new Set(readLocal())
    }
    hydrated = true
    writeLocal([...seenSet])
  })()
  return hydratePromise
}

export function tourSeen(id) {
  return seenSet.has(id) || readLocal().includes(id)
}

export function markTourSeen(id) {
  if (seenSet.has(id)) return
  seenSet.add(id)
  writeLocal([...seenSet])
  void (async () => {
    try {
      if (!hydrated) await hydrateCanvasTours()
      seenSet.add(id)
      await fetch('/api/v1/settings/tours-seen', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: authHeaders(true),
        body: JSON.stringify({ seen: [...seenSet] }),
      })
    } catch { /* localStorage 已兜底 */ }
  })()
}

/** @typedef {{ element: string, titleKey: string, descKey: string, popoverSide?: string, popoverAlign?: string, focusNode?: boolean }} TourStep */

export const CANVAS_SAMPLE_TOUR_STEPS = [
  {
    element: '#canvas-tour-root',
    titleKey: 'canvas.tour.welcome.title',
    descKey: 'canvas.tour.welcome.desc',
    popoverSide: 'bottom',
    popoverAlign: 'center',
  },
  {
    element: '[data-tour="canvas-project"]',
    titleKey: 'canvas.tour.project.title',
    descKey: 'canvas.tour.project.desc',
    popoverSide: 'bottom',
    popoverAlign: 'start',
  },
  {
    element: '[data-tour="canvas-flow"]',
    titleKey: 'canvas.tour.pipeline.title',
    descKey: 'canvas.tour.pipeline.desc',
    popoverSide: 'top',
    popoverAlign: 'center',
  },
  {
    element: '[data-tour-role="script"]',
    titleKey: 'canvas.tour.script.title',
    descKey: 'canvas.tour.script.desc',
    popoverSide: 'right',
    popoverAlign: 'start',
    focusNode: true,
  },
  {
    element: '[data-tour-role="asset-extract"]',
    titleKey: 'canvas.tour.assetExtract.title',
    descKey: 'canvas.tour.assetExtract.desc',
    popoverSide: 'right',
    popoverAlign: 'start',
    focusNode: true,
  },
  {
    element: '[data-tour-role="character"]',
    titleKey: 'canvas.tour.character.title',
    descKey: 'canvas.tour.character.desc',
    popoverSide: 'right',
    popoverAlign: 'start',
    focusNode: true,
  },
  {
    element: '[data-tour-role="image"]',
    titleKey: 'canvas.tour.image.title',
    descKey: 'canvas.tour.image.desc',
    popoverSide: 'right',
    popoverAlign: 'start',
    focusNode: true,
  },
  {
    element: '[data-tour-role="storyboard"]',
    titleKey: 'canvas.tour.storyboard.title',
    descKey: 'canvas.tour.storyboard.desc',
    popoverSide: 'left',
    popoverAlign: 'start',
    focusNode: true,
  },
  {
    element: '[data-tour-role="shot"]',
    titleKey: 'canvas.tour.shot.title',
    descKey: 'canvas.tour.shot.desc',
    popoverSide: 'left',
    popoverAlign: 'start',
    focusNode: true,
  },
  {
    element: '[data-tour-role="video"]',
    titleKey: 'canvas.tour.video.title',
    descKey: 'canvas.tour.video.desc',
    popoverSide: 'left',
    popoverAlign: 'start',
    focusNode: true,
  },
  {
    element: '[data-tour="canvas-global-params"]',
    titleKey: 'canvas.tour.globalParams.title',
    descKey: 'canvas.tour.globalParams.desc',
    popoverSide: 'bottom',
    popoverAlign: 'end',
  },
  {
    element: '[data-tour="canvas-create"]',
    titleKey: 'canvas.tour.next.title',
    descKey: 'canvas.tour.next.desc',
    popoverSide: 'bottom',
    popoverAlign: 'start',
  },
]

function clearTourPulse() {
  document.querySelectorAll('.tour-node-pulse').forEach((el) => {
    el.classList.remove('tour-node-pulse')
  })
}

function resolveVueFlowNodeId(el) {
  if (!el) return ''
  const wrapper = el.closest?.('.vue-flow__node') || (el.classList?.contains('vue-flow__node') ? el : null)
  return wrapper?.getAttribute?.('data-id') || ''
}

/**
 * @param {string} id
 * @param {TourStep[]} steps
 * @param {(key: string) => string} t
 * @param {{ fitNode?: (nodeId: string) => void | Promise<void> }} [options]
 */
export function startCanvasTour(id, steps, t, options = {}) {
  const usable = steps.filter((s) => s.element === '#canvas-tour-root' || document.querySelector(s.element))
  if (!usable.length) return false

  const focusNode = async (element, step) => {
    clearTourPulse()
    if (!element || !step?.focusNode) return
    element.classList.add('tour-node-pulse')
    const nodeId = resolveVueFlowNodeId(element)
    if (nodeId && typeof options.fitNode === 'function') {
      try { await options.fitNode(nodeId) } catch { /* ignore */ }
    }
  }

  const drv = driver({
    showProgress: true,
    allowClose: true,
    overlayClickBehavior: 'nextStep',
    popoverClass: 'lotus-canvas-tour-popover',
    progressText: '{{current}} / {{total}}',
    nextBtnText: t('canvas.tour.nextBtn'),
    prevBtnText: t('canvas.tour.prevBtn'),
    doneBtnText: t('canvas.tour.doneBtn'),
    showButtons: ['next', 'previous'],
    onPopoverRender: (popover, { driver: activeDriver }) => {
      const footer = popover?.footerButtons
      if (!footer || footer.querySelector('.lotus-tour-skip')) return
      const skip = document.createElement('button')
      skip.type = 'button'
      skip.className = 'lotus-tour-skip'
      skip.textContent = t('canvas.tour.skipAll')
      skip.setAttribute('aria-label', t('canvas.tour.skipAll'))
      skip.addEventListener('click', (event) => {
        event.preventDefault()
        event.stopPropagation()
        activeDriver.destroy()
      })
      footer.insertBefore(skip, footer.firstChild)
    },
    onDestroyed: () => {
      clearTourPulse()
      markTourSeen(id)
    },
    steps: usable.map((s) => ({
      element: s.element === '#canvas-tour-root' ? undefined : s.element,
      popover: {
        title: t(s.titleKey),
        description: t(s.descKey),
        side: s.popoverSide || 'bottom',
        align: s.popoverAlign || 'start',
      },
      onHighlightStarted: (element) => {
        void focusNode(element, s)
      },
      onDeselected: () => {
        clearTourPulse()
      },
    })),
  })
  drv.drive()
  return true
}

export async function autoCanvasTour(id, steps, t, options = {}) {
  await hydrateCanvasTours()
  if (tourSeen(id)) return
  // 等示例节点挂载 data-tour-role
  await new Promise((r) => setTimeout(r, 900))
  startCanvasTour(id, steps, t, options)
}
