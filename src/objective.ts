import type { QuestionId } from './exam.ts'
import type { Decision, Grade } from './model.ts'
import type { RubricItem } from './rubric.ts'

// value는 해당 위치에서 읽은 응답이고, 응답을 찾지 못하면 비어 있다.
type Reading = { met: boolean; value: string }
type AnswerFormat = (answer: string) => Reading[]

const formats: Partial<Record<QuestionId, AnswerFormat>> = {
  'A-1': answer => readTerms(answer, [['스마트폰', 'smartphone'], ['게임', 'game']]),
  'A-4': readRules,
  'B-1': answer => readTerms(answer, [
    ['순서도', '흐름도', 'flowchart'],
    ['언플러그드 컴퓨팅', '언플러그드', '언플러그드 활동', '언플러그드 학습', '컴퓨터 과학 언플러그드',
      'CS Unplugged', 'Computer Science Unplugged'],
  ]),
  'B-2': readTruthTable,
  'B-3': readIdentifiers,
  'B-5': readCounts,
}

export function objectiveFormat(id: QuestionId) {
  return formats[id]
}

export function matchExactParts(id: QuestionId, answer: string): Decision[] {
  if (id !== 'A-6') return []
  const segments = labeledSegments(circleLabels(normalizeInput(answer))) ?? []
  // 문제지의 빈칸 뒤에 '평가'가 이미 있으므로 앞말만 쓴 답안도 같은 용어로 본다.
  return [['관찰 평가', '관찰'], ['자기 평가', '자기'], ['채점자 내 신뢰도']].flatMap((accepted, index) => {
    const value = segments[index] ?? ''
    if (!matchesTerm(value, accepted)) return []
    return [{ criterion: index + 1, met: true, evidence: quote(answer, value), reason: '해당 위치의 용어가 기준과 일치합니다.' }]
  })
}

/** 저장한 결과를 복원할 때 인용이 답안 원문에 있는지 확인하므로 원문에 있는 문자열만 쓴다. */
function quote(answer: string, value: string) {
  return answer.includes(value) ? value : answer.trim()
}

export function gradeObjective(format: AnswerFormat, item: RubricItem, answer: string): Grade {
  const decisions = format(normalizeInput(answer)).map(({ met, value }, index): Decision => ({
    criterion: index + 1,
    met,
    evidence: met ? quote(answer, value) : '',
    reason: met ? '이 위치의 응답이 채점 기준과 일치합니다.'
      : value ? '이 위치의 응답이 채점 기준과 일치하지 않습니다.' : '이 위치에서 응답을 찾지 못했습니다.',
  }))
  const score = decisions.reduce((total, decision, index) =>
    total + (decision.met ? item.criteria[index].points : 0), 0)
  return { score, decisions }
}

function normalizeInput(answer: string) {
  return answer.normalize('NFC')
    .replace(/[！-～]/gu, char => String.fromCharCode(char.charCodeAt(0) - 0xfee0))
    .trim()
}

const compact = (value: string) => value.replace(/\s+/gu, '').toLowerCase()
const ending = /(?:입니다|이다|이고|이며|임|[.,;])$/u

/** 일반 키보드로 쓴 ㄱ, (ㄴ), ㄷ: 같은 표시를 문제지의 ㉠~㉣ 기호로 바꾼다. */
function circleJamo(text: string) {
  return text.replace(/\(\s*([ㄱㄴㄷㄹ])\s*\)|(?<![ㄱ-ㅣ])([ㄱㄴㄷㄹ])(?![ㄱ-ㅣ])/gu,
    (_, inner, outer) => '㉠㉡㉢㉣'['ㄱㄴㄷㄹ'.indexOf(inner ?? outer)])
}

/** 용어를 쓰는 문항에서는 1) 나. b: 같은 순서 표시도 위치 기호로 읽는다. */
function circleLabels(text: string) {
  const orders = ['1가aA', '2나bB', '3다cC', '4라dD']
  const circle = (before: string, mark: string) =>
    `${before}${'㉠㉡㉢㉣'[orders.findIndex(marks => marks.includes(mark))]} `
  const marked = circleJamo(text).replace(/(^|[\s,;])(?:\(([1-4가나다라a-d])\)|([1-4가나다라a-d])[).:])\s*/giu,
    (_, before, inner, outer) => circle(before, inner ?? outer))
  return /^1\s.*[\s,;]2\s/su.test(marked)
    ? marked.replace(/(^|[\s,;])([12])\s+/gu, (_, before, mark) => circle(before, mark)) : marked
}

/** 기호별로 뒤따르는 응답을 모은다. ㉠만 쓴 답안은 기호 없이 순서대로 쓴 답안으로 본다. */
function labeledSegments(text: string): string[] | undefined {
  const segments: string[] = []
  for (const [, label, content] of text.matchAll(/([㉠-㉣])([^㉠-㉣]*)/gu)) {
    const index = '㉠㉡㉢㉣'.indexOf(label)
    const value = content.replace(/^\s*(?:[은는](?=\s)|[:.)=→>-]+)\s*/u, '').trim()
    segments[index] = segments[index] ? `${segments[index]}, ${value}` : value
  }
  return segments[1] === undefined ? undefined : segments
}

function matchesTerm(value: string, accepted: string[]): boolean {
  const isAccepted = (part: string) => {
    let term = part.trim()
    const candidates = [term]
    while (ending.test(term)) candidates.push(term = term.replace(ending, '').trim())
    return candidates.some(candidate => accepted.some(option => compact(option) === compact(candidate)))
  }
  const text = value.replace(/['"`‘’“”]/gu, '').replace(/^.*:/su, '').trim().replace(/^\((.*)\)$/su, '$1')
  // 순서도(flowchart)처럼 외국어나 동의어를 덧붙인 표기를 인정한다.
  const notes = [...text.matchAll(/\(([^()]*)\)/gu)].map(match => match[1])
  if (notes.some(note => /[가-힣]/u.test(note) && !isAccepted(note))) return false
  const parts = text.replace(/\([^()]*\)/gu, '').split(/[,/]/u).filter(part => part.trim())
  return parts.length > 0 && parts.every(isAccepted)
}

function readTerms(answer: string, slots: string[][]): Reading[] {
  const text = circleLabels(answer)
  const read = (values: string[]) => slots.map((accepted, index): Reading => {
    const value = values[index]?.trim() ?? ''
    return { met: matchesTerm(value, accepted), value }
  })
  const labeled = labeledSegments(text)
  if (labeled) return read(labeled)
  const plain = text.replace(/㉠\s*(?:[은는](?=\s)|[:.)=])?\s*/gu, '')
  const readings = read(plain.split(/[,;\n]/u))
  if (readings.every(({ met }) => met)) return readings
  // 구분 기호 없이 띄어 쓴 답안은 모든 위치가 맞게 나뉠 때만 인정한다.
  for (const space of plain.matchAll(/\s+/gu)) {
    const split = read([plain.slice(0, space.index), plain.slice(space.index + space[0].length)])
    if (split.every(({ met }) => met)) return split
  }
  return readings
}

function readIdentifiers(answer: string): Reading[] {
  const text = circleLabels(answer).replace(/\(\s*(?:객체|object)\s*\)/giu, '')
  const labeled = labeledSegments(text)
  const split = (segment: string) => {
    const terms: string[] = []
    const names: string[] = []
    for (const raw of segment.split(/[\s,;:/()=.'"`‘’“”→>㉠-㉣-]+/u)) {
      const token = raw.replace(/(?<=.)(?:입니다|이다|이고|이며|임|은|는|이|가|을|를|과|와)$/u, '')
      if (!token || /^(?:용어|식별자|이름|은|는)$/u.test(token)) continue
      const term = { class: '클래스', instance: '인스턴스' }[token.toLowerCase()] ?? token
      const list = /[가-힣ㄱ-ㅎ]/u.test(term) ? terms : names
      if (list.at(-1) !== term) list.push(term)
    }
    return { terms, names }
  }
  const groups = labeled ? [0, 1].map(index => split(labeled[index] ?? '')) : undefined
  const all = split(text)
  const pick = (kind: 'terms' | 'names', index: number) =>
    groups ? groups[index][kind].join(' ') : all[kind][index] ?? ''
  return ([['terms', 0, '클래스'], ['terms', 1, '인스턴스'], ['names', 0, 'Fruits'], ['names', 1, 'fruits01']] as const)
    .map(([kind, index, expected]) => {
      const value = pick(kind, index)
      return { met: value === expected, value }
    })
}

const denied = /^\s*(?:개|회|번)?\s*(?:가|이|은|는)?\s*아[니닌님]/u

function numbersIn(text: string): string[] {
  return [...text.matchAll(/\d+(?:\.\d+)?/gu)]
    .map(match => denied.test(text.slice(match.index + match[0].length)) ? `${match[0]} 부정` : match[0])
}

function single(values: string[]) {
  return new Set(values).size === 1 ? values[0] : values.join(' ')
}

/** 1) 2. ① 같은 목록 번호는 응답 숫자에서 제외한다. */
function dropListMarkers(text: string) {
  return text.replace(/[①-④]/gu, ' ').replace(/(^|[\s,;])(?:\([1-4]\)|[1-4](?:\)|\.(?!\d)))(?=\s*\S)/gu, '$1')
}

function readRules(answer: string): Reading[] {
  const text = dropListMarkers(answer)
  const rules = [...text.matchAll(/(?<![a-z])R\s*(\d+)/giu)]
    .map(match => denied.test(text.slice(match.index + match[0].length)) ? '부정' : `R${match[1]}`)
  // 적용 순서 전체를 쓴 답안도 첫 규칙을 답한 것으로 본다.
  const order = ['R3', 'R5', 'R1', 'R2']
  const first = rules.length > 1 && rules.length <= order.length &&
    rules.every((rule, index) => rule === order[index]) ? 'R3' : single(rules)
  const numbers = numbersIn(text.replace(/(?<![a-z])R\s*\d+/giu, ' ').replace(/(?:네|넷)\s*(?=개|번|회)/gu, '4'))
  const count = !rules.length && numbers.length > 1 ? numbers[1] : single(numbers)
  return [{ met: first === 'R3', value: first }, { met: count === '4', value: count }]
}

function readCounts(answer: string): Reading[] {
  const text = dropListMarkers(answer)
    .replace(/(?<!\d)16,384(?!\d)/gu, '16384')
    .replace(/2\s*\^\s*14(?!\d)|2¹⁴/gu, '16384')
    // 풀이 식이 있으면 등호 뒤의 결과를 읽는다.
    .replace(/\d+(?:[ \t]*[+×x*/÷-][ \t]*\d+)+[ \t]*=[ \t]*(?=\d)/gu, '')
  const expected = ['62', '301', '16384', '8']
  const values = namedCounts(text) ?? positionalCounts(text)
  return expected.map((target, index) => {
    const value = values[index] ?? ''
    return { met: value === target, value }
  })
}

/** 모든 숫자 앞에 항목 이름이 있을 때 이름으로 위치를 정한다. */
function namedCounts(text: string): string[] | undefined {
  const names = [/DMA/iu, /C-?\s?LOOK/iu, /SCAN/iu, /인터럽트/u]
  const slots = [3, 0, 1, 2]
  const values: string[] = []
  let start = 0
  for (const match of text.matchAll(/\d+(?:\.\d+)?/gu)) {
    const name = names.findIndex(pattern => pattern.test(text.slice(start, match.index)))
    if (name < 0 || values[slots[name]] !== undefined) return undefined
    start = match.index + match[0].length
    values[slots[name]] = denied.test(text.slice(start)) ? '부정' : match[0]
  }
  return values.length ? values : undefined
}

function positionalCounts(text: string): string[] {
  for (const separator of [/[,;\n]+/u, /[\s,;]+/u]) {
    const parts = text.split(separator).filter(part => part.trim())
    if (parts.length === 4) return parts.map(part => single(numbersIn(part)) || part.trim())
  }
  return numbersIn(text)
}

function readTruthTable(answer: string): Reading[] {
  const text = circleJamo(answer.replace(/ㄱㄴㄷㄹ/gu, ''))
    .replace(/(^|[\s,;])\(?([1-4])\)/gu, (_, before, mark) => `${before}${'㉠㉡㉢㉣'[Number(mark) - 1]}`)
    .replace(/㉠[\s,]*㉡[\s,]*㉢[\s,]*㉣|㉠\s*[~-]\s*㉣/gu, '')
    .replace(/^(?:\s|[:=은는]|진리표|출력값?)+/u, '')
  const bits: string[] = []
  let expression = ''
  if (/[㉠-㉣]/u.test(text)) {
    expression = text.replace(/([㉠-㉣])\s*(?:[은는]|[:.)=→>-]+)?\s*([01](?!\d)|[^\s,;㉠-㉣]*)[\s,;]*/gu, (_, label, value) => {
      bits['㉠㉡㉢㉣'.indexOf(label)] ??= value.replace(ending, '')
      return ' '
    })
  } else {
    const table = text.match(/^([01])[\s,;]*([01])[\s,;]*([01])[\s,;]*([01])(?:[\s,;/]+(.*))?$/su)
      ?? text.match(/^([^\s,;]+)[\s,;]+([^\s,;]+)[\s,;]+([^\s,;]+)[\s,;]+([^\s,;]+)(?:[\s,;]+(.*))?$/su)
    if (table) {
      bits.push(...table.slice(1, 5))
      expression = table[5] ?? ''
    } else {
      bits.push(...text.split(/[\s,;]+/u))
      expression = text
    }
  }
  const gate = expression.trim()
  return [
    ...['1', '0', '1', '1'].map((expected, index) => {
      const value = bits[index] ?? ''
      return { met: value === expected, value }
    }),
    { met: isOrOfAC(gate) || isOrOfAC(gate.split(/이므로|따라서|∴|=/u).at(-1)!), value: gate },
  ]
}

function isOrOfAC(expression: string) {
  const text = expression.toUpperCase().replace(/([ABC])\s*V\s*(?=[ABC](?![A-Z]))/gu, '$1∨')
  const word = (names: string) => new RegExp(`(?<![A-Z])(?:${names})(?![A-Z])`, 'u')
  if (word('AND|NAND|NOR|XOR|XNOR|NOT').test(text) || /[∧·&*⊕¬~!'’]|논리곱|부정|배타|아[니닌님]/u.test(text)) return false
  if (!word('OR').test(text) && !/∨|\+|\||논리합/u.test(text)) return false
  const inputs = new Set([...text.matchAll(/(?<![A-Z])[A-EG-Z](?![A-Z])/gu)].map(match => match[0]))
  return inputs.size === 2 && inputs.has('A') && inputs.has('C')
}
