import type { Question } from './domain.ts'
import { exam } from './exam.ts'
import { isRecord } from './is-record.ts'

export type QuestionId = `${Question['paper']}-${number}`

export function questionId(question: Question): QuestionId {
  return `${question.paper}-${question.number}`
}

export type Answers = Partial<Record<QuestionId, string>>
const draftKey = `self-grading:${exam.schoolYear}:${exam.subject}:answers:v1`

export function readDraft(storage: Storage): Answers {
  const data: unknown = JSON.parse(storage.getItem(draftKey) ?? '{}')
  const answers: Answers = {}
  if (isRecord(data)) {
    for (const question of exam.questions) {
      const id = questionId(question)
      if (typeof data[id] === 'string') answers[id] = data[id]
    }
  }
  return answers
}

export function saveDraft(storage: Storage, answers: Answers) {
  storage.setItem(draftKey, JSON.stringify(answers))
}
