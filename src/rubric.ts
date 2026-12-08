import { questions, type QuestionId, type Section } from './exam.ts'

export type Criterion = { description: string; points: number }
export type RubricItem = {
  section: Section
  number: number
  question?: string
  referenceAnswer: string
  criteria: Criterion[]
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function readRubric(json: string): Map<QuestionId, RubricItem> {
  let data: unknown
  try {
    data = JSON.parse(json.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('JSON 문법을 확인해 주세요.')
  }
  if (!isRecord(data) || data.version !== 1 || !Array.isArray(data.items)) {
    throw new Error('파일에 version 값 1과 items 배열이 필요합니다.')
  }
  const items = new Map<QuestionId, RubricItem>()
  for (const [index, item] of data.items.entries()) {
    if (!isRecord(item)) throw new Error(`items의 ${index + 1}번째 항목을 확인해 주세요.`)
    const question = questions.find(q => q.section === item.section && q.number === item.number)
    if (!question) throw new Error(`items의 ${index + 1}번째 문항 번호 또는 전공을 확인해 주세요.`)
    const { id, section, number, points } = question
    if (items.has(id)) throw new Error(`전공 ${section} ${number}번이 중복되었습니다.`)
    if (item.question !== undefined && typeof item.question !== 'string') {
      throw new Error(`전공 ${section} ${number}번의 question은 텍스트로 입력해 주세요.`)
    }
    if (typeof item.referenceAnswer !== 'string' || !item.referenceAnswer.trim()) {
      throw new Error(`전공 ${section} ${number}번의 referenceAnswer를 입력해 주세요.`)
    }
    if (!Array.isArray(item.criteria) || item.criteria.length === 0) {
      throw new Error(`전공 ${section} ${number}번에 criteria가 필요합니다.`)
    }
    const criteria = item.criteria.map((criterion: unknown, criterionIndex: number): Criterion => {
      if (!isRecord(criterion) || typeof criterion.description !== 'string' ||
          !criterion.description.trim() || typeof criterion.points !== 'number' ||
          !Number.isFinite(criterion.points) || criterion.points <= 0 || criterion.points > points) {
        throw new Error(`전공 ${section} ${number}번의 ${criterionIndex + 1}번째 기준과 배점을 확인해 주세요.`)
      }
      return { description: criterion.description, points: criterion.points }
    })
    const total = criteria.reduce((sum: number, criterion: Criterion) => sum + criterion.points, 0)
    if (Math.abs(total - points) > 1e-9) {
      throw new Error(`전공 ${section} ${number}번의 기준 배점 합계는 ${points}점이어야 합니다.`)
    }
    items.set(id, {
      section,
      number,
      question: typeof item.question === 'string' && item.question.trim() ? item.question : undefined,
      referenceAnswer: item.referenceAnswer,
      criteria,
    })
  }
  const missing = questions.filter(question => !items.has(question.id))
  if (missing.length) throw new Error(`누락된 문항이 있습니다. ${missing.map(q => q.id).join(', ')}`)
  return items
}

export function rubricTemplate() {
  return {
    version: 1,
    items: questions.map(({ section, number, points }) => ({
      section,
      number,
      question: '',
      referenceAnswer: '',
      criteria: [{ description: '', points }],
    })),
  }
}
