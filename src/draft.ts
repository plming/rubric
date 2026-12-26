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

/** 새로고침해도 그대로 있어야 하는 화면 위치 */
type View = { paper: Question['paper']; scrollY: number }

const viewKey = `self-grading:${exam.schoolYear}:${exam.subject}:view`

export function readView(): View {
  const firstView: View = { paper: 'A', scrollY: 0 }
  try {
    const stored = sessionStorage.getItem(viewKey)
    return stored ? JSON.parse(stored) as View : firstView
  } catch {
    return firstView
  }
}

export function saveView(view: View) {
  try {
    sessionStorage.setItem(viewKey, JSON.stringify(view))
  } catch {
    // 저장하지 못해도 답안지는 그대로 쓸 수 있다.
  }
}
