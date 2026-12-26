import type { Exam } from './domain.ts'
import informaticsComputer2027 from './exams/2027-informatics-computer.json'

/** 채점할 수 있는 시험. 시험을 추가하면 여기에 넣는다. */
export const exams = [informaticsComputer2027] as Exam[]

for (const { schoolYear, subject, questions } of exams) {
  for (const { paper, number, points, rubric } of questions) {
    const total = rubric.reduce((sum, criterion) => sum + criterion.points, 0)
    if (total !== points) {
      throw new Error(`${schoolYear} ${subject} 전공 ${paper} ${number}번의 부분점수 합계는 ${points}점이어야 합니다.`)
    }
  }
}
