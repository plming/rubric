import type { Answer, Question } from './domain.ts'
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

/** 새로고침하면 돌아갈 전공과 스크롤 위치 */
export type View = { paper: Question['paper']; scrollY: number }

const viewKey = `self-grading:${exam.schoolYear}:${exam.subject}:view`

export function readView(): View | undefined {
  const stored = sessionStorage.getItem(viewKey)
  return stored ? JSON.parse(stored) as View : undefined
}

export function saveView(view: View) {
  sessionStorage.setItem(viewKey, JSON.stringify(view))
}
