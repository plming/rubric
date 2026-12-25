import type { Stroke } from './domain.ts'

/** 그림 칸의 너비를 1로 볼 때의 높이 */
const drawingHeight = 0.6

export function createDrawingBoard(strokes: Stroke[], name: string, change: (strokes: Stroke[]) => void) {
  const canvas = document.createElement('canvas')
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', name)
  canvas.style.aspectRatio = String(1 / drawingHeight)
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
    const height = Math.round(width * drawingHeight)
    const context = canvas.getContext('2d')!
    // 크기를 다시 정하면 메모리도 새로 잡으므로, 크기가 바뀌지 않으면 지우기만 한다.
    if (canvas.width === width && canvas.height === height) {
      context.clearRect(0, 0, width, height)
    } else {
      canvas.width = width
      canvas.height = height
    }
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

function drawStrokes(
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

/** 손떨림과 화소 단위의 흔들림을 없앤다. 남겨 두면 모델이 맞는 그림도 틀렸다고 한다. */
function smooth(stroke: Stroke, spacing: number): Stroke {
  const distances = [0]
  for (let index = 1; index < stroke.length; index++) {
    const [[x1, y1], [x2, y2]] = [stroke[index - 1], stroke[index]]
    distances.push(distances[index - 1] + Math.hypot(x2 - x1, y2 - y1))
  }
  const length = distances.at(-1)!
  if (length < 3 * spacing) return stroke
  // 획을 따라 같은 간격으로 점을 다시 놓는다.
  const last = Math.round(length / spacing)
  let segment = 0
  const points = Array.from({ length: last + 1 }, (_, index): [number, number] => {
    const distance = length * index / last
    while (segment < stroke.length - 2 && distances[segment + 1] < distance) segment++
    const [[x1, y1], [x2, y2]] = [stroke[segment], stroke[segment + 1]]
    const ratio = (distance - distances[segment]) / (distances[segment + 1] - distances[segment] || 1)
    return [x1 + (x2 - x1) * ratio, y1 + (y2 - y1) * ratio]
  })
  // 이웃한 점과 가중 평균을 낸다. 양 끝 너머는 뒤집어 이어 붙여 끝점이 움직이지 않게 한다.
  const at = (index: number, axis: 0 | 1): number => index < 0 ? 2 * points[0][axis] - at(-index, axis)
    : index > last ? 2 * points[last][axis] - at(2 * last - index, axis) : points[index][axis]
  const offsets = Array.from({ length: 13 }, (_, index) => index - 6)
  const weights = offsets.map(offset => Math.exp(-(offset ** 2) / 8))
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  const average = (index: number, axis: 0 | 1) =>
    offsets.reduce((sum, offset, order) => sum + at(index + offset, axis) * weights[order], 0) / total
  return points.map((_, index) => [average(index, 0), average(index, 1)])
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
  const spacing = Math.max(right - left, bottom - top) / 100
  drawStrokes(context, strokes.map(stroke => smooth(stroke, spacing)), scale,
    width / 2 - (left + right) / 2 * scale, height / 2 - (top + bottom) / 2 * scale, 7.5)
  return context.getImageData(0, 0, width, height)
}
