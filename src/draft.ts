import { exam, questions, type QuestionId } from './exam.ts'
import { isRecord } from './rubric.ts'

export type Answers = Partial<Record<QuestionId, string>>
const draftKey = `self-grading:${exam.year}:${exam.subject}:answers:v1`

export function readDraft(storage: Storage): Answers {
  const data: unknown = JSON.parse(storage.getItem(draftKey) ?? '{}')
  const answers: Answers = {}
  if (isRecord(data)) {
    for (const { id } of questions) {
      if (typeof data[id] === 'string') answers[id] = data[id]
    }
  }
  return answers
}

export function saveDraft(storage: Storage, answers: Answers) {
  storage.setItem(draftKey, JSON.stringify(answers))
}
