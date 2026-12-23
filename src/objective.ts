import type { Question } from './domain.ts'
import type { QuestionId } from './draft.ts'
import type { Decision, Grade } from './model.ts'

type AnswerFormat = {
  labels: string
  slots: readonly (readonly string[])[]
  input?: 'truth-table' | 'tokens'
}
const formats: Partial<Record<QuestionId, AnswerFormat>> = {
  'A-1': {
    labels: '㉠㉡',
    slots: [['스마트폰', 'smartphone'], ['게임', 'game']],
  },
  'A-4': {
    labels: '',
    input: 'tokens',
    slots: [['R3', 'r3'], ['4', '4개', '4회']],
  },
  'B-1': {
    labels: '㉠㉡',
    slots: [
      ['순서도', '흐름도', 'flowchart'],
      ['언플러그드 컴퓨팅', '컴퓨터 과학 언플러그드', 'CS Unplugged'],
    ],
  },
  'B-2': {
    labels: '㉠㉡㉢㉣',
    input: 'truth-table',
    slots: [
      ['1'], ['0'], ['1'], ['1'],
      ['A∨C', 'C∨A', 'A와 C를 OR 게이트에 연결'],
    ],
  },
  'B-3': {
    labels: '㉠㉡㉠㉡',
    slots: [['클래스', 'class'], ['인스턴스', 'instance'], ['Fruits'], ['fruits01']],
  },
  'B-5': {
    labels: '',
    input: 'tokens',
    slots: [['62', '62번'], ['301'], ['16384', '16384회'], ['8', '8회']],
  },
}

export function objectiveFormat(id: QuestionId) {
  return formats[id]
}

export function matchExactParts(id: QuestionId, answer: string): Decision[] {
  if (id !== 'A-6') return []
  const parts = answer.trim().split(/[,;\n]\s*|\s+(?=[㉠-㉣])/u)
  const expected = ['㉠관찰평가', '㉡자기평가', '㉢채점자내신뢰도']
  return expected.flatMap((value, index) => {
    const matchingParts = parts.filter(part => part.trimStart().startsWith(value[0]))
    const part = matchingParts[0]?.trim()
    if (matchingParts.length !== 1 || !part || part.replace(/[:.\s]+/gu, '') !== value) return []
    return [{ criterion: index + 1, met: true, evidence: part, reason: '해당 위치의 용어가 기준과 일치합니다.' }]
  })
}

export function gradeObjective(format: AnswerFormat, question: Question, answer: string): Grade {
  const text = answer.trim()
  const table = format.input === 'truth-table'
    ? text.match(/^([01])[\s,;]*([01])[\s,;]*([01])[\s,;]*([01])(?:[\s,;]+(.*))?$/su)
      ?? (!/[㉠-㉣]/u.test(text) && !/[,;]/u.test(text)
        ? text.match(/^(\S+)\s+(\S+)\s+(\S+)\s+(\S+)(?:\s+(.*))?$/su) : null)
    : null
  const parts = table ? table.slice(1).map(value => value ?? '')
    : format.input === 'tokens' ? text.replace(/\b16,384\b/u, '16384').split(/[,;\s]+/u)
    : text.split(/[,\n;]\s*|\s+(?=[㉠-㉣])/u)
  const values = new Map<number, string>()
  let nextSlot = 0
  for (const part of parts) {
    const label = part.match(/^[㉠-㉣]/u)?.[0]
    let index = label ? format.labels.indexOf(label, nextSlot) : nextSlot
    if (index < 0 && label) {
      const first = format.labels.indexOf(label)
      if (first === format.labels.lastIndexOf(label)) index = first
    }
    if (index < 0 || index >= format.slots.length || values.has(index)) continue
    values.set(index, part)
    nextSlot = Math.max(nextSlot, index + 1)
  }
  const clean = (value: string) => value.replace(/^[㉠-㉣]\s*[:.)]?/u, '').trim()

  const decisions: Decision[] = format.slots.map((accepted, index) => {
    const part = values.get(index)?.trim() ?? ''
    const normalize = (value: string) => format.input === 'truth-table' && index === 4
      ? normalizeLogic(value) : value.replace(/\s+/gu, '')
    const value = normalize(clean(part))
    const met = accepted.some(candidate => normalize(candidate) === value)
    return {
      criterion: index + 1,
      met,
      evidence: met ? part : '',
      reason: met ? '이 위치의 응답이 채점 기준과 일치합니다.'
        : value ? '이 위치의 응답이 채점 기준과 일치하지 않습니다.' : '이 위치에 응답이 없습니다.',
    }
  })
  const score = decisions.reduce((total, decision, index) =>
    total + (decision.met ? question.rubric[index].points : 0), 0)
  return { score, decisions }
}

function normalizeLogic(value: string) {
  const expression = value.trim().replace(/^F\s*=\s*/iu, '').replace(/^\((.*)\)$/u, '$1').trim()
  const gate = expression.match(/^([ABC])\s*(OR|AND|\|\||&&|[∨∧+·])\s*([ABC])$/iu)
  if (gate) {
    const operator = ['OR', '∨', '+', '||'].includes(gate[2].toUpperCase()) ? '∨' : '∧'
    return `${gate[1].toUpperCase()}${operator}${gate[3].toUpperCase()}`
  }
  return value.replace(/\s+/gu, '').toUpperCase()
}
