import type { Answer } from './domain.ts'
import { exam } from './exam.ts'

const key = `self-grading:${exam.schoolYear}:${exam.subject}:answers:v2`
/** 모델이나 프롬프트를 바꾸면 올린다. 답안은 남고 옛 채점 결과만 버려진다. */
const gradingVersion = 1
const gradedWith = JSON.stringify([gradingVersion, exam.questions])

export function readAnswers(): Answer[] {
  try {
    const stored = localStorage.getItem(key)
    if (!stored) return []
    const data = JSON.parse(stored) as { gradedWith: string; answers: Answer[] }
    if (data.gradedWith === gradedWith) return data.answers
    return data.answers.map(answer => ({ ...answer, gradingResults: undefined }))
  } catch {
    // 브라우저가 저장소를 막아 두면 읽기만 해도 오류가 난다. 그래도 채점은 할 수 있게 빈 답안으로 시작한다.
    return []
  }
}

export function saveAnswers(answers: Answer[]) {
  localStorage.setItem(key, JSON.stringify({ gradedWith, answers }))
}
