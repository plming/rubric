import type { Stroke } from './domain.ts'

/** 그림 칸의 너비를 1로 볼 때의 높이 */
export const drawingHeight = 0.6

export function createDrawingBoard(strokes: Stroke[], name: string, change: (strokes: Stroke[]) => void) {
  const canvas = document.createElement('canvas')
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', name)
  const undo = document.createElement('button')
  undo.type = 'button'
  undo.textContent = '되돌리기'
  undo.addEventListener('click', () => {
    strokes = strokes.slice(0, -1)
    paint()
    change(strokes)
  })
  const element = document.createElement('div')
  element.className = 'drawing-board'
  const hint = document.createElement('p')
  hint.textContent = '그림은 여기에 그리세요.'
  element.append(canvas, hint, undo)
  let current: Stroke | undefined
  let readOnly = false

  function paint() {
    undo.hidden = !strokes.length
    hint.hidden = Boolean(strokes.length || current)
    const width = Math.round(canvas.clientWidth * devicePixelRatio)
    if (!width) return
    canvas.width = width
    canvas.height = Math.round(width * drawingHeight)
    const context = canvas.getContext('2d')!
    context.strokeStyle = getComputedStyle(canvas).color
    drawStrokes(context, current ? [...strokes, current] : strokes, width, 0, 0, 2.5 * devicePixelRatio)
  }

  function addPoint(event: PointerEvent) {
    const { left, top, width } = canvas.getBoundingClientRect()
    const round = (value: number) => Math.round(value * 1000) / 1000
    current?.push([round((event.clientX - left) / width), round((event.clientY - top) / width)])
  }

  canvas.addEventListener('pointerdown', event => {
    if (readOnly || !event.isPrimary || event.button !== 0) return
    event.preventDefault()
    canvas.setPointerCapture(event.pointerId)
    current = []
    addPoint(event)
    paint()
  })
  canvas.addEventListener('pointermove', event => {
    if (!current || !event.isPrimary) return
    for (const point of event.getCoalescedEvents?.() ?? [event]) addPoint(point)
    paint()
  })
  for (const name of ['pointerup', 'pointercancel'] as const) {
    canvas.addEventListener(name, event => {
      if (!current || !event.isPrimary) return
      strokes = [...strokes, current]
      current = undefined
      paint()
      change(strokes)
    })
  }
  new ResizeObserver(paint).observe(canvas)

  return {
    element,
    setReadOnly(value: boolean) {
      readOnly = value
      undo.disabled = value
    },
  }
}

export function drawStrokes(
  context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  strokes: Stroke[], scale: number, offsetX: number, offsetY: number, lineWidth: number,
) {
  context.lineWidth = lineWidth
  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.beginPath()
  for (const stroke of strokes) {
    for (const [index, [x, y]] of stroke.entries()) {
      const point = [x * scale + offsetX, y * scale + offsetY] as const
      if (index === 0) context.moveTo(...point)
      // 점 하나만 찍은 획도 보이도록 첫 점에서도 선을 긋는다.
      context.lineTo(...point)
    }
  }
  context.stroke()
}

/** 모델에 보여 줄 그림. 어디에 얼마나 크게 그렸든 흰 바탕 가운데에 같은 굵기로 맞춘다. */
export function renderForModel(strokes: Stroke[]): ImageData {
  const [width, height, margin] = [672, 384, 30]
  const points = strokes.flat()
  const xs = points.map(([x]) => x)
  const ys = points.map(([, y]) => y)
  const [left, right] = [Math.min(...xs), Math.max(...xs)]
  const [top, bottom] = [Math.min(...ys), Math.max(...ys)]
  const scale = Math.min((width - 2 * margin) / (right - left), (height - 2 * margin) / (bottom - top), 2 * width)
  const context = new OffscreenCanvas(width, height).getContext('2d')!
  context.fillStyle = '#fff'
  context.fillRect(0, 0, width, height)
  drawStrokes(context, strokes, scale,
    width / 2 - (left + right) / 2 * scale, height / 2 - (top + bottom) / 2 * scale, 7.5)
  return context.getImageData(0, 0, width, height)
}
