import { exam, type QuestionId } from './exam.ts'
import type { Answers } from './draft.ts'
import { scoreDecisions, type Decision, type Grade } from './model.ts'
import { isRecord, type RubricItem } from './rubric.ts'

const key = `self-grading:${exam.year}:${exam.subject}:results:v1`
type Rubric = Map<QuestionId, RubricItem>
type Bucket = 'default' | 'custom'

function signature(rubric: Rubric): string {
  return JSON.stringify([...rubric.entries()].sort(([left], [right]) => left.localeCompare(right)))
}

function readBuckets(storage: Storage): Record<string, unknown> {
  const data: unknown = JSON.parse(storage.getItem(key) ?? '{}')
  return isRecord(data) ? data : {}
}

export function restoreResults(storage: Storage, bucket: Bucket, rubric: Rubric, answers: Answers) {
  const entry = readBuckets(storage)[bucket]
  const restored = new Map<QuestionId, Grade>()
  if (!isRecord(entry) || signature(rubric) !== entry.rubric || !isRecord(entry.items)) return restored
  for (const [id, item] of rubric) {
    const record = entry.items[id]
    const answer = answers[id] ?? ''
    if (!isRecord(record) || record.answer !== answer || !Array.isArray(record.decisions)) continue
    const decisions = new Map<number, Decision>()
    for (const value of record.decisions) {
      if (!isRecord(value) || typeof value.criterion !== 'number' ||
          !Number.isInteger(value.criterion) || value.criterion < 1 || value.criterion > item.criteria.length ||
          typeof value.met !== 'boolean' || typeof value.evidence !== 'string' || typeof value.reason !== 'string' ||
          (value.met && (!answer.trim() ||
            (value.source !== 'manual' && (!value.evidence.trim() || !answer.includes(value.evidence)))))) continue
      const { criterion, met, evidence, reason } = value
      const decision: Decision = { criterion, met, evidence, reason }
      if (value.source === 'manual') decision.source = 'manual'
      decisions.set(criterion, decision)
    }
    if (decisions.size) restored.set(id, scoreDecisions(item, [...decisions.values()]))
  }
  return restored
}

export function saveResults(storage: Storage, bucket: Bucket, rubric: Rubric, answers: Answers,
  grades: Map<QuestionId, Grade>) {
  const stored = readBuckets(storage)
  stored[bucket] = {
    rubric: signature(rubric),
    items: Object.fromEntries([...grades].map(([id, grade]) => [
      id, { answer: answers[id] ?? '', decisions: grade.decisions },
    ])),
  }
  storage.setItem(key, JSON.stringify(stored))
}
