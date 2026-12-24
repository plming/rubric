import type { Question } from './domain.ts'
import { questionId, type Answers, type Drawings, type QuestionId } from './draft.ts'
import { exam } from './exam.ts'
import { scoreDecisions, type Decision, type Grade } from './model.ts'
import { isRecord } from './is-record.ts'

const key = `self-grading:${exam.schoolYear}:${exam.subject}:results:v2`

function signature(questions: Question[]): string {
  return JSON.stringify(questions)
}

/** 이 글과 그림을 채점한 결과인지 확인할 때 비교하는 값 */
function answerSignature(id: QuestionId, answers: Answers, drawings: Drawings): string {
  const drawing = drawings[id]
  return (answers[id] ?? '') + (drawing ? JSON.stringify(drawing) : '')
}

function readBuckets(storage: Storage): Record<string, unknown> {
  const data: unknown = JSON.parse(storage.getItem(key) ?? '{}')
  return isRecord(data) ? data : {}
}

export function restoreResults(storage: Storage, questions: Question[], answers: Answers,
  drawings: Drawings) {
  const entry = readBuckets(storage).default
  const restored = new Map<QuestionId, Grade>()
  if (!isRecord(entry) || signature(questions) !== entry.rubric || !isRecord(entry.items)) return restored
  for (const question of questions) {
    const id = questionId(question)
    const record = entry.items[id]
    if (!isRecord(record) || record.answer !== answerSignature(id, answers, drawings) || !Array.isArray(record.decisions)) continue
    const decisions = new Map<number, Decision>()
    for (const value of record.decisions) {
      if (!isRecord(value) || typeof value.criterion !== 'number' ||
          !Number.isInteger(value.criterion) || value.criterion < 1 || value.criterion > question.rubric.length ||
          typeof value.met !== 'boolean' || typeof value.evidence !== 'string' || typeof value.reason !== 'string') continue
      const { criterion, met, evidence, reason } = value
      decisions.set(criterion, { criterion, met, evidence, reason })
    }
    if (decisions.size) restored.set(id, scoreDecisions(question, [...decisions.values()]))
  }
  return restored
}

export function saveResults(storage: Storage, questions: Question[], answers: Answers,
  drawings: Drawings, grades: Map<QuestionId, Grade>) {
  const stored = readBuckets(storage)
  stored.default = {
    rubric: signature(questions),
    items: Object.fromEntries([...grades].map(([id, grade]) => [
      id, { answer: answerSignature(id, answers, drawings), decisions: grade.decisions },
    ])),
  }
  storage.setItem(key, JSON.stringify(stored))
}
