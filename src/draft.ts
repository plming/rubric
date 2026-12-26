import type { Answer, Exam } from './domain.ts'

/** 모델이나 프롬프트를 바꾸면 올린다. 답안은 남고 옛 채점 결과만 버려진다. */
const gradingVersion = 1

function getKey(exam: Exam) {
  return `self-grading:${exam.schoolYear}:${exam.subject}:answers:v2`
}

function getGradedWith(exam: Exam) {
  return JSON.stringify([gradingVersion, exam.questions])
}

export function readAnswers(exam: Exam): Answer[] {
  const stored = localStorage.getItem(getKey(exam))
  if (!stored) return []
  const data = JSON.parse(stored) as { gradedWith: string; answers: Answer[] }
  if (data.gradedWith === getGradedWith(exam)) return data.answers
  return data.answers.map(answer => ({ ...answer, gradingResults: undefined }))
}

export function saveAnswers(exam: Exam, answers: Answer[]) {
  localStorage.setItem(getKey(exam), JSON.stringify({ gradedWith: getGradedWith(exam), answers }))
}
