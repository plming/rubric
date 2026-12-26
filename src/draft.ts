import type { Answer } from './domain.ts'
import { exam } from './exam.ts'

const key = `self-grading:${exam.schoolYear}:${exam.subject}:answers:v2`
/** 모델이나 프롬프트를 바꾸면 올린다. 답안은 남고 옛 채점 결과만 버려진다. */
const gradingVersion = 1
const gradedWith = JSON.stringify([gradingVersion, exam.questions])

export function readAnswers(): Answer[] {
  const stored = localStorage.getItem(key)
  if (!stored) return []
  const data = JSON.parse(stored) as { gradedWith: string; answers: Answer[] }
  if (data.gradedWith === gradedWith) return data.answers
  return data.answers.map(answer => ({ ...answer, gradingResults: undefined }))
}

export function saveAnswers(answers: Answer[]) {
  localStorage.setItem(key, JSON.stringify({ gradedWith, answers }))
}

const positionKey = `self-grading:${exam.schoolYear}:${exam.subject}:position`

/** 마지막으로 보던 답안지나 답안 칸의 id. 없으면 빈 문자열이다. */
export function readPosition(): string {
  try {
    return localStorage.getItem(positionKey) ?? ''
  } catch {
    return ''
  }
}

export function savePosition(id: string) {
  try {
    localStorage.setItem(positionKey, id)
  } catch {
    // 위치를 저장하지 못해도 답안지는 그대로 쓸 수 있다.
  }
}
