export type Mark = 'circle' | 'triangle' | 'slash'

const paths: Record<Mark, string> = {
  circle: 'M41 10C25 5 9 17 9 34c0 14 10 22 23 22s23-10 23-23C55 19 45 9 29 11',
  triangle: 'M33 8C26 24 17 40 8 53c16-2 32-2 48-1C48 38 40 23 31 9',
  slash: 'M50 9C38 24 26 40 13 56',
}

export function markForScore(score: number, points: number): Mark {
  if (score === points) return 'circle'
  return score === 0 ? 'slash' : 'triangle'
}

export function createMark(mark: Mark): SVGSVGElement {
  const namespace = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(namespace, 'svg')
  svg.setAttribute('viewBox', '0 0 64 64')
  svg.setAttribute('class', `mark mark-${mark}`)
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(namespace, 'path')
  path.setAttribute('d', paths[mark])
  path.setAttribute('pathLength', '1')
  svg.append(path)
  return svg
}
