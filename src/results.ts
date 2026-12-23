import type { Question } from './domain.ts'
import { questionId, type Answers, type QuestionId } from './draft.ts'
import { exam } from './exam.ts'
import { scoreDecisions, type Decision, type Grade } from './model.ts'
import { isRecord } from './is-record.ts'

const key = `self-grading:${exam.schoolYear}:${exam.subject}:results:v1`

function signature(questions: Question[]): string {
  return JSON.stringify(questions)
}

function readBuckets(storage: Storage): Record<string, unknown> {
  const data: unknown = JSON.parse(storage.getItem(key) ?? '{}')
  return isRecord(data) ? data : {}
}

export function restoreResults(storage: Storage, questions: Question[], answers: Answers) {
  const entry = readBuckets(storage).default
  const restored = new Map<QuestionId, Grade>()
  if (!isRecord(entry) || signature(questions) !== entry.rubric || !isRecord(entry.items)) return restored
  for (const question of questions) {
    const id = questionId(question)
    const record = entry.items[id]
    const answer = answers[id] ?? ''
    if (!isRecord(record) || record.answer !== answer || !Array.isArray(record.decisions)) continue
    const decisions = new Map<number, Decision>()
    for (const value of record.decisions) {
      if (!isRecord(value) || typeof value.criterion !== 'number' ||
          !Number.isInteger(value.criterion) || value.criterion < 1 || value.criterion > question.rubric.length ||
          typeof value.met !== 'boolean' || typeof value.evidence !== 'string' || typeof value.reason !== 'string' ||
          (value.met && (!answer.trim() ||
            (value.source !== 'manual' && (!value.evidence.trim() || !answer.includes(value.evidence)))))) continue
      const { criterion, met, evidence, reason } = value
      const decision: Decision = { criterion, met, evidence, reason }
      if (value.source === 'manual') decision.source = 'manual'
      decisions.set(criterion, decision)
    }
    if (decisions.size) restored.set(id, scoreDecisions(question, [...decisions.values()]))
  }
  return restored
}

export function saveResults(storage: Storage, questions: Question[], answers: Answers,
  grades: Map<QuestionId, Grade>) {
  const stored = readBuckets(storage)
  stored.default = {
    rubric: signature(questions),
    items: Object.fromEntries([...grades].map(([id, grade]) => [
      id, { answer: answers[id] ?? '', decisions: grade.decisions },
    ])),
  }
  storage.setItem(key, JSON.stringify(stored))
}
